/**
 * Sessions: a random token in an HttpOnly cookie, stored only as its hash, so
 * a copy of the database cannot sign anyone in.
 */
import { SESSION_TTL_MS, IS_PROD } from "../config.ts";
import { randomToken, sha256 } from "../crypto.ts";
import { db } from "../db.ts";

export const SESSION_COOKIE = IS_PROD ? "__Host-ownerhq" : "ownerhq";

export interface Session {
  tokenHash: string;
  ownerId: number;
  email: string;
  createdAt: number;
  expiresAt: number;
}

export function createSession(ownerId: number, meta: { ip: string; userAgent: string }, nowMs = Date.now()): { token: string; expiresAt: number } {
  const token = randomToken();
  const expiresAt = nowMs + SESSION_TTL_MS;
  db()
    .prepare("INSERT INTO sessions (token_hash, owner_id, created_at, expires_at, last_seen_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(sha256(token), ownerId, nowMs, expiresAt, nowMs, meta.ip, meta.userAgent.slice(0, 300));
  return { token, expiresAt };
}

/** The live session for a cookie value, or null. Expired rows are removed on sight. */
export function sessionFor(token: string | undefined | null, nowMs = Date.now()): Session | null {
  if (!token || token.length < 20 || token.length > 200) return null;
  const hash = sha256(token);
  const row = db()
    .prepare("SELECT s.token_hash, s.owner_id, s.created_at, s.expires_at, s.last_seen_at, o.email FROM sessions s JOIN owners o ON o.id = s.owner_id WHERE s.token_hash = ?")
    .get(hash) as { token_hash: string; owner_id: number; created_at: number; expires_at: number; last_seen_at: number; email: string } | undefined;
  if (!row) return null;
  if (row.expires_at <= nowMs) {
    db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(hash);
    return null;
  }
  // Touch at most once a minute: a dashboard polls, and every poll writing a row is waste.
  if (nowMs - row.last_seen_at > 60_000) db().prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?").run(nowMs, hash);
  return { tokenHash: row.token_hash, ownerId: row.owner_id, email: row.email, createdAt: row.created_at, expiresAt: row.expires_at };
}

export function endSession(token: string | undefined | null) {
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
}

export function revokeSession(tokenHash: string): boolean {
  return db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash).changes > 0;
}

export interface SessionRow {
  tokenHash: string;
  email: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
  ip: string;
  userAgent: string;
}

export function activeSessions(nowMs = Date.now()): SessionRow[] {
  return (
    db()
      .prepare(
        "SELECT s.token_hash, o.email, s.created_at, s.last_seen_at, s.expires_at, s.ip, s.user_agent FROM sessions s JOIN owners o ON o.id = s.owner_id WHERE s.expires_at > ? ORDER BY s.last_seen_at DESC",
      )
      .all(nowMs) as { token_hash: string; email: string; created_at: number; last_seen_at: number; expires_at: number; ip: string; user_agent: string }[]
  ).map((r) => ({ tokenHash: r.token_hash, email: r.email, createdAt: r.created_at, lastSeenAt: r.last_seen_at, expiresAt: r.expires_at, ip: r.ip, userAgent: r.user_agent }));
}

/** The Set-Cookie value for a new session, or for clearing one. */
export function sessionCookie(token: string | null, expiresAt = 0): string {
  const parts = [
    `${SESSION_COOKIE}=${token ?? ""}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    token ? `Expires=${new Date(expiresAt).toUTCString()}` : "Max-Age=0",
  ];
  // __Host- cookies must be Secure; production runs behind HTTPS.
  if (IS_PROD) parts.push("Secure");
  return parts.join("; ");
}
