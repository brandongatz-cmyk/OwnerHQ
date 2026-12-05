import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDataDir } from "./_setup.ts";

freshDataDir("ingest");

const sites = await import("../src/lib/sites.ts");
const ingest = await import("../src/lib/ingest.ts");
const stats = await import("../src/lib/stats.ts");
const { db } = await import("../src/lib/db.ts");
const { csvCell } = await import("../src/lib/csv.ts");

const T0 = Date.UTC(2026, 11, 5, 12, 0, 0);
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const created = sites.createSite({ name: "Example", domains: ["https://www.Example.com/", "*.shop.example.net", "nonsense"] }, T0);
assert.ok(created.ok);
const site = created.ok ? created.site : (null as never);
const secret = created.ok ? created.secret : "";
const ctx = { ip: "203.0.113.9", userAgent: IPHONE, country: "US", origin: "https://example.com" };

test("domains are normalised, junk is dropped, wildcards cover subdomains", () => {
  assert.deepEqual(site.domains, ["example.com", "*.shop.example.net"]);
  assert.equal(sites.hostAllowed(site, "www.example.com"), true);
  assert.equal(sites.hostAllowed(site, "eu.shop.example.net"), true);
  assert.equal(sites.hostAllowed(site, "shop.example.net"), true);
  assert.equal(sites.hostAllowed(site, "evil-example.com"), false);
  assert.equal(sites.hostAllowed(site, "example.com.evil.io"), false);
});

test("the server key is shown once and kept only as a hash", () => {
  assert.ok(secret.startsWith("ohq_sk_"));
  const row = db().prepare("SELECT secret_hash FROM sites").get() as { secret_hash: string };
  assert.notEqual(row.secret_hash, secret);
  assert.equal(sites.siteBySecret(secret)?.id, site.id);
  assert.equal(sites.siteBySecret("ohq_sk_wrong"), null);
});

test("a page view keeps the path, drops the query, and reads the campaign first", () => {
  const r = ingest.acceptBrowserEvent(site, { k: "pageview", u: "https://example.com/reset?token=SECRET123&utm_source=news&utm_campaign=dec#frag", r: "https://www.google.com/search?q=private" }, ctx, T0);
  assert.equal(r.ok, true);
  const row = db().prepare("SELECT * FROM events ORDER BY id DESC LIMIT 1").get() as Record<string, unknown>;
  assert.equal(row.path, "/reset");
  assert.equal(row.utm_source, "news");
  assert.equal(row.utm_campaign, "dec");
  assert.equal(row.referrer_host, "google.com");
  assert.equal(row.device, "mobile");
  assert.equal(row.os, "iOS");
  assert.ok(!JSON.stringify(row).includes("SECRET123"), "query values are never stored");
  assert.ok(!JSON.stringify(row).includes("203.0.113.9"), "the address is never stored");
});

test("a page on someone else's domain, or a missing origin, is refused", () => {
  const before = (db().prepare("SELECT COUNT(*) AS n FROM events").get() as { n: number }).n;
  assert.equal(ingest.acceptBrowserEvent(site, { k: "pageview", u: "https://elsewhere.com/" }, ctx, T0).ok, false);
  assert.equal(ingest.acceptBrowserEvent(site, { k: "pageview", u: "https://example.com/" }, { ...ctx, origin: "https://elsewhere.com" }, T0).ok, false);
  assert.equal(ingest.acceptBrowserEvent(site, { k: "pageview", u: "https://example.com/" }, { ...ctx, origin: null }, T0).ok, false);
  assert.equal(ingest.acceptBrowserEvent(site, { k: "wat", u: "https://example.com/" }, ctx, T0).ok, false);
  const after = (db().prepare("SELECT COUNT(*) AS n FROM events").get() as { n: number }).n;
  assert.equal(after, before);
});

