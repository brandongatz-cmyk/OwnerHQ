/** The access log: every sign-in, refusal and sensitive action, for the Security tab. */
import { db } from "./db.ts";

export type AuditAction =
  | "setup"
  | "sign_in"
  | "sign_out"
  | "session_revoked"
  | "site_created"
  | "site_key_rotated"
  | "site_deleted"
  | "export"
  | "backup";

export function audit(entry: { action: AuditAction; ok: boolean; ownerId?: number | null; detail?: string; ip?: string; userAgent?: string }, nowMs = Date.now()) {
  db()
    .prepare("INSERT INTO access_log (at, owner_id, action, ok, detail, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(nowMs, entry.ownerId ?? null, entry.action, entry.ok ? 1 : 0, (entry.detail ?? "").slice(0, 300), entry.ip ?? "", (entry.userAgent ?? "").slice(0, 300));
}

export interface AuditRow {
  id: number;
  at: number;
  ownerEmail: string | null;
  action: AuditAction;
  ok: boolean;
  detail: string;
  ip: string;
  userAgent: string;
}

export function recentAudit(limit = 200): AuditRow[] {
  return (
    db()
      .prepare(
        `SELECT a.id, a.at, o.email AS owner_email, a.action, a.ok, a.detail, a.ip, a.user_agent
         FROM access_log a LEFT JOIN owners o ON o.id = a.owner_id ORDER BY a.at DESC LIMIT ?`,
      )
      .all(limit) as { id: number; at: number; owner_email: string | null; action: AuditAction; ok: number; detail: string; ip: string; user_agent: string }[]
  ).map((r) => ({ id: r.id, at: r.at, ownerEmail: r.owner_email, action: r.action, ok: r.ok === 1, detail: r.detail, ip: r.ip, userAgent: r.user_agent }));
}

/** Refused sign-ins in the last `windowMs`, for the Security page's warning line. */
export function refusedSignIns(windowMs = 86_400_000, nowMs = Date.now()): number {
  const r = db().prepare("SELECT COUNT(*) AS n FROM access_log WHERE action = 'sign_in' AND ok = 0 AND at >= ?").get(nowMs - windowMs) as { n: number };
  return r.n;
}
