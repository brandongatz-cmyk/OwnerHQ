import { n } from "./format";

/** Page views per bucket as bars, drawn server-side (no chart library). */
export function Bars({ series }: { series: { bucket: string; views: number; visitors: number }[] }) {
  const max = Math.max(1, ...series.map((s) => s.views));
  const w = 100 / Math.max(1, series.length);
  const first = series[0]?.bucket ?? "";
  const last = series[series.length - 1]?.bucket ?? "";
  return (
    <figure className="panel p-4">
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-40 w-full" role="img" aria-label={`Page views from ${first} to ${last}; peak ${n(max)}`}>
        {series.map((s, i) => {
          const h = (s.views / max) * 38;
          return (
            <rect key={s.bucket} x={i * w + w * 0.12} y={40 - h} width={w * 0.76} height={h} fill="var(--accent)" opacity={0.85}>
              <title>{`${s.bucket}: ${n(s.views)} views, ${n(s.visitors)} visitors`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption className="muted mt-2 flex justify-between text-xs"><span>{first}</span><span>peak {n(max)} views</span><span>{last}</span></figcaption>
    </figure>
  );
}
