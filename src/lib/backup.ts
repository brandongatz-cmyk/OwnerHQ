/**
 * Backups: a consistent copy of the whole database, taken with SQLite's
 * online backup so the dashboard and the collector keep running meanwhile.
 */
import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import path from "node:path";
import { dataDir } from "./config.ts";
import { db } from "./db.ts";

export function backupDir(): string {
  const d = path.join(dataDir(), "backups");
  mkdirSync(d, { recursive: true });
  return d;
}

/** Write a backup file and return its path. Keeps the newest `keep`. */
export async function takeBackup(keep = 14, nowMs = Date.now()): Promise<string> {
  const name = `ownerhq-${new Date(nowMs).toISOString().replace(/[:.]/g, "-")}.sqlite`;
  const file = path.join(backupDir(), name);
  await db().backup(file);
  const all = listBackups();
  for (const old of all.slice(keep)) unlinkSync(path.join(backupDir(), old.name));
  return file;
}

export function listBackups(): { name: string; bytes: number; at: number }[] {
  return readdirSync(backupDir())
    .filter((f) => /^ownerhq-[\dT-]+Z?\.sqlite$/.test(f) || /^ownerhq-.*\.sqlite$/.test(f))
    .map((f) => {
      const s = statSync(path.join(backupDir(), f));
      return { name: f, bytes: s.size, at: s.mtimeMs };
    })
    .sort((a, b) => b.at - a.at);
}

/** A backup's full path, only for a name this module made (no path tricks). */
export function backupPath(name: string): string | null {
  if (!/^ownerhq-[0-9A-Za-z-]+\.sqlite$/.test(name)) return null;
  const full = path.join(backupDir(), name);
  return listBackups().some((b) => b.name === name) ? full : null;
}
