import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/client-buttons";
import { currentOwner } from "@/lib/auth/guard";
import { needsSetup } from "@/lib/auth/owners";
import { trustProxy } from "@/lib/config";

export const dynamic = "force-dynamic";

export default async function HqLayout({ children }: { children: React.ReactNode }) {
  if (needsSetup()) redirect("/setup");
  const owner = await currentOwner();
  if (!owner) redirect("/login");
  const proxy = trustProxy();
  return (
    <div className="mx-auto max-w-5xl px-4 pb-16" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}>
      <header className="mb-6 flex flex-wrap items-center gap-2">
        <Link href="/sites" className="mr-auto flex min-h-11 items-center text-lg font-bold tracking-tight">OwnerHQ</Link>
        <nav className="flex flex-wrap gap-1 text-sm">
          <Link className="btn btn-quiet" href="/sites">Sites</Link>
          <Link className="btn btn-quiet" href="/security">Security</Link>
          <Link className="btn btn-quiet" href="/backups">Backups</Link>
          <SignOutButton />
        </nav>
      </header>
      {proxy === "off" && (
        <p className="panel mb-6 p-3 text-sm" role="note">
          <strong>Visitor counts are approximate.</strong> OwnerHQ isn&apos;t trusting a reverse proxy, so it can&apos;t see visitors&apos; addresses: visitors on the same browser look alike, and sign-in limits apply to everyone at once. Put OwnerHQ behind Caddy, Traefik or Cloudflare and set <code>OWNERHQ_TRUST_PROXY</code> (see the README).
        </p>
      )}
      {children}
      <p className="muted mt-12 text-xs">Signed in as {owner.email}.</p>
    </div>
  );
}
