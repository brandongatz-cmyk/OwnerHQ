/**
 * Small, boring cryptography: random tokens, hashes, constant-time compares
 * and authenticated encryption for the few secrets kept at rest.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { appSecret } from "./config.ts";

/** URL-safe random token. 32 bytes is 256 bits, beyond guessing. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

export function hmac(key: string, s: string): string {
  return createHmac("sha256", key).update(s).digest("hex");
}

/** Equal strings, compared without leaking where they differ. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

let cachedKey: { secret: string; key: Buffer } | null = null;
function key(): Buffer {
  const secret = appSecret();
  if (cachedKey?.secret === secret) return cachedKey.key;
  const k = scryptSync(secret, "ownerhq-seal-v1", 32);
  cachedKey = { secret, key: k };
  return k;
}

/** AES-256-GCM, returned as "v1.<iv>.<tag>.<ciphertext>" in base64url. */
export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

/** Reverse of seal(). Throws if the value was tampered with or the secret changed. */
export function unseal(sealed: string): string {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || !body) throw new Error("not a sealed value");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}
