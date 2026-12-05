"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** How to connect a site, filled in with this server's own address. */
export function SnippetHelp({ publicId, secret }: { publicId: string; secret?: string }) {
  const origin = useSyncExternalStore(noop, () => window.location.origin, () => "https://hq.example.com");
  const tag = `<script defer src="${origin}/t.js" data-site="${publicId}"></script>`;
  const curl = `curl -X POST ${origin}/api/events \\\n  -H "Authorization: Bearer ${secret ?? "ohq_sk_…"}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"signup","user":"u_123","props":{"plan":"free"}}'`;
  return (
    <div className="space-y-3 text-sm">
      <p><strong>1. In every page&apos;s &lt;head&gt;:</strong></p>
      <pre className="pre mono select-all">{tag}</pre>
      <p className="muted">Counts page views (single-page apps included), clicks on links that leave the site, and uncaught errors. No cookies. Visitors whose browser sends Global Privacy Control or Do Not Track aren&apos;t counted.</p>
      <p><strong>2. Optional — events from your server</strong> (sign-ups, sales), with the secret key:</p>
      <pre className="pre mono">{curl}</pre>
      <p className="muted">Named events from the page: <code>{`ownerhq("signup_started", {plan: "pro"})`}</code>, or <code>data-ohq-event=&quot;name&quot;</code> on a link.</p>
    </div>
  );
}
