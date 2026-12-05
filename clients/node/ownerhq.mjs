/**
 * OwnerHQ server events for Node 18+. No dependencies: copy this file into
 * your app.
 *
 *   import { ownerhq } from "./ownerhq.mjs";
 *   const hq = ownerhq({ url: process.env.OWNERHQ_URL, key: process.env.OWNERHQ_KEY });
 *   hq.track("signup", { user: user.id, props: { plan: "free" } });
 *   hq.track("purchase", { user: user.id, value_cents: 4999 });
 *
 * track() never throws and never makes your request wait: it fires in the
 * background with a short timeout, and a failure is logged once a minute at
 * most. With no url or key it does nothing, so development needs no setup.
 */
export function ownerhq({ url, key, timeoutMs = 3000, log = console.warn } = {}) {
  const endpoint = url ? new URL("/api/events", url).href : "";
  let lastWarn = 0;
  const warn = (msg) => {
    if (Date.now() - lastWarn > 60_000) {
      lastWarn = Date.now();
      log(`[ownerhq] ${msg}`);
    }
  };
  function send(events) {
    if (!endpoint || !key || events.length === 0) return Promise.resolve(false);
    return fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ events }),
      signal: AbortSignal.timeout(timeoutMs),
    })
      .then(async (res) => {
        if (!res.ok) warn(`events refused: ${res.status} ${(await res.text()).slice(0, 200)}`);
        return res.ok;
      })
      .catch((err) => {
        warn(`events not sent: ${err?.message ?? err}`);
        return false;
      });
  }
  return {
    /** One event. Options: user, value_cents, path, props, at (ms). */
    track(name, opts = {}) {
      return send([{ name, ...opts }]);
    },
    /** Up to 100 events in one request: [{ name, user, ... }]. */
    trackMany(events) {
      return send(events.slice(0, 100));
    },
  };
}
