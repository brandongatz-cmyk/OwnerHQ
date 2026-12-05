/**
 * The database: one SQLite file, opened once per process.
 *
 * Migrations are an ordered list applied by PRAGMA user_version, each in its
 * own transaction. Add to the end; never edit one that has shipped.
 */
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { dataDir } from "./config.ts";

const MIGRATIONS: string[] = [
  // 1 — owners, sessions, the access log and the throttle
  `CREATE TABLE owners (
     id INTEGER PRIMARY KEY,
     email TEXT NOT NULL UNIQUE COLLATE NOCASE,
     password_hash TEXT NOT NULL,
     totp_secret_enc TEXT NOT NULL,
     totp_last_step INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE sessions (
     token_hash TEXT PRIMARY KEY,
     owner_id INTEGER NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
     created_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL,
     last_seen_at INTEGER NOT NULL,
     ip TEXT NOT NULL DEFAULT '',
     user_agent TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX sessions_owner ON sessions(owner_id);
   CREATE TABLE access_log (
     id INTEGER PRIMARY KEY,
     at INTEGER NOT NULL,
     owner_id INTEGER,
     action TEXT NOT NULL,
     ok INTEGER NOT NULL,
     detail TEXT NOT NULL DEFAULT '',
     ip TEXT NOT NULL DEFAULT '',
     user_agent TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX access_log_at ON access_log(at);
   CREATE TABLE throttle (
     key TEXT PRIMARY KEY,
     window_start INTEGER NOT NULL,
     count INTEGER NOT NULL
   );
   CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,

  // 2 — sites and their events
  `CREATE TABLE sites (
     id INTEGER PRIMARY KEY,
     public_id TEXT NOT NULL UNIQUE,
     name TEXT NOT NULL,
     domains TEXT NOT NULL,
     secret_hash TEXT NOT NULL,
     secret_hint TEXT NOT NULL,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE events (
     id INTEGER PRIMARY KEY,
     site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
     at INTEGER NOT NULL,
     source TEXT NOT NULL,
     kind TEXT NOT NULL,
     name TEXT NOT NULL DEFAULT '',
     path TEXT NOT NULL DEFAULT '',
     target TEXT NOT NULL DEFAULT '',
     referrer_host TEXT NOT NULL DEFAULT '',
     utm_source TEXT NOT NULL DEFAULT '',
     utm_medium TEXT NOT NULL DEFAULT '',
     utm_campaign TEXT NOT NULL DEFAULT '',
     visitor TEXT NOT NULL DEFAULT '',
     device TEXT NOT NULL DEFAULT '',
     browser TEXT NOT NULL DEFAULT '',
     os TEXT NOT NULL DEFAULT '',
     country TEXT NOT NULL DEFAULT '',
     value_cents INTEGER,
     props TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX events_site_at ON events(site_id, at);
   CREATE INDEX events_site_kind_at ON events(site_id, kind, at);
   CREATE TABLE salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL);`,
];

type G = typeof globalThis & { __ownerhqDb?: Database.Database; __ownerhqDbPath?: string };

/** The open database. OWNERHQ_DB overrides the path (tests use ":memory:" or a temp file). */
export function db(): Database.Database {
  const g = globalThis as G;
  const file = process.env.OWNERHQ_DB?.trim() || path.join(dataDir(), "ownerhq.sqlite");
  if (g.__ownerhqDb && g.__ownerhqDbPath === file) return g.__ownerhqDb;
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const conn = new Database(file);
  conn.pragma("journal_mode = WAL");
  conn.pragma("foreign_keys = ON");
  conn.pragma("busy_timeout = 5000");
  migrate(conn);
  g.__ownerhqDb = conn;
  g.__ownerhqDbPath = file;
  return conn;
}

function migrate(conn: Database.Database) {
  const at = conn.pragma("user_version", { simple: true }) as number;
  for (let i = at; i < MIGRATIONS.length; i++) {
    conn.transaction(() => {
      conn.exec(MIGRATIONS[i]);
      conn.pragma(`user_version = ${i + 1}`);
    })();
  }
}

export const now = () => Date.now();
