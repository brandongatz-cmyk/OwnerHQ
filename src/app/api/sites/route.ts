import { audit } from "@/lib/audit";
import { jsonBody, requireOwner } from "@/lib/auth/guard";
import { createSite } from "@/lib/sites";

export async function POST(request: Request) {
  const g = requireOwner(request, { mutating: true });
  if (!g.ok) return g.response;
  const body = await jsonBody(request);
  const domains = typeof body?.domains === "string" ? body.domains.split(/[\s,]+/) : Array.isArray(body?.domains) ? body.domains.map(String) : [];
  const r = createSite({ name: typeof body?.name === "string" ? body.name : "", domains });
  if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
  audit({ action: "site_created", ok: true, ownerId: g.session.ownerId, detail: `${r.site.name} (${r.site.domains.join(", ")})`, ip: g.ip, userAgent: g.userAgent });
  return Response.json({ site: r.site, secret: r.secret }, { headers: { "Cache-Control": "no-store" } });
}
