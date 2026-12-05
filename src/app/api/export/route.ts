import { audit } from "@/lib/audit";
import { requireOwner } from "@/lib/auth/guard";
import { csvLine } from "@/lib/csv";
import { siteById } from "@/lib/sites";
import { exportRows, parsePeriod, range } from "@/lib/stats";

const COLUMNS = ["at", "source", "kind", "name", "path", "target", "referrer_host", "utm_source", "utm_medium", "utm_campaign", "visitor", "device", "browser", "os", "country", "value_cents", "props"];

/** Every event for a site in the chosen period, as CSV, streamed. */
export async function GET(request: Request) {
  const g = requireOwner(request);
  if (!g.ok) return g.response;
  const url = new URL(request.url);
  const site = siteById(Number(url.searchParams.get("site")));
  if (!site) return Response.json({ error: "No such site." }, { status: 404 });
  const period = parsePeriod(url.searchParams.get("period"));
  const { from, to } = range(period);
  audit({ action: "export", ok: true, ownerId: g.session.ownerId, detail: `${site.name}, ${period}`, ip: g.ip, userAgent: g.userAgent });
  const enc = new TextEncoder();
  const rows = exportRows(site.id, from, to);
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(enc.encode(csvLine(COLUMNS)));
    },
    pull(c) {
      // A few hundred rows per pull keeps memory flat on a big export.
      for (let i = 0; i < 500; i++) {
        const next = rows.next();
        if (next.done) return c.close();
        const r = next.value;
        c.enqueue(enc.encode(csvLine(COLUMNS.map((k) => (k === "at" ? new Date(Number(r.at)).toISOString() : r[k])))));
      }
    },
  });
  const slug = site.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ownerhq-${slug}-${period}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
