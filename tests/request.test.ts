import { test } from "node:test";
import assert from "node:assert/strict";
import { freshDataDir } from "./_setup.ts";

freshDataDir("request");

const { clientIp, sameOrigin } = await import("../src/lib/request.ts");
const { allow } = await import("../src/lib/rate.ts");
const { SNIPPET } = await import("../src/lib/snippet.ts");

const h = (o: Record<string, string>) => new Headers(o);

test("without a trusted proxy, forwarded headers are ignored", () => {
  delete process.env.OWNERHQ_TRUST_PROXY;
  assert.equal(clientIp(h({ "x-forwarded-for": "1.2.3.4", "cf-connecting-ip": "5.6.7.8" })), "direct");
});

test("behind a proxy, the address the proxy added (rightmost) is believed, not the client's own claim", () => {
  process.env.OWNERHQ_TRUST_PROXY = "forwarded";
  assert.equal(clientIp(h({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" })), "203.0.113.7");
  assert.equal(clientIp(h({ "x-real-ip": "203.0.113.8" })), "203.0.113.8");
  process.env.OWNERHQ_TRUST_PROXY = "cloudflare";
  assert.equal(clientIp(h({ "cf-connecting-ip": "198.51.100.2", "x-forwarded-for": "1.1.1.1" })), "198.51.100.2");
  delete process.env.OWNERHQ_TRUST_PROXY;
});

test("same-origin check: Origin must match Host; X-Forwarded-Host only counts behind a proxy", () => {
  const req = (headers: Record<string, string>) => new Request("http://hq.test/api/sites", { method: "POST", headers });
  assert.equal(sameOrigin(req({ origin: "https://hq.example.com", host: "hq.example.com" })), true);
  assert.equal(sameOrigin(req({ origin: "https://evil.test", host: "hq.example.com" })), false);
  assert.equal(sameOrigin(req({ host: "hq.example.com" })), false);
  assert.equal(sameOrigin(req({ origin: "https://evil.test", host: "hq.example.com", "x-forwarded-host": "evil.test" })), false);
  process.env.OWNERHQ_TRUST_PROXY = "forwarded";
  assert.equal(sameOrigin(req({ origin: "https://hq.example.com", host: "ownerhq:3000", "x-forwarded-host": "hq.example.com" })), true);
  delete process.env.OWNERHQ_TRUST_PROXY;
});

test("the in-memory limiter stops a flood and resets after its window", () => {
  for (let i = 0; i < 3; i++) assert.equal(allow("t", 3, 1000, 0), true);
  assert.equal(allow("t", 3, 1000, 10), false);
  assert.equal(allow("t", 3, 1000, 1000), true);
});

test("the snippet parses, stays small, and sets no cookies or storage", () => {
  assert.doesNotThrow(() => new Function(SNIPPET));
  assert.ok(SNIPPET.length < 2500, `snippet is ${SNIPPET.length} bytes`);
  assert.doesNotMatch(SNIPPET, /document\.cookie|localStorage|sessionStorage|indexedDB/);
  assert.match(SNIPPET, /globalPrivacyControl/);
});

test("events queued before the snippet loads are sent once it does", async () => {
  const { runInNewContext } = await import("node:vm");
  const sent: { k: string; n?: string; p?: unknown }[] = [];
  const queued = function () {} as unknown as { q: unknown[] };
  queued.q = [["early_one", { a: 1 }], ["early_two"]];
  const script = { getAttribute: (n: string) => (n === "data-site" ? "abc" : null), hasAttribute: () => true, src: "https://hq.example.com/t.js" };
  const win: Record<string, unknown> = {
    ownerhq: queued,
    addEventListener() {},
    Blob: class { parts: string[]; constructor(parts: string[]) { this.parts = parts; } },
  };
  const ctx = {
    window: win,
    document: { currentScript: script, referrer: "", visibilityState: "visible", addEventListener() {} },
    location: { href: "https://example.com/", pathname: "/", hostname: "example.com", host: "example.com" },
    history: { pushState() {}, replaceState() {} },
    navigator: { sendBeacon: (_u: string, b: { parts: string[] }) => (sent.push(JSON.parse(b.parts[0])), true) },
    addEventListener() {},
    URL,
    Blob: win.Blob,
    JSON,
  };
  runInNewContext(SNIPPET, ctx);
  assert.deepEqual(sent.map((e) => [e.k, e.n ?? null]), [["pageview", null], ["event", "early_one"], ["event", "early_two"]]);
  assert.deepEqual(sent[1].p, { a: 1 });
});
