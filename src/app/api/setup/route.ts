import { audit } from "@/lib/audit";
import { jsonBody } from "@/lib/auth/guard";
import { createFirstOwner } from "@/lib/auth/owners";
import { createSession, sessionCookie } from "@/lib/auth/session";
import { clientIp, sameOrigin } from "@/lib/request";

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Step two of setup: create the owner and sign them straight in. */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Open setup from this server's own page." }, { status: 403 });
  const body = await jsonBody(request);
  if (!body) return Response.json({ error: "Send the setup form." }, { status: 400 });
  const ip = clientIp(request.headers);
  const userAgent = request.headers.get("user-agent") ?? "";
  const r = await createFirstOwner({ token: str(body.token), email: str(body.email), password: str(body.password), totpSecret: str(body.secret), code: str(body.code) });
  if (!r.ok) {
    audit({ action: "setup", ok: false, detail: r.error, ip, userAgent });
    return Response.json({ error: r.error }, { status: 400 });
  }
  audit({ action: "setup", ok: true, ownerId: r.ownerId, ip, userAgent });
  const s = createSession(r.ownerId, { ip, userAgent });
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(s.token, s.expiresAt), "Cache-Control": "no-store" } });
}
