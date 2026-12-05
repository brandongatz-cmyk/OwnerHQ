import Link from "next/link";
import { notFound } from "next/navigation";
import { Bars } from "@/components/chart";
import { change, money, n, when } from "@/components/format";
import { TopTable } from "@/components/top-table";
import { siteById } from "@/lib/sites";
import { eventSummary, liveVisitors, overview, pages, parsePeriod, PERIODS, recentEvents, type Period } from "@/lib/stats";
import { SiteSettings } from "./site-settings";

const TABS = { overview: "Overview", pages: "Pages", events: "Events", settings: "Settings" } as const;
type Tab = keyof typeof TABS;

export default async function SiteTab({ params, searchParams }: { params: Promise<{ site: string; tab: string }>; searchParams: Promise<{ period?: string }> }) {
  const { site: rawId, tab: rawTab } = await params;
  const site = siteById(Number(rawId));
  if (!site || !(rawTab in TABS)) notFound();
  const tab = rawTab as Tab;
  const period = parsePeriod((await searchParams).period);
  const base = `/s/${site.id}`;

  return (
    <main className="space-y-5">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h1 className="text-2xl font-semibold">{site.name}</h1>
        <p className="muted text-sm">{n(liveVisitors(site.id))} on now · {site.domains.join(", ")}</p>
      </div>
      <nav className="scroll-x flex gap-1 text-sm" aria-label="Site sections">
        {(Object.keys(TABS) as Tab[]).map((t) => (
          <Link key={t} href={`${base}/${t}?period=${period}`} className={`btn ${t === tab ? "" : "btn-quiet"}`} aria-current={t === tab ? "page" : undefined}>
            {TABS[t]}
          </Link>
        ))}
      </nav>
      {tab !== "settings" && (
        <div className="flex flex-wrap items-center gap-1 text-sm">
          {(Object.keys(PERIODS) as Period[]).map((p) => (
            <Link key={p} href={`${base}/${tab}?period=${p}`} className={`btn ${p === period ? "" : "btn-quiet"}`} aria-current={p === period ? "true" : undefined}>
              {p}
            </Link>
          ))}
          <a className="btn btn-quiet ml-auto" href={`/api/export?site=${site.id}&period=${period}`}>Export CSV</a>
        </div>
      )}
      {tab === "overview" && <Overview siteId={site.id} period={period} />}
      {tab === "pages" && <TopTable title="Pages" labelHead="Path" rows={pages(site.id, period)} />}
      {tab === "events" && <Events siteId={site.id} period={period} />}
      {tab === "settings" && <SiteSettings site={site} />}
    </main>
  );
}

function Overview({ siteId, period }: { siteId: number; period: Period }) {
  const o = overview(siteId, period);
  const cards: [string, number, number, (v: number) => string][] = [
    ["Visitors", o.now.visitors, o.before.visitors, n],
    ["Page views", o.now.pageviews, o.before.pageviews, n],
    ["Outbound clicks", o.now.outbound, o.before.outbound, n],
    ["Events", o.now.events + o.now.server, o.before.events + o.before.server, n],
    ["Errors", o.now.errors, o.before.errors, n],
    ["Revenue", o.now.revenueCents, o.before.revenueCents, money],
  ];
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {cards.map(([label, now, before, fmt]) => (
          <li key={label} className="panel p-3">
            <p className="muted text-xs font-semibold uppercase tracking-wide">{label}</p>
            <p className="text-2xl font-semibold tabular-nums">{fmt(now)}</p>
            <p className="muted text-xs">{change(now, before)} vs the {period} before</p>
          </li>
        ))}
      </ul>
      <Bars series={o.series} />
      <div className="grid gap-4 md:grid-cols-2">
        <TopTable title="Top pages" labelHead="Path" rows={o.pages} />
        <TopTable title="Referrers" labelHead="Site" rows={o.referrers} empty="No referrers yet (direct visits and browsers that hide them)." />
        <TopTable title="Campaigns" labelHead="utm_campaign" rows={o.campaigns} empty="No tagged campaigns." />
        <TopTable title="Sources" labelHead="utm_source" rows={o.sources} empty="No tagged sources." />
        <TopTable title="Outbound links" labelHead="Link" rows={o.outbound} />
        <TopTable title="Countries" labelHead="Country" rows={o.countries} empty="Country needs Cloudflare in front (OWNERHQ_TRUST_PROXY=cloudflare)." />
        <TopTable title="Devices" labelHead="Device" rows={o.devices} />
        <TopTable title="Browsers" labelHead="Browser" rows={o.browsers} />
        <TopTable title="Operating systems" labelHead="OS" rows={o.os} />
      </div>
    </>
  );
}

function Events({ siteId, period }: { siteId: number; period: Period }) {
  const summary = eventSummary(siteId, period);
  const recent = recentEvents(siteId, 100);
  return (
    <>
      <section className="panel p-4">
        <h2 className="mb-2 font-semibold">Events in this period</h2>
        {summary.length === 0 ? (
          <p className="muted text-sm">None yet. Outbound clicks, errors, named events and server events appear here.</p>
        ) : (
          <table className="tbl" style={{ tableLayout: "fixed" }}>
            <thead><tr><th>Event</th><th className="num" style={{ width: "4.5rem" }}>Count</th><th className="num" style={{ width: "5.5rem" }}>Value</th></tr></thead>
            <tbody>
              {summary.map((e) => (
                <tr key={`${e.kind}:${e.label}`}>
                  <td style={{ overflowWrap: "anywhere" }}>{e.label}<span className="muted block text-xs">{e.kind} · {n(e.visitors)} visitor{e.visitors === 1 ? "" : "s"}</span></td>
                  <td className="num">{n(e.count)}</td>
                  <td className="num">{e.valueCents === null ? "–" : money(e.valueCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <section className="panel p-4">
        <h2 className="mb-2 font-semibold">Latest 100</h2>
        {recent.length === 0 ? (
          <p className="muted text-sm">Nothing has arrived yet.</p>
        ) : (
          <ul>
            {recent.map((e, i) => (
              <li key={i} className="border-b py-2 text-sm last:border-0" style={{ borderColor: "var(--line)", overflowWrap: "anywhere" }}>
                <p className="flex flex-wrap justify-between gap-x-3">
                  <strong>{e.kind}{e.name ? `: ${e.name}` : ""}{e.valueCents !== null ? ` (${money(e.valueCents)})` : ""}</strong>
                  <span className="muted whitespace-nowrap text-xs">{when(e.at)}</span>
                </p>
                {(e.target || e.path) && <p>{e.target || e.path}{e.referrerHost ? <span className="muted"> · from {e.referrerHost}</span> : null}</p>}
                {e.props && e.props !== "{}" ? <p className="muted mono">{e.props}</p> : null}
                <p className="muted text-xs">{[e.device, e.browser, e.os, e.country].filter(Boolean).join(" · ") || e.source}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
