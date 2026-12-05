/**
 * Sites: each property OwnerHQ watches.
 *
 * A site has two identifiers. The public id goes in the tracking snippet and
 * can be seen by anyone who views source; it only lets a browser on one of the
 * site's own domains add page views. The secret key is for the site's server,
 * which sends events a browser can't vouch for (sign-ups, purchases). It is
 * shown once, stored only as a hash, and can be rotated.
 */
import { randomToken, sha256 } from "./crypto.ts";
import { db } from "./db.ts";

export interface Site {
  id: number;
  publicId: string;
  name: string;
  domains: string[];
  secretHint: string;
  createdAt: number;
}

type Row = { id: number; public_id: string; name: string; domains: string; secret_hint: string; created_at: number };
const toSite = (r: Row): Site => ({ id: r.id, publicId: r.public_id, name: r.name, domains: JSON.parse(r.domains) as string[], secretHint: r.secret_hint, createdAt: r.created_at });

const COLS = "id, public_id, name, domains, secret_hint, created_at";

/** "https://www.Example.com/path" → "example.com"; "*.example.com" stays a wildcard. */
export function normalizeDomain(raw: string): string | null {
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  const wildcard = s.startsWith("*.");
  if (wildcard) s = s.slice(2);
  s = s.replace(/^[a-z]+:\/\//, "").split(/[/?#]/)[0].replace(/:\d+$/, "").replace(/^www\./, "").replace(/\.$/, "");
  if (s === "localhost") return s;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) || s.length > 253) return null;
  return wildcard ? `*.${s}` : s;
}

/** Whether a browser on `host` may report for this site: the domain itself, its www, or any subdomain of a wildcard. */
export function hostAllowed(site: Pick<Site, "domains">, host: string): boolean {
  const h = host.toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");
  return site.domains.some((d) => (d.startsWith("*.") ? h === d.slice(2) || h.endsWith(`.${d.slice(2)}`) : h === d));
}

function newSecret(): string {
  return `ohq_sk_${randomToken(24)}`;
}

export type CreateResult = { ok: true; site: Site; secret: string } | { ok: false; error: string };

export function createSite(input: { name: string; domains: string[] }, nowMs = Date.now()): CreateResult {
  const name = input.name.trim().slice(0, 80);
  if (!name) return { ok: false, error: "Give the site a name." };
  const domains = [...new Set(input.domains.map(normalizeDomain).filter((d): d is string => Boolean(d)))];
  if (!domains.length) return { ok: false, error: "Add at least one domain, like example.com." };
  if (domains.length > 20) return { ok: false, error: "Up to 20 domains per site." };
  const secret = newSecret();
  const publicId = randomToken(9);
  const r = db()
    .prepare("INSERT INTO sites (public_id, name, domains, secret_hash, secret_hint, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(publicId, name, JSON.stringify(domains), sha256(secret), secret.slice(-4), nowMs);
  return { ok: true, site: siteById(Number(r.lastInsertRowid))!, secret };
}

export function listSites(): Site[] {
  return (db().prepare(`SELECT ${COLS} FROM sites ORDER BY name COLLATE NOCASE`).all() as Row[]).map(toSite);
}

export function siteById(id: number): Site | null {
  const r = db().prepare(`SELECT ${COLS} FROM sites WHERE id = ?`).get(id) as Row | undefined;
  return r ? toSite(r) : null;
}

export function siteByPublicId(publicId: string): Site | null {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(publicId)) return null;
  const r = db().prepare(`SELECT ${COLS} FROM sites WHERE public_id = ?`).get(publicId) as Row | undefined;
  return r ? toSite(r) : null;
}

/** The site a server key belongs to. Looked up by hash, so the key itself is never stored. */
export function siteBySecret(secret: string): Site | null {
  if (!secret.startsWith("ohq_sk_") || secret.length > 100) return null;
  const r = db().prepare(`SELECT ${COLS} FROM sites WHERE secret_hash = ?`).get(sha256(secret)) as Row | undefined;
  return r ? toSite(r) : null;
}

/** A new server key; the old one stops working at once. */
export function rotateSecret(id: number): string | null {
  const secret = newSecret();
  const changed = db().prepare("UPDATE sites SET secret_hash = ?, secret_hint = ? WHERE id = ?").run(sha256(secret), secret.slice(-4), id).changes;
  return changed ? secret : null;
}

export function updateDomains(id: number, raw: string[]): { ok: true } | { ok: false; error: string } {
  const domains = [...new Set(raw.map(normalizeDomain).filter((d): d is string => Boolean(d)))];
  if (!domains.length) return { ok: false, error: "Keep at least one domain." };
  db().prepare("UPDATE sites SET domains = ? WHERE id = ?").run(JSON.stringify(domains.slice(0, 20)), id);
  return { ok: true };
}

/** Deletes the site and every event recorded for it. */
export function deleteSite(id: number): boolean {
  return db().prepare("DELETE FROM sites WHERE id = ?").run(id).changes > 0;
}
