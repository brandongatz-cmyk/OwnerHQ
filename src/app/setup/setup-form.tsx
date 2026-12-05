"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { send } from "@/components/post";

/**
 * Two steps: the setup token from the server log and an email get a 2FA
 * secret to scan; then a password and the first code create the owner.
 */
export function SetupForm() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState<{ secret: string; qr: string } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function stepOne(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await send<{ secret: string; qr: string }>("/api/setup/secret", "POST", { token: token.trim(), email: email.trim() });
    setBusy(false);
    if (!r.ok) return setError(r.data.error ?? "Something went wrong.");
    setSecret({ secret: r.data.secret, qr: r.data.qr });
  }

  async function stepTwo(e: React.FormEvent) {
    e.preventDefault();
    if (!secret) return;
    setBusy(true);
    setError("");
    const r = await send("/api/setup", "POST", { token: token.trim(), email: email.trim(), password, secret: secret.secret, code: code.trim() });
    setBusy(false);
    if (!r.ok) return setError(r.data.error ?? "Something went wrong.");
    router.replace("/sites");
    router.refresh();
  }

  if (!secret) {
    return (
      <form onSubmit={stepOne} className="space-y-4">
        <p className="muted text-sm">The setup token is printed in the server log the first time OwnerHQ starts (or set it yourself with OWNERHQ_SETUP_TOKEN). It works once.</p>
        <div>
          <label className="label" htmlFor="token">Setup token</label>
          <input id="token" className="input mono" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" required />
        </div>
        <div>
          <label className="label" htmlFor="email">Your email</label>
          <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </div>
        {error && <p className="err" role="alert">{error}</p>}
        <button className="btn w-full" disabled={busy}>Continue</button>
      </form>
    );
  }

  return (
    <form onSubmit={stepTwo} className="space-y-4">
      <p className="text-sm">Scan this with an authenticator app (1Password, Bitwarden, Google Authenticator, Aegis…). Two-factor sign-in is required.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={secret.qr} alt="QR code for your authenticator app" width={200} height={200} className="mx-auto rounded-lg bg-white p-2" />
      <details className="text-sm">
        <summary className="cursor-pointer py-2">Can&apos;t scan? Enter the key by hand</summary>
        <p className="pre mono mt-2 select-all">{secret.secret}</p>
      </details>
      <div>
        <label className="label" htmlFor="password">Choose a password (12 characters or more)</label>
        <input id="password" className="input" type="password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
      </div>
      <div>
        <label className="label" htmlFor="code">The 6-digit code your app shows</label>
        <input id="code" className="input mono" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" value={code} onChange={(e) => setCode(e.target.value)} required />
      </div>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="btn w-full" disabled={busy}>Create owner and sign in</button>
    </form>
  );
}
