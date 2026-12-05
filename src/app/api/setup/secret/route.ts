import QRCode from "qrcode";
import { jsonBody } from "@/lib/auth/guard";
import { setupTokenMatches, needsSetup } from "@/lib/auth/owners";
import { hit } from "@/lib/auth/throttle";
import { newTotpSecret, totpUri } from "@/lib/auth/totp";
import { clientIp, sameOrigin } from "@/lib/request";

/**
 * Step one of setup: check the token, then hand back a fresh 2FA secret and
 * its QR code. Nothing is stored yet; the secret comes back with step two,
 * together with a code that proves it was scanned.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: "Open setup from this server's own page." }, { status: 403 });
  if (!hit(`setup-secret:${clientIp(request.headers)}`, 20, 60 * 60 * 1000)) return Response.json({ error: "Too many attempts. Wait an hour." }, { status: 429 });
  if (!needsSetup()) return Response.json({ error: "OwnerHQ is already set up. Sign in instead." }, { status: 409 });
  const body = await jsonBody(request);
  const email = typeof body?.email === "string" ? body.email.trim().slice(0, 200) : "";
  if (!setupTokenMatches(typeof body?.token === "string" ? body.token : "")) {
    return Response.json({ error: "That setup token isn't right. It's printed in the server log the first time OwnerHQ starts." }, { status: 403 });
  }
  const secret = newTotpSecret();
  const uri = totpUri(secret, email || "owner");
  const qr = await QRCode.toDataURL(uri, { margin: 1, width: 240 });
  return Response.json({ secret, uri, qr }, { headers: { "Cache-Control": "no-store" } });
}
