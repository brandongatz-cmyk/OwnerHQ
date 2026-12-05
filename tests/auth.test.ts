import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDataDir } from "./_setup.ts";

freshDataDir("auth");

const { hashPassword, verifyPassword } = await import("../src/lib/auth/password.ts");
const { newTotpSecret, totpCodeFor, totpStep } = await import("../src/lib/auth/totp.ts");
const owners = await import("../src/lib/auth/owners.ts");
const sessions = await import("../src/lib/auth/session.ts");
const { db } = await import("../src/lib/db.ts");

const T0 = Date.UTC(2026, 11, 5, 12, 0, 0);
const SECRET = newTotpSecret();
const PASSWORD = "correct horse battery staple";

test("passwords hash with a fresh salt and verify only the right one", async () => {
  const a = await hashPassword(PASSWORD);
  const b = await hashPassword(PASSWORD);
  assert.notEqual(a, b);
  assert.ok(a.startsWith("scrypt$"));
  assert.equal(await verifyPassword(PASSWORD, a), true);
  assert.equal(await verifyPassword("correct horse battery stapler", a), false);
  assert.equal(await verifyPassword(PASSWORD, "garbage"), false);
});

test("a code is good for its step and one step either side, not two", () => {
  const code = totpCodeFor(SECRET, T0);
  assert.notEqual(totpStep(SECRET, code, T0), null);
  assert.notEqual(totpStep(SECRET, code, T0 + 30_000), null);
  assert.equal(totpStep(SECRET, code, T0 + 90_000), null);
  assert.equal(totpStep(SECRET, "12345", T0), null);
  assert.equal(totpStep(SECRET, "abcdef", T0), null);
});

test("setup needs the one-time token from the server log", async () => {
  assert.equal(owners.needsSetup(), true);
  const token = owners.setupToken();
  assert.ok(token && token.length >= 20);
  // The same token until it is used.
  assert.equal(owners.setupToken(), token);
  const wrong = await owners.createFirstOwner({ token: "not-the-token", email: "owner@example.com", password: PASSWORD, totpSecret: SECRET, code: totpCodeFor(SECRET, T0) }, T0);
  assert.equal(wrong.ok, false);
  assert.equal(owners.needsSetup(), true);
});

test("setup refuses a short password and a wrong code, and writes nothing", async () => {
  const token = owners.setupToken()!;
  const short = await owners.createFirstOwner({ token, email: "owner@example.com", password: "short", totpSecret: SECRET, code: totpCodeFor(SECRET, T0) }, T0);
  assert.equal(short.ok, false);
  const badCode = await owners.createFirstOwner({ token, email: "owner@example.com", password: PASSWORD, totpSecret: SECRET, code: "000000" }, T0);
  assert.equal(badCode.ok, false);
  assert.equal(owners.ownerCount(), 0);
});

test("setup with the token, a long password and a scanned code creates exactly one owner", async () => {
  const token = owners.setupToken()!;
  const r = await owners.createFirstOwner({ token, email: "Owner@Example.com", password: PASSWORD, totpSecret: SECRET, code: totpCodeFor(SECRET, T0) }, T0);
  assert.equal(r.ok, true);
  assert.equal(owners.ownerCount(), 1);
  // The token is spent and setup is closed.
  assert.equal(owners.setupToken(), null);
  const again = await owners.createFirstOwner({ token: token, email: "x@example.com", password: PASSWORD, totpSecret: SECRET, code: totpCodeFor(SECRET, T0 + 60_000) }, T0 + 60_000);
  assert.equal(again.ok, false);
  // The 2FA secret is not stored in the clear.
  const row = db().prepare("SELECT totp_secret_enc FROM owners").get() as { totp_secret_enc: string };
  assert.ok(!row.totp_secret_enc.includes(SECRET));
});

test("sign-in needs all three, says only that they don't match, and refuses a replayed code", async () => {
  const at = T0 + 5 * 60_000;
  const code = totpCodeFor(SECRET, at);
  const wrongPw = await owners.signIn({ email: "owner@example.com", password: "nope nope nope", code, ip: "1.1.1.1" }, at);
  const unknown = await owners.signIn({ email: "nobody@example.com", password: PASSWORD, code, ip: "1.1.1.1" }, at);
  assert.equal(wrongPw.ok, false);
  assert.equal(unknown.ok, false);
  assert.equal(!wrongPw.ok && wrongPw.error, !unknown.ok && unknown.error);

  const good = await owners.signIn({ email: "OWNER@example.com", password: PASSWORD, code, ip: "1.1.1.1" }, at);
  assert.equal(good.ok, true);
  const replay = await owners.signIn({ email: "owner@example.com", password: PASSWORD, code, ip: "1.1.1.1" }, at + 1000);
  assert.equal(replay.ok, false, "the same code must not sign in twice");
});

test("an email is locked for a while after five failures", async () => {
  const at = T0 + 60 * 60_000;
  for (let i = 0; i < 5; i++) await owners.signIn({ email: "owner@example.com", password: `wrong-${i}-xxxxxxxx`, code: "000000", ip: `2.2.2.${i}` }, at);
  const blocked = await owners.signIn({ email: "owner@example.com", password: PASSWORD, code: totpCodeFor(SECRET, at), ip: "2.2.2.99" }, at);
  assert.equal(blocked.ok, false);
  assert.equal(!blocked.ok && blocked.throttled, true);
});

test("sessions are stored as hashes, expire, and can be revoked", () => {
  const ownerId = (db().prepare("SELECT id FROM owners").get() as { id: number }).id;
  const { token } = sessions.createSession(ownerId, { ip: "1.1.1.1", userAgent: "test" }, T0);
  const stored = db().prepare("SELECT token_hash FROM sessions").all() as { token_hash: string }[];
  assert.ok(stored.every((r) => r.token_hash !== token));
  const s = sessions.sessionFor(token, T0 + 1000);
  assert.equal(s?.email, "owner@example.com");
  assert.equal(sessions.sessionFor(token, T0 + 13 * 60 * 60_000), null, "gone after 12 hours");
  const fresh = sessions.createSession(ownerId, { ip: "", userAgent: "" }, T0);
  const live = sessions.sessionFor(fresh.token, T0)!;
  assert.equal(sessions.revokeSession(live.tokenHash), true);
  assert.equal(sessions.sessionFor(fresh.token, T0), null);
});

test("a step-up code must be fresh too", () => {
  const ownerId = (db().prepare("SELECT id FROM owners").get() as { id: number }).id;
  const at = T0 + 3 * 60 * 60_000;
  const code = totpCodeFor(SECRET, at);
  assert.equal(owners.confirmCode(ownerId, code, at), true);
  assert.equal(owners.confirmCode(ownerId, code, at), false);
});
