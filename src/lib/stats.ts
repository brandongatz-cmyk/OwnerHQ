/**
 * The numbers behind the dashboard tabs. Read-only queries over `events`.
 *
 * A note on visitors: the visitor hash changes every day by design
 * (ingest.ts), so someone who comes back tomorrow is a new visitor tomorrow.
 * Over a week, "visitors" is the sum of each day's distinct visitors — the
 * same convention cookieless analytics tools use, and labelled as such.
 */
import { db } from "./db.ts";

export const PERIODS = { "24h": 24, "7d": 24 * 7, "30d": 24 * 30, "90d": 24 * 90 } as const;
export type Period = keyof typeof PERIODS;

export function parsePeriod(raw: string | undefined | null): Period {
  return raw && raw in PERIODS ? (raw as Period) : "7d";
}

export function range(period: Period, nowMs = Date.now()): { from: number; to: number; prevFrom: number } {
  const span = PERIODS[period] * 3_600_000;
  return { from: nowMs - span, to: nowMs, prevFrom: nowMs - 2 * span };
}

type Row = Record<string, number | string | null>;
const q = (sql: string, ...args: unknown[]) => db().prepare(sql).all(...args) as Row[];
const one = (sql: string, ...args: unknown[]) => db().prepare(sql).get(...args) as Row;

/** Visitors counted per day, summed. */
function visitors(siteId: number, from: number, to: number): number {
  const r = one(
    `SELECT COALESCE(SUM(n), 0) AS v FROM (
       SELECT COUNT(DISTINCT visitor) AS n FROM events
       WHERE site_id = ? AND kind = 'pageview' AND at >= ? AND at < ? AND visitor != ''
       GROUP BY date(at / 1000, 'unixepoch'))`,
    siteId, from, to,
  );
  return Number(r.v);
}

function totals(siteId: number, from: number, to: number) {
  const r = one(
    `SELECT
       SUM(kind = 'pageview') AS pageviews,
       SUM(kind = 'outbound') AS outbound,
       SUM(kind = 'event') AS events,
       SUM(kind = 'error') AS errors,
       SUM(kind = 'server') AS server,
       COALESCE(SUM(CASE WHEN kind = 'server' THEN value_cents END), 0) AS revenue
     FROM events WHERE site_id = ? AND at >= ? AND at < ?`,
    siteId, from, to,
  );
  return {
    visitors: visitors(siteId, from, to),
    pageviews: Number(r.pageviews ?? 0),
    outbound: Number(r.outbound ?? 0),
    events: Number(r.events ?? 0),
    errors: Number(r.errors ?? 0),
    server: Number(r.server ?? 0),
    revenueCents: Number(r.revenue ?? 0),
  };
}

export type Totals = ReturnType<typeof totals>;

function top(siteId: number, col: string, from: number, to: number, where = "kind = 'pageview'", limit = 10) {
  // `col` is always one of the literals passed below, never user input.
  return q(
    `SELECT ${col} AS label, COUNT(*) AS n, COUNT(DISTINCT visitor) AS v FROM events
     WHERE site_id = ? AND at >= ? AND at < ? AND ${where} AND ${col} != ''
     GROUP BY ${col} ORDER BY n DESC LIMIT ?`,
    siteId, from, to, limit,
  ).map((r) => ({ label: String(r.label), count: Number(r.n), visitors: Number(r.v) }));
}

export type TopRow = { label: string; count: number; visitors: number };

/** Hourly buckets for 24h, daily otherwise. */
function series(siteId: number, period: Period, from: number, to: number) {
  const hourly = period === "24h";
  const fmt = hourly ? "%Y-%m-%dT%H:00" : "%Y-%m-%d";
  const rows = q(
    `SELECT strftime('${fmt}', at / 1000, 'unixepoch') AS bucket, COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors
     FROM events WHERE site_id = ? AND kind = 'pageview' AND at >= ? AND at < ? GROUP BY bucket`,
    siteId, from, to,
  );
  const by = new Map(rows.map((r) => [String(r.bucket), r]));
  const out: { bucket: string; views: number; visitors: number }[] = [];
  const step = hourly ? 3_600_000 : 86_400_000;
  for (let t = from - (from % step) + (hourly ? step : 0); t <= to; t += step) {
    const key = new Date(t).toISOString().slice(0, hourly ? 13 : 10) + (hourly ? ":00" : "");
    const r = by.get(key);
    out.push({ bucket: key, views: Number(r?.views ?? 0), visitors: Number(r?.visitors ?? 0) });
  }
  return out;
}

