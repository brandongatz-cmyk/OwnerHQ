import { audit } from "@/lib/audit";
import { requireOwner } from "@/lib/auth/guard";
import { rotateSecret, siteById } from "@/lib/sites";

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = requireOwner(request, { mutating: true });
  if (!g.ok) return g.response;
  const site = siteById(Number((await ctx.params).id));
  if (!site) return Response.json({ error: "No such site." }, { status: 404 });
  const secret = rotateSecret(site.id);
  audit({ action: "site_key_rotated", ok: Boolean(secret), ownerId: g.session.ownerId, detail: site.name, ip: g.ip, userAgent: g.userAgent });
  return Response.json({ secret }, { headers: { "Cache-Control": "no-store" } });
}
