import { audit } from "@/lib/audit";
import { requireOwner } from "@/lib/auth/guard";
import { revokeSession, sessionCookie } from "@/lib/auth/session";

export async function POST(request: Request) {
  const g = requireOwner(request, { mutating: true });
  if (g.ok) {
    revokeSession(g.session.tokenHash);
    audit({ action: "sign_out", ok: true, ownerId: g.session.ownerId, ip: g.ip, userAgent: g.userAgent });
  }
  // Clear the cookie either way: a stale one is no use to anybody.
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(null) } });
}
