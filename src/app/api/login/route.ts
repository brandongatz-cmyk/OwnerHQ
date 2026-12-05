import { audit } from "@/lib/audit";
import { jsonBody } from "@/lib/auth/guard";
import { signIn } from "@/lib/auth/owners";
import { createSession, sessionCookie } from "@/lib/auth/session";
import { clientIp, sameOrigin } from "@/lib/request";

const str = (v: unknown) => (typeof v === "string" ? v : "");

export async function POST(request: Request) {
  // Checked on sign-in too, so another site can't sign the browser into an attacker's account.
  if (!sameOrigin(request)) return Response.json({ error: "Sign in from this server's own page." }, { status: 403 });
  const body = await jsonBody(request);
  if (!body) return Response.json({ error: "Send the sign-in form." }, { status: 400 });
  const ip = clientIp(request.headers);
  const userAgent = request.headers.get("user-agent") ?? "";
  const email = str(body.email);
  const r = await signIn({ email, password: str(body.password), code: str(body.code), ip });
  if (!r.ok) {
    audit({ action: "sign_in", ok: false, detail: `${r.throttled ? "throttled" : "refused"}: ${email.slice(0, 120)}`, ip, userAgent });
    return Response.json({ error: r.error }, { status: r.throttled ? 429 : 401 });
  }
  audit({ action: "sign_in", ok: true, ownerId: r.ownerId, ip, userAgent });
  const s = createSession(r.ownerId, { ip, userAgent });
  return Response.json({ ok: true }, { headers: { "Set-Cookie": sessionCookie(s.token, s.expiresAt), "Cache-Control": "no-store" } });
}
