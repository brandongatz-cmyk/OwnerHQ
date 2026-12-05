/**
 * The doorman for every dashboard request.
 *
 * Route handlers call requireOwner(); server components call currentOwner().
 * State-changing requests must also come from this dashboard's own pages
 * (sameOrigin), on top of the SameSite=Strict cookie.
 */
import { cookies } from "next/headers";
import { clientIp, sameOrigin } from "../request.ts";
import { SESSION_COOKIE, sessionFor, type Session } from "./session.ts";

function cookieFrom(request: Request): string | null {
  const raw = request.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === SESSION_COOKIE) return v.join("=");
  }
  return null;
}

export type Guarded = { ok: true; session: Session; ip: string; userAgent: string } | { ok: false; response: Response };

export function requireOwner(request: Request, opts: { mutating?: boolean } = {}): Guarded {
  const session = sessionFor(cookieFrom(request));
  if (!session) return { ok: false, response: Response.json({ error: "Sign in first." }, { status: 401 }) };
  if (opts.mutating && !sameOrigin(request)) {
    return { ok: false, response: Response.json({ error: "That request didn't come from this dashboard." }, { status: 403 }) };
  }
  return { ok: true, session, ip: clientIp(request.headers), userAgent: request.headers.get("user-agent") ?? "" };
}

/** For server components: the signed-in owner, or null. */
export async function currentOwner(): Promise<Session | null> {
  const store = await cookies();
  return sessionFor(store.get(SESSION_COOKIE)?.value);
}

/** Read a JSON body without throwing; capped so nobody can post a gigabyte. */
export async function jsonBody(request: Request, maxBytes = 16_384): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > maxBytes) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
