import Link from "next/link";
import { n } from "@/components/format";
import { listSites } from "@/lib/sites";
import { liveVisitors, overview } from "@/lib/stats";
import { NewSite } from "./new-site";

export default function SitesPage() {
  const sites = listSites();
  return (
    <main className="space-y-6">
      <h1 className="text-2xl font-semibold">Sites</h1>
      {sites.length === 0 ? (
        <p className="muted">No sites yet. Add the first one below; you&apos;ll get a snippet to paste into its pages.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {sites.map((s) => {
            const o = overview(s.id, "7d").now;
            return (
              <li key={s.id}>
                <Link href={`/s/${s.id}/overview`} className="panel block p-4 hover:border-[var(--accent)]">
                  <p className="font-semibold">{s.name}</p>
                  <p className="muted truncate text-sm">{s.domains.join(", ")}</p>
                  <p className="mt-3 text-sm">
                    <strong>{n(liveVisitors(s.id))}</strong> on now · <strong>{n(o.visitors)}</strong> visitors, <strong>{n(o.pageviews)}</strong> views in 7 days
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <NewSite />
    </main>
  );
}
