import { when } from "@/components/format";
import { backupDir, listBackups } from "@/lib/backup";
import { BackupForm } from "./backup-form";

export default function BackupsPage() {
  const backups = listBackups();
  return (
    <main className="space-y-5">
      <h1 className="text-2xl font-semibold">Backups</h1>
      <p className="text-sm">A backup is a single SQLite file holding every site&apos;s history and the sign-in records. OwnerHQ keeps the latest 14 in <code>{backupDir()}</code>. Downloading one asks for a fresh authenticator code.</p>
      <BackupForm names={backups.map((b) => ({ name: b.name, label: `${when(b.at)} · ${(b.bytes / 1_048_576).toFixed(1)} MB` }))} />
    </main>
  );
}
