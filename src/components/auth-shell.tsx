export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-md px-4 py-10" style={{ paddingTop: "max(2.5rem, env(safe-area-inset-top))" }}>
      <p className="mb-6 text-lg font-bold tracking-tight">OwnerHQ</p>
      <div className="panel p-5">
        <h1 className="mb-4 text-xl font-semibold">{title}</h1>
        {children}
      </div>
    </main>
  );
}
