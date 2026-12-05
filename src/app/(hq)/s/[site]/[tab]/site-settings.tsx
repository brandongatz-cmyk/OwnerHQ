"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { send } from "@/components/post";
import { SnippetHelp } from "@/components/snippet-help";
import type { Site } from "@/lib/sites";

export function SiteSettings({ site }: { site: Site }) {
  const router = useRouter();
  const [domains, setDomains] = useState(site.domains.join(", "));
  const [domainMsg, setDomainMsg] = useState("");
  const [secret, setSecret] = useState("");
  const [confirmName, setConfirmName] = useState("");
  const [error, setError] = useState("");

  async function saveDomains(e: React.FormEvent) {
    e.preventDefault();
    const r = await send(`/api/sites/${site.id}`, "PATCH", { domains });
    setDomainMsg(r.ok ? "Saved." : (r.data.error ?? "Something went wrong."));
  }
  async function rotate() {
    if (!confirm("Make a new secret key? The old one stops working at once, so update the site's server straight after.")) return;
    const r = await send<{ secret: string }>(`/api/sites/${site.id}/rotate`, "POST");
    if (r.ok) setSecret(r.data.secret);
    else setError(r.data.error ?? "Something went wrong.");
  }
  async function remove(e: React.FormEvent) {
    e.preventDefault();
    const r = await send(`/api/sites/${site.id}`, "DELETE", { confirm: confirmName });
    if (r.ok) router.replace("/sites");
    else setError(r.data.error ?? "Something went wrong.");
  }

  return (
    <div className="space-y-5">
      <section className="panel p-5">
        <h2 className="mb-3 text-lg font-semibold">Connect {site.name}</h2>
        <SnippetHelp publicId={site.publicId} />
      </section>
      <form onSubmit={saveDomains} className="panel space-y-3 p-5">
        <h2 className="text-lg font-semibold">Domains</h2>
        <input className="input" value={domains} onChange={(e) => setDomains(e.target.value)} aria-label="Domains" />
        <div className="flex items-center gap-3">
          <button className="btn">Save domains</button>
          {domainMsg && <span className="text-sm" role="status">{domainMsg}</span>}
        </div>
      </form>
      <section className="panel space-y-3 p-5">
        <h2 className="text-lg font-semibold">Secret key</h2>
        <p className="text-sm">Current key ends in <code>…{site.secretHint}</code>.</p>
        {secret ? (
          <>
            <p className="label">New key — shown this once</p>
            <p className="pre mono select-all">{secret}</p>
          </>
        ) : (
          <button className="btn btn-quiet" onClick={rotate}>Rotate key</button>
        )}
      </section>
      <form onSubmit={remove} className="panel space-y-3 p-5">
        <h2 className="text-lg font-semibold">Delete site</h2>
        <p className="text-sm">Deletes {site.name} and all its history. Take a backup first if you might want it back.</p>
        <input className="input" value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={`Type ${site.name} to confirm`} aria-label="Site name to confirm" />
        <button className="btn btn-bad" disabled={confirmName !== site.name}>Delete {site.name}</button>
      </form>
      {error && <p className="err" role="alert">{error}</p>}
    </div>
  );
}
