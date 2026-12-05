import { sweep } from "@/lib/auth/throttle";
import { acceptBrowserEvent } from "@/lib/ingest";
import { allow } from "@/lib/rate";
import { clientIp, country } from "@/lib/request";
import { hostAllowed, siteByPublicId } from "@/lib/sites";

/**
 * Where the tracking snippet reports. Public by design; the guards are that
 * the page and the browser's Origin must both be on the site's own domains
 * (ingest.ts), and a per-address rate limit.
 *
 * The snippet sends text/plain, which browsers post cross-origin without a
 * preflight. CORS headers are returned only to an origin the site lists.
 */
function cors(origin: string | null, allowed: boolean): HeadersInit {
  return allowed && origin
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" }
    : { Vary: "Origin" };
}

export async function OPTIONS(request: Request) {
  // A preflight carries no body, so no site to check against: allow the
  // method, and let the POST itself decide.
  const origin = request.headers.get("origin");
  return new Response(null, { status: 204, headers: { ...cors(origin, Boolean(origin)), "Access-Control-Max-Age": "86400" } });
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const ip = clientIp(request.headers);
  if (!allow(`collect:${ip}`, 300, 60_000)) return new Response(null, { status: 429 });
  const text = await request.text();
  if (text.length > 8192) return new Response(null, { status: 413 });
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const site = typeof body?.s === "string" ? siteByPublicId(body.s) : null;
  if (!site) return new Response(null, { status: 404 });
  let originOk = false;
  try {
    originOk = Boolean(origin) && hostAllowed(site, new URL(origin!).host);
  } catch {
    originOk = false;
  }
  const r = acceptBrowserEvent(site, body, { ip, userAgent: request.headers.get("user-agent") ?? "", country: country(request.headers), origin });
  // Now and then, clear out old sign-in throttle windows.
  if (Math.random() < 0.001) sweep();
  return new Response(null, { status: r.ok ? 204 : r.status, headers: cors(origin, originOk) });
}
