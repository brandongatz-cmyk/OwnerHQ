/**
 * Everything OwnerHQ reads from its environment, in one place.
 *
 * Only OWNERHQ_SECRET is required, and only in production: it encrypts the
 * owners' 2FA secrets and keys the visitor hash. Losing it means every owner
 * re-enrols 2FA, so it belongs in a password manager as well as the server.
 */
import path from "node:path";

export const IS_PROD = process.env.NODE_ENV === "production";

/** Where the database and backups live. Mount this as a volume in Docker. */
export function dataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.env.OWNERHQ_DATA_DIR?.trim() || "./data");
}

/** The site-wide secret. Refuses to run in production without a real one. */
export function appSecret(): string {
  const s = process.env.OWNERHQ_SECRET?.trim() ?? "";
  if (s.length >= 32) return s;
  if (IS_PROD) {
    throw new Error("OWNERHQ_SECRET must be set to at least 32 random characters (openssl rand -hex 32).");
  }
  // Development and tests only: a fixed, obviously-not-secret value.
  return "ownerhq-development-secret-do-not-use-in-production";
}

/**
 * Whether to believe the client address a reverse proxy reports. Off by
 * default: without a proxy in front, anyone can send X-Forwarded-For and
 * dodge the sign-in rate limit with a made-up address.
 *   "cloudflare" — CF-Connecting-IP (and CF-IPCountry for the country)
 *   "forwarded"  — the last address in X-Forwarded-For (the one your proxy
 *                  added), else X-Real-IP. "1" and "true" mean the same.
 */
export function trustProxy(): "off" | "cloudflare" | "forwarded" {
  const v = (process.env.OWNERHQ_TRUST_PROXY ?? "").trim().toLowerCase();
  if (v === "cloudflare") return "cloudflare";
  if (v === "1" || v === "true" || v === "forwarded") return "forwarded";
  return "off";
}

/** Session lifetime. An admin console signs out on its own within a working day. */
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
