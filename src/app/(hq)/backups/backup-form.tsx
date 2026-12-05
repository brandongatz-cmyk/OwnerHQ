"use client";

import { useState } from "react";

export function BackupForm({ names }: { names: { name: string; label: string }[] }) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/backups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code.trim(), name }), credentials: "same-origin" });
    setBusy(false);
    setCode("");
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      return setError(data.error ?? "Something went wrong.");
    }
    const file = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "ownerhq-backup.sqlite";
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = file;
    a.click();
    URL.revokeObjectURL(url);
    window.location.reload();
  }

  return (
    <form onSubmit={submit} className="panel space-y-4 p-5">
      <fieldset className="space-y-2">
        <legend className="label">Which backup</legend>
        <label className="flex min-h-11 items-center gap-2"><input type="radio" name="b" checked={name === ""} onChange={() => setName("")} /> Take a new one now</label>
        {names.map((b) => (
          <label key={b.name} className="flex min-h-11 items-center gap-2"><input type="radio" name="b" checked={name === b.name} onChange={() => setName(b.name)} /> <span className="mono">{b.label}</span></label>
        ))}
      </fieldset>
      <div>
        <label className="label" htmlFor="code">Authenticator code</label>
        <input id="code" className="input mono" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" value={code} onChange={(e) => setCode(e.target.value)} required />
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>Download</button>
    </form>
  );
}
