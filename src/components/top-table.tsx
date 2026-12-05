import { n } from "./format";

type Row = { label: string; count: number; visitors: number };

export function TopTable({ title, rows, labelHead = "", empty = "Nothing yet." }: { title: string; rows: Row[]; labelHead?: string; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section className="panel p-4">
      <h2 className="mb-2 font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="muted text-sm">{empty}</p>
      ) : (
        <table className="tbl" style={{ tableLayout: "fixed" }}>
          <thead>
            <tr><th>{labelHead}</th><th className="num" style={{ width: "5.5rem" }}>Visitors</th><th className="num" style={{ width: "4.5rem" }}>Views</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <td className="relative" style={{ overflowWrap: "anywhere" }}>
                  <span aria-hidden className="absolute inset-y-1 left-0 rounded" style={{ width: `${(r.count / max) * 100}%`, background: "var(--accent)", opacity: 0.1 }} />
                  <span className="relative">{r.label}</span>
                </td>
                <td className="num">{n(r.visitors)}</td>
                <td className="num">{n(r.count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
