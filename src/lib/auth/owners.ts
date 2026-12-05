/**
 * Owners: the people allowed into the dashboard.
 *
 * A fresh install has none, and the first person to reach /setup would become
 * the owner — which on a server just put on the internet could be a stranger.
 * So setup needs a one-time token, written to the server log on first start
 * (or given in OWNERHQ_SETUP_TOKEN). Whoever can read the log owns the box
 * already; anyone else cannot claim it.
 */
import { hashPassword, verifyPassword, dummyHash, MIN_PASSWORD_LENGTH } from "./password.ts";
import { totpStep } from "./totp.ts";
import { hit, clear } from "./throttle.ts";
import { randomToken, safeEqual, seal, unseal } from "../crypto.ts";
import { db } from "../db.ts";

export function ownerCount(): number {
  return (db().prepare("SELECT COUNT(*) AS n FROM owners").get() as { n: number }).n;
}

export function needsSetup(): boolean {
  return ownerCount() === 0;
}

/**
 * The token that unlocks /setup. Generated once and logged, unless the
 * operator supplied their own. Returns null once an owner exists.
 */
export function setupToken(): string | null {
  if (!needsSetup()) return null;
  const given = process.env.OWNERHQ_SETUP_TOKEN?.trim();
  if (given && given.length >= 16) return given;
  const conn = db();
  const row = conn.prepare("SELECT value FROM meta WHERE key = 'setup_token'").get() as { value: string } | undefined;
  if (row) return row.value;
  const token = randomToken(18);
  conn.prepare("INSERT INTO meta (key, value) VALUES ('setup_token', ?)").run(token);
  console.log(`\n  OwnerHQ is not set up yet. Open /setup and enter this one-time setup token:\n\n    ${token}\n`);
  return token;
}

export function setupTokenMatches(token: string): boolean {
  const want = setupToken();
  return Boolean(want) && safeEqual(token.trim(), want!);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type SetupResult = { ok: true; ownerId: number } | { ok: false; error: string };

/**
 * Create the first owner. The 2FA secret was shown to them as a QR code and
 * they proved they scanned it by sending a current code; only then is
 * anything written.
 */
export async function createFirstOwner(input: { token: string; email: string; password: string; totpSecret: string; code: string }, nowMs = Date.now()): Promise<SetupResult> {
  if (!hit("setup", 20, 60 * 60 * 1000, nowMs)) return { ok: false, error: "Too many setup attempts. Wait an hour and try again." };
  if (!needsSetup()) return { ok: false, error: "OwnerHQ is already set up. Sign in instead." };
  if (!setupTokenMatches(input.token)) return { ok: false, error: "That setup token isn't right. It's printed in the server log." };
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 200) return { ok: false, error: "Enter a valid email address." };
  if (input.password.length < MIN_PASSWORD_LENGTH) return { ok: false, error: `Use a password of at least ${MIN_PASSWORD_LENGTH} characters.` };
  if (input.password.length > 1024) return { ok: false, error: "That password is too long." };
  if (!/^[A-Z2-7]{16,64}$/.test(input.totpSecret)) return { ok: false, error: "Start setup again: the 2FA secret was lost." };
  const step = totpStep(input.totpSecret, input.code, nowMs);
  if (step === null) return { ok: false, error: "That code doesn't match. Check your authenticator app's clock and try the newest code." };
  const passwordHash = await hashPassword(input.password);
  const conn = db();
  // Checked again inside the write: two setup requests racing must not make two owners.
  const ownerId = conn.transaction(() => {
    if (!needsSetup()) return null;
    const r = conn
      .prepare("INSERT INTO owners (email, password_hash, totp_secret_enc, totp_last_step, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(email, passwordHash, seal(input.totpSecret), step, nowMs);
    conn.prepare("DELETE FROM meta WHERE key = 'setup_token'").run();
    return Number(r.lastInsertRowid);
  })();
  if (ownerId === null) return { ok: false, error: "OwnerHQ is already set up. Sign in instead." };
  return { ok: true, ownerId };
}

export type SignInResult = { ok: true; ownerId: number } | { ok: false; error: string; throttled?: boolean };

const GENERIC = "That email, password and code don't match.";

/**
 * Check email, password and authenticator code together, and say only
 * "they don't match" on any failure — never which part was wrong.
 * Limited per address (10 an hour) and per email (5 per 15 minutes).
 */
export async function signIn(input: { email: string; password: string; code: string; ip: string }, nowMs = Date.now()): Promise<SignInResult> {
  const email = input.email.trim().toLowerCase().slice(0, 200);
  if (!hit(`signin:ip:${input.ip}`, 10, 60 * 60 * 1000, nowMs) || !hit(`signin:email:${email}`, 5, 15 * 60 * 1000, nowMs)) {
    return { ok: false, error: "Too many sign-in attempts. Wait a few minutes and try again.", throttled: true };
  }
  const row = db().prepare("SELECT id, password_hash, totp_secret_enc, totp_last_step FROM owners WHERE email = ?").get(email) as
    | { id: number; password_hash: string; totp_secret_enc: string; totp_last_step: number }
    | undefined;
  if (!row) {
    await verifyPassword(input.password, await dummyHash());
    return { ok: false, error: GENERIC };
  }
  if (!(await verifyPassword(input.password, row.password_hash))) return { ok: false, error: GENERIC };
  let secret: string;
  try {
    secret = unseal(row.totp_secret_enc);
  } catch {
    // OWNERHQ_SECRET changed since the owner enrolled: the stored secret can't be read.
    return { ok: false, error: "This server's OWNERHQ_SECRET has changed, so 2FA can't be checked. Restore the original secret." };
  }
  const step = totpStep(secret, input.code, nowMs);
  if (step === null || step <= row.totp_last_step) return { ok: false, error: GENERIC };
  // Record the step in the same statement that checks it, so two requests
  // carrying the same code cannot both pass.
  const used = db().prepare("UPDATE owners SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?").run(step, row.id, step).changes;
  if (!used) return { ok: false, error: GENERIC };
  clear(`signin:email:${email}`);
  return { ok: true, ownerId: row.id };
}

/**
 * A fresh authenticator code from an owner who is already signed in, for the
 * actions that hand over everything at once (a full backup). Same replay rule.
 */
export function confirmCode(ownerId: number, code: string, nowMs = Date.now()): boolean {
  if (!hit(`stepup:${ownerId}`, 10, 15 * 60 * 1000, nowMs)) return false;
  const row = db().prepare("SELECT totp_secret_enc, totp_last_step FROM owners WHERE id = ?").get(ownerId) as { totp_secret_enc: string; totp_last_step: number } | undefined;
  if (!row) return false;
  let secret: string;
  try {
    secret = unseal(row.totp_secret_enc);
  } catch {
    return false;
  }
  const step = totpStep(secret, code, nowMs);
  if (step === null || step <= row.totp_last_step) return false;
  return db().prepare("UPDATE owners SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?").run(step, ownerId, step).changes > 0;
}
