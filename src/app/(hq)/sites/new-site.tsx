"use client";

import { useState } from "react";
import { send } from "@/components/post";
import { SnippetHelp } from "@/components/snippet-help";

export function NewSite() {
  const [name, setName] = useState("");
  const [domains, setDomains] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ id: number; publicId: string; name: string; secret: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await send<{ site: { id: number; publicId: string; name: string }; secret: string }>("/api/sites", "POST", { name, domains });
    setBusy(false);
    if (!r.ok) return setError(r.data.error ?? "Something went wrong.");
    setMade({ ...r.data.site, secret: r.data.secret });
  }

  if (made) {
    return (
      <section className="panel space-y-4 p-5">
        <h2 className="text-lg font-semibold">{made.name} is added</h2>
        <div>
          <p className="label">Secret key — shown this once</p>
          <p className="pre mono select-all">{made.secret}</p>
          <p className="muted mt-1 text-sm">Keep it on the site&apos;s server (an environment variable), never in a page. You can rotate it from the site&apos;s settings.</p>
        </div>
        <SnippetHelp publicId={made.publicId} secret={made.secret} />
        <a className="btn" href={`/s/${made.id}/overview`}>Open {made.name}</a>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="panel space-y-4 p-5">
      <h2 className="text-lg font-semibold">Add a site</h2>
      <div>
        <label className="label" htmlFor="name">Name</label>
        <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Example" required maxLength={80} />
      </div>
      <div>
        <label className="label" htmlFor="domains">Domains</label>
        <input id="domains" className="input" value={domains} onChange={(e) => setDomains(e.target.value)} placeholder="example.com, *.example.com" required />
        <p className="muted mt-1 text-sm">Only pages on these domains can report to OwnerHQ. Separate with commas; <code>*.example.com</code> covers subdomains.</p>
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>Add site</button>
    </form>
  );
}
