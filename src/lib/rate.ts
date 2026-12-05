/**
 * An in-memory limiter for the hot public endpoints (/api/collect,
 * /api/events), where a database write per check would double the load.
 * Per process; good enough to stop one client flooding, which is its job.
 */
const buckets = new Map<string, { start: number; n: number }>();

export function allow(key: string, limit: number, windowMs: number, nowMs = Date.now()): boolean {
  const b = buckets.get(key);
  if (!b || nowMs - b.start >= windowMs) {
    buckets.set(key, { start: nowMs, n: 1 });
    if (buckets.size > 50_000) prune(nowMs, windowMs);
    return true;
  }
  if (b.n >= limit) return false;
  b.n++;
  return true;
}

function prune(nowMs: number, windowMs: number) {
  for (const [k, b] of buckets) if (nowMs - b.start >= windowMs) buckets.delete(k);
}
