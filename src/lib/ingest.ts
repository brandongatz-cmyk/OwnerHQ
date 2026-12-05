/**
 * Turning what a browser or a server reports into an event row.
 *
 * Privacy is decided here, once, for every site:
 * - No cookies and nothing stored in the visitor's browser.
 * - The visitor's address is never stored. A visitor is an HMAC of a salt that
 *   changes every day (UTC), the site, the address and the browser, so a
 *   visitor can be counted within a day and cannot be followed across days;
 *   the old salts are deleted.
 * - A page's query string and fragment are dropped, because that is where
 *   reset tokens, emails and search terms live. Campaign tags (utm_*) are
 *   read out first.
 * - Of a referrer, only the host is kept.
 * - Bots are not recorded at all.
 */
import { hmac, randomToken } from "./crypto.ts";
import { appSecret } from "./config.ts";
import { db } from "./db.ts";
import { parseUserAgent } from "./request.ts";
import { hostAllowed, type Site } from "./sites.ts";

export const BROWSER_KINDS = ["pageview", "click", "outbound", "error", "event"] as const;
export type BrowserKind = (typeof BROWSER_KINDS)[number];

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Today's salt, made on first use. Salts older than yesterday are deleted. */
export function dailySalt(nowMs = Date.now()): string {
  const today = day(nowMs);
  const conn = db();
  const row = conn.prepare("SELECT salt FROM salts WHERE day = ?").get(today) as { salt: string } | undefined;
  if (row) return row.salt;
  const salt = randomToken(32);
  conn.prepare("INSERT OR IGNORE INTO salts (day, salt) VALUES (?, ?)").run(today, salt);
  conn.prepare("DELETE FROM salts WHERE day < ?").run(day(nowMs - 86_400_000));
  return (conn.prepare("SELECT salt FROM salts WHERE day = ?").get(today) as { salt: string }).salt;
}

export function visitorId(siteId: number, ip: string, userAgent: string, nowMs = Date.now()): string {
  return hmac(dailySalt(nowMs), `${siteId}|${ip}|${userAgent}`).slice(0, 20);
}

function clip(v: unknown, n: number): string {
  return typeof v === "string" ? v.trim().slice(0, n) : "";
}

/** Up to 12 flat properties: short keys, scalar values. Anything else is dropped. */
export function cleanProps(raw: unknown): string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "";
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, 12)) {
    if (!/^[A-Za-z0-9_.:-]{1,40}$/.test(k)) continue;
    if (typeof v === "string") out[k] = v.slice(0, 200);
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean") out[k] = v;
  }
  return Object.keys(out).length ? JSON.stringify(out) : "";
}

export type Accepted = { ok: true } | { ok: false; status: number; error: string };

interface Context {
  ip: string;
  userAgent: string;
  country: string;
  origin: string | null;
}

/**
 * One report from the tracking snippet. The page's own address must be on one
 * of the site's domains, and so must the Origin the browser sent: a page
 * elsewhere cannot add views to someone else's site by copying the snippet.
 */
export function acceptBrowserEvent(site: Site, body: Record<string, unknown>, ctx: Context, nowMs = Date.now()): Accepted {
  const kind = body.k as BrowserKind;
  if (!BROWSER_KINDS.includes(kind)) return { ok: false, status: 400, error: "unknown kind" };
  let page: URL;
  try {
    page = new URL(clip(body.u, 2000));
  } catch {
    return { ok: false, status: 400, error: "bad url" };
  }
  if (page.protocol !== "https:" && page.protocol !== "http:") return { ok: false, status: 400, error: "bad url" };
  if (!hostAllowed(site, page.host)) return { ok: false, status: 403, error: "page is not on this site's domains" };
  if (ctx.origin) {
    try {
      if (!hostAllowed(site, new URL(ctx.origin).host)) return { ok: false, status: 403, error: "origin is not on this site's domains" };
    } catch {
      return { ok: false, status: 403, error: "bad origin" };
    }
  } else {
    return { ok: false, status: 403, error: "no origin" };
  }
  const ua = parseUserAgent(ctx.userAgent);
  if (ua.device === "bot") return { ok: true };

  let referrerHost = "";
  try {
    const r = clip(body.r, 2000);
    if (r) {
      const h = new URL(r).host.replace(/^www\./, "");
      if (!hostAllowed(site, h)) referrerHost = h.slice(0, 120);
    }
  } catch {
    /* an unreadable referrer is no referrer */
  }
  let target = "";
  if (kind === "outbound" || kind === "click") {
    try {
      const t = new URL(clip(body.t, 2000), page);
      // Outbound: host and path, never the query (affiliate links carry tags and IDs).
      target = kind === "outbound" ? `${t.host}${t.pathname}`.slice(0, 300) : clip(body.t, 300);
    } catch {
      target = clip(body.t, 300);
    }
  }
  const q = page.searchParams;
  db()
    .prepare(
      `INSERT INTO events (site_id, at, source, kind, name, path, target, referrer_host, utm_source, utm_medium, utm_campaign, visitor, device, browser, os, country, value_cents, props)
       VALUES (?, ?, 'browser', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)`,
    )
    .run(
      site.id,
      nowMs,
      kind,
      clip(body.n, 80),
      (page.pathname || "/").slice(0, 300),
      target,
      referrerHost,
      clip(q.get("utm_source"), 80),
      clip(q.get("utm_medium"), 80),
      clip(q.get("utm_campaign"), 120),
      visitorId(site.id, ctx.ip, ctx.userAgent, nowMs),
      ua.device,
      ua.browser,
      ua.os,
      ctx.country,
      cleanProps(body.p),
    );
  return { ok: true };
}

/**
 * One event from a site's own server, authenticated by its secret key: things
 * only the server knows happened (a sign-up, an order, a cancellation).
 * `user` is the app's own id for the person, if it wants events grouped; it is
 * stored as an HMAC so OwnerHQ never holds the app's ids.
 */
export function acceptServerEvent(site: Site, body: Record<string, unknown>, nowMs = Date.now()): Accepted {
  const name = clip(body.name, 80);
  if (!/^[A-Za-z0-9_.:-]{1,80}$/.test(name)) return { ok: false, status: 400, error: "name is required: letters, digits, _ . : -" };
  let valueCents: number | null = null;
  if (body.value_cents !== undefined && body.value_cents !== null) {
    const v = Number(body.value_cents);
    if (!Number.isInteger(v) || Math.abs(v) > 1e11) return { ok: false, status: 400, error: "value_cents must be a whole number of cents" };
    valueCents = v;
  }
  let at = nowMs;
  if (body.at !== undefined) {
    const t = typeof body.at === "number" ? body.at : Date.parse(String(body.at));
    // Backfill up to 30 days, nothing from the future.
    if (!Number.isFinite(t) || t > nowMs + 60_000 || t < nowMs - 30 * 86_400_000) return { ok: false, status: 400, error: "at must be within the last 30 days" };
    at = t;
  }
  const user = clip(body.user, 200);
  db()
    .prepare(
      `INSERT INTO events (site_id, at, source, kind, name, path, visitor, value_cents, props)
       VALUES (?, ?, 'server', 'server', ?, ?, ?, ?, ?)`,
    )
    .run(site.id, at, name, clip(body.path, 300), user ? hmac(appSecret(), `${site.id}|user|${user}`).slice(0, 20) : "", valueCents, cleanProps(body.props));
  return { ok: true };
}
