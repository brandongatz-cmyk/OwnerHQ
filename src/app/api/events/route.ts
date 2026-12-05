import { acceptServerEvent } from "@/lib/ingest";
import { allow } from "@/lib/rate";
import { siteBySecret } from "@/lib/sites";

/**
 * Events from a site's own server: `Authorization: Bearer ohq_sk_…` and a JSON
 * body of one event, or {"events": [...]} with up to 100.
 *
 *   curl -X POST https://hq.example.com/api/events \
 *     -H "Authorization: Bearer ohq_sk_..." -H "Content-Type: application/json" \
 *     -d '{"name":"signup","user":"u_123","props":{"plan":"free"}}'
 */
export async function POST(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const site = siteBySecret(auth.replace(/^Bearer\s+/i, "").trim());
  if (!site) return Response.json({ error: "Unknown or missing site key." }, { status: 401 });
  if (!allow(`events:${site.id}`, 6000, 60_000)) return Response.json({ error: "Too many events this minute." }, { status: 429 });
  const text = await request.text();
  if (text.length > 512_000) return Response.json({ error: "Body too large." }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return Response.json({ error: "Send JSON." }, { status: 400 });
  }
  const list = body && typeof body === "object" && Array.isArray((body as { events?: unknown }).events) ? ((body as { events: unknown[] }).events) : [body];
  if (list.length > 100) return Response.json({ error: "Up to 100 events per request." }, { status: 400 });
  const errors: { index: number; error: string }[] = [];
  let accepted = 0;
  list.forEach((e, index) => {
    const r = e && typeof e === "object" ? acceptServerEvent(site, e as Record<string, unknown>) : { ok: false as const, status: 400, error: "not an object" };
    if (r.ok) accepted++;
    else errors.push({ index, error: r.error });
  });
  return Response.json({ accepted, errors }, { status: errors.length && !accepted ? 400 : 200 });
}