test("bots are accepted politely and not recorded", () => {
  const before = (db().prepare("SELECT COUNT(*) AS n FROM events").get() as { n: number }).n;
  const r = ingest.acceptBrowserEvent(site, { k: "pageview", u: "https://example.com/" }, { ...ctx, userAgent: "Googlebot/2.1 (+http://www.google.com/bot.html)" }, T0);
  assert.equal(r.ok, true);
  assert.equal((db().prepare("SELECT COUNT(*) AS n FROM events").get() as { n: number }).n, before);
});

test("the same visitor is one visitor within a day and a stranger the next", () => {
  const a = ingest.visitorId(site.id, ctx.ip, IPHONE, T0);
  const b = ingest.visitorId(site.id, ctx.ip, IPHONE, T0 + 3_600_000);
  const tomorrow = ingest.visitorId(site.id, ctx.ip, IPHONE, T0 + 86_400_000);
  assert.equal(a, b);
  assert.notEqual(a, tomorrow);
  // Yesterday's salt is gone two days on, so old hashes can't be recomputed.
  ingest.dailySalt(T0 + 2 * 86_400_000);
  const days = (db().prepare("SELECT day FROM salts ORDER BY day").all() as { day: string }[]).map((r) => r.day);
  assert.ok(!days.includes("2026-12-05"));
});

test("an outbound click keeps host and path, never the affiliate query", () => {
  ingest.acceptBrowserEvent(site, { k: "outbound", u: "https://example.com/gear", t: "https://www.amazon.com/dp/B000?tag=mytag-20&ref=x" }, ctx, T0);
  const row = db().prepare("SELECT target FROM events WHERE kind = 'outbound' ORDER BY id DESC LIMIT 1").get() as { target: string };
  assert.equal(row.target, "www.amazon.com/dp/B000");
});

test("props are flattened and capped; anything odd is dropped", () => {
  const p = JSON.parse(ingest.cleanProps({ plan: "pro", seats: 3, ok: true, nested: { a: 1 }, "bad key!": 1, long: "x".repeat(500) }));
  assert.deepEqual(Object.keys(p).sort(), ["long", "ok", "plan", "seats"]);
  assert.equal(p.long.length, 200);
  assert.equal(ingest.cleanProps([1, 2]), "");
});

test("a server event needs a clean name, takes cents, and hashes the app's user id", () => {
  assert.equal(ingest.acceptServerEvent(site, { name: "" }, T0).ok, false);
  assert.equal(ingest.acceptServerEvent(site, { name: "signup", value_cents: 12.5 }, T0).ok, false);
  assert.equal(ingest.acceptServerEvent(site, { name: "signup", at: T0 + 86_400_000 }, T0).ok, false);
  const r = ingest.acceptServerEvent(site, { name: "purchase", value_cents: 4999, user: "user_123", props: { plan: "pro" } }, T0);
  assert.equal(r.ok, true);
  const row = db().prepare("SELECT * FROM events WHERE kind = 'server' ORDER BY id DESC LIMIT 1").get() as Record<string, unknown>;
  assert.equal(row.value_cents, 4999);
  assert.notEqual(row.visitor, "user_123");
  assert.equal(row.source, "server");
});

test("the overview adds it all up", () => {
  const o = stats.overview(site.id, "24h", T0 + 1000);
  assert.equal(o.now.pageviews, 1);
  assert.equal(o.now.visitors, 1);
  assert.equal(o.now.outbound, 1);
  assert.equal(o.now.revenueCents, 4999);
  assert.equal(o.pages[0].label, "/reset");
  assert.equal(o.referrers[0].label, "google.com");
  assert.ok(o.series.length >= 24);
});

test("CSV cells can't smuggle a spreadsheet formula", () => {
  assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell("a,b"), '"a,b"');
});

test("deleting a site deletes its events", () => {
  assert.equal(sites.deleteSite(site.id), true);
  assert.equal((db().prepare("SELECT COUNT(*) AS n FROM events").get() as { n: number }).n, 0);
});
