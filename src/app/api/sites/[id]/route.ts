import { audit } from "@/lib/audit";
import { jsonBody, requireOwner } from "@/lib/auth/guard";
import { deleteSite, siteById, updateDomains } from "@/lib/sites";

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = requireOwner(request, { mutating: true });
  if (!g.ok) return g.response;
  const site = siteById(Number((await ctx.params).id));
  if (!site) return Response.json({ error: "No such site." }, { status: 404 });
  const body = await jsonBody(request);
  const domains = typeof body?.domains === "string" ? body.domains.split(/[\s,]+/) : [];
  const r = updateDomains(site.id, domains);
  if (!r.ok) return Response.json({ error: r.error }, { status: 400 });
  return Response.json({ site: siteById(site.id) });
}

/** Deleting a site deletes its history, so the request must name it exactly. */
export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = requireOwner(request, { mutating: true });
  if (!g.ok) return g.response;
  const site = siteById(Number((await ctx.params).id));
  if (!site) return Response.json({ error: "No such site." }, { status: 404 });
  const body = await jsonBody(request);
  if (body?.confirm !== site.name) return Response.json({ error: `Type the site's name, ${site.name}, to delete it.` }, { status: 400 });
  deleteSite(site.id);
  audit({ action: "site_deleted", ok: true, ownerId: g.session.ownerId, detail: site.name, ip: g.ip, userAgent: g.userAgent });
  return Response.json({ ok: true });
}
