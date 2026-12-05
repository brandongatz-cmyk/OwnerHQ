import { RevokeButton } from "@/components/client-buttons";
import { when } from "@/components/format";
import { recentAudit, refusedSignIns } from "@/lib/audit";
import { currentOwner } from "@/lib/auth/guard";
import { activeSessions } from "@/lib/auth/session";
import { parseUserAgent } from "@/lib/request";

const LABEL: Record<string, string> = {
  setup: "Set up", sign_in: "Sign-in", sign_out: "Sign-out", session_revoked: "Session signed out",
  site_created: "Site added", site_key_rotated: "Key rotated", site_deleted: "Site deleted", export: "Export", backup: "Backup",
};

export default async function SecurityPage() {
  const me = await currentOwner();
  const sessions = activeSessions();
  const log = recentAudit(200);
  const failures = refusedSignIns();
  const device = (ua: string) => { const d = parseUserAgent(ua); return [d.browser, d.os].filter(Boolean).join(" on ") || "Unknown"; };
  return (
    <main className="space-y-5">
      <h1 className="text-2xl font-semibold">Security</h1>
      <p className={failures ? "err" : "muted"}>{failures} refused sign-in{failures === 1 ? "" : "s"} in the last 24 hours.</p>
      <section className="panel p-4">
        <h2 className="mb-2 font-semibold">Signed-in sessions</h2>
        <ul>
          {sessions.map((s) => (
            <li key={s.tokenHash} className="flex flex-wrap items-center gap-3 border-b py-2 text-sm last:border-0" style={{ borderColor: "var(--line)" }}>
              <div className="mr-auto min-w-0" style={{ overflowWrap: "anywhere" }}>
                <p><strong>{s.email}</strong>{s.tokenHash === me?.tokenHash ? <span className="ok"> · this browser</span> : null}</p>
                <p className="muted text-xs">{device(s.userAgent)} · <span className="mono">{s.ip}</span> · last seen {when(s.lastSeenAt)}</p>
              </div>
              <RevokeButton hash={s.tokenHash} own={s.tokenHash === me?.tokenHash} />
            </li>
          ))}
        </ul>
      </section>
      <section className="panel p-4">
        <h2 className="mb-2 font-semibold">Access log</h2>
        <ul>
          {log.map((e) => (
            <li key={e.id} className="border-b py-2 text-sm last:border-0" style={{ borderColor: "var(--line)", overflowWrap: "anywhere" }}>
              <p className="flex flex-wrap justify-between gap-x-3">
                <strong className={e.ok ? "" : "err"}>{LABEL[e.action] ?? e.action}{e.ok ? "" : " — refused"}</strong>
                <span className="muted whitespace-nowrap text-xs">{when(e.at)}</span>
              </p>
              {e.detail ? <p className="muted text-xs">{e.detail}</p> : null}
              <p className="muted text-xs">{e.ownerEmail ?? "no owner"} · <span className="mono">{e.ip || "–"}</span></p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
