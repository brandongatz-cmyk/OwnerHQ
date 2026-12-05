/**
 * Authenticator-app codes (RFC 6238 TOTP): 6 digits, 30 seconds, SHA-1, which
 * is what every authenticator app expects. One step of drift either way is
 * accepted, and a code is refused once its step has been used: the owner row
 * records the last step that signed in, so a shoulder-surfed code cannot be
 * replayed inside its 90-second window.
 */
import { Secret, TOTP } from "otpauth";

const PERIOD = 30;

function totp(secretBase32: string, label = "owner") {
  return new TOTP({ issuer: "OwnerHQ", label, algorithm: "SHA1", digits: 6, period: PERIOD, secret: Secret.fromBase32(secretBase32) });
}

export function newTotpSecret(): string {
  return new Secret({ size: 20 }).base32;
}

/** The otpauth:// address an authenticator app reads from the QR code. */
export function totpUri(secretBase32: string, label: string): string {
  return totp(secretBase32, label).toString();
}

/**
 * The time step this code belongs to, or null if it is wrong. The caller
 * refuses a step at or before the last one used (replay).
 */
export function totpStep(secretBase32: string, code: string, nowMs = Date.now()): number | null {
  const clean = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const delta = totp(secretBase32).validate({ token: clean, timestamp: nowMs, window: 1 });
  if (delta === null) return null;
  return Math.floor(nowMs / 1000 / PERIOD) + delta;
}

/** A current code, for tests. */
export function totpCodeFor(secretBase32: string, nowMs = Date.now()): string {
  return totp(secretBase32).generate({ timestamp: nowMs });
}
