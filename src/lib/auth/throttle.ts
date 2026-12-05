/**
 * Fixed-window counters in the database, so a limit holds across restarts and
 * across every worker sharing the file.
 */
import { db } from "../db.ts";

/**
 * Count one attempt against `key`. Returns false once `limit` attempts have
 * been made within `windowMs`; the window starts at the first attempt.
 */
export function hit(key: string, limit: number, windowMs: number, nowMs = Date.now()): boolean {
  const conn = db();
  return conn.transaction(() => {
    const row = conn.prepare("SELECT window_start, count FROM throttle WHERE key = ?").get(key) as { window_start: number; count: number } | undefined;
    if (!row || nowMs - row.window_start >= windowMs) {
      conn.prepare("INSERT INTO throttle (key, window_start, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = 1").run(key, nowMs);
      return true;
    }
    if (row.count >= limit) return false;
    conn.prepare("UPDATE throttle SET count = count + 1 WHERE key = ?").run(key);
    return true;
  })();
}

/** Forget a key, e.g. an email's failure count after a good sign-in. */
export function clear(key: string) {
  db().prepare("DELETE FROM throttle WHERE key = ?").run(key);
}

/** Drop windows that ended long ago. Cheap; called now and then from the collector. */
export function sweep(nowMs = Date.now(), olderThanMs = 24 * 60 * 60 * 1000) {
  db().prepare("DELETE FROM throttle WHERE window_start < ?").run(nowMs - olderThanMs);
}