export function overview(siteId: number, period: Period, nowMs = Date.now()) {
  const { from, to, prevFrom } = range(period, nowMs);
  return {
    now: totals(siteId, from, to),
    before: totals(siteId, prevFrom, from),
    series: series(siteId, period, from, to),
    pages: top(siteId, "path", from, to),
    referrers: top(siteId, "referrer_host", from, to),
    campaigns: top(siteId, "utm_campaign", from, to),
    sources: top(siteId, "utm_source", from, to),
    devices: top(siteId, "device", from, to),
    browsers: top(siteId, "browser", from, to),
    os: top(siteId, "os", from, to),
    countries: top(siteId, "country", from, to),
    outbound: top(siteId, "target", from, to, "kind = 'outbound'"),
  };
}

export function pages(siteId: number, period: Period, nowMs = Date.now()) {
  const { from, to } = range(period, nowMs);
  return top(siteId, "path", from, to, "kind = 'pageview'", 200);
}

export function eventSummary(siteId: number, period: Period, nowMs = Date.now()) {
  const { from, to } = range(period, nowMs);
  return q(
    `SELECT kind, CASE WHEN name != '' THEN name ELSE kind END AS label, COUNT(*) AS n, COUNT(DISTINCT visitor) AS v,
            SUM(value_cents) AS value
     FROM events WHERE site_id = ? AND at >= ? AND at < ? AND kind != 'pageview'
     GROUP BY kind, label ORDER BY n DESC LIMIT 200`,
    siteId, from, to,
  ).map((r) => ({ kind: String(r.kind), label: String(r.label), count: Number(r.n), visitors: Number(r.v), valueCents: r.value === null ? null : Number(r.value) }));
}

export interface RawEvent {
  at: number;
  source: string;
  kind: string;
  name: string;
  path: string;
  target: string;
  referrerHost: string;
  device: string;
  browser: string;
  os: string;
  country: string;
  valueCents: number | null;
  props: string;
}

export function recentEvents(siteId: number, limit = 100, kind?: string): RawEvent[] {
  const rows = kind
    ? q("SELECT * FROM events WHERE site_id = ? AND kind = ? ORDER BY at DESC LIMIT ?", siteId, kind, limit)
    : q("SELECT * FROM events WHERE site_id = ? ORDER BY at DESC LIMIT ?", siteId, limit);
  return rows.map((r) => ({
    at: Number(r.at),
    source: String(r.source),
    kind: String(r.kind),
    name: String(r.name),
    path: String(r.path),
    target: String(r.target),
    referrerHost: String(r.referrer_host),
    device: String(r.device),
    browser: String(r.browser),
    os: String(r.os),
    country: String(r.country),
    valueCents: r.value_cents === null ? null : Number(r.value_cents),
    props: String(r.props),
  }));
}

/** Every event in a period, oldest first, for the CSV export. */
export function* exportRows(siteId: number, from: number, to: number) {
  const stmt = db().prepare("SELECT * FROM events WHERE site_id = ? AND at >= ? AND at < ? ORDER BY at ASC");
  for (const r of stmt.iterate(siteId, from, to)) yield r as Row;
}

/** Visitors in the last five minutes, across all sites, for the header. */
export function liveVisitors(siteId: number, nowMs = Date.now()): number {
  const r = one("SELECT COUNT(DISTINCT visitor) AS n FROM events WHERE site_id = ? AND kind = 'pageview' AND at >= ?", siteId, nowMs - 5 * 60_000);
  return Number(r.n);
}
