import { audit } from "@/lib/audit";
import { requireOwner } from "@/lib/auth/guard";
import { revokeSession } from "@/lib/auth/session";

export async function DELETE(request: Request, ctx: { params: Promise<{ hash: string }> }) {
  const g = requireOwner(request, { mutating: true });
  if (!g.ok) return g.response;
  const hash = (await ctx.params).hash;
  if (!/^[a-f0-9]{64}$/.test(hash)) return Response.json({ error: "No such session." }, { status: 404 });
  const ok = revokeSession(hash);
  audit({ action: "session_revoked", ok, ownerId: g.session.ownerId, detail: hash === g.session.tokenHash ? "own session" : "", ip: g.ip, userAgent: g.userAgent });
  return Response.json({ ok });
}
