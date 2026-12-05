import { readFile } from "node:fs/promises";
import path from "node:path";
import { audit } from "@/lib/audit";
import { jsonBody, requireOwner } from "@/lib/auth/guard";
import { confirmCode } from "@/lib/auth/owners";
import { backupPath, takeBackup } from "@/lib/backup";

/**
 * A backup is everything at once — every site's history and the owners'
 * sign-in records — so downloading one takes a fresh authenticator code even
 * from a signed-in owner. With `name`, an existing backup; without, a new one.
 */
export async function POST(request: Request) {
  const g = requireOwner(request, { mutating: true });
  if (!g.ok) return g.response;
  const body = await jsonBody(request);
  const code = typeof body?.code === "string" ? body.code : "";
  if (!confirmCode(g.session.ownerId, code)) {
    audit({ action: "backup", ok: false, ownerId: g.session.ownerId, detail: "code refused", ip: g.ip, userAgent: g.userAgent });
    return Response.json({ error: "That code isn't right, or it's been used. Wait for the next one." }, { status: 403 });
  }
  let file: string | null;
  if (typeof body?.name === "string" && body.name) file = backupPath(body.name);
  else file = await takeBackup();
  if (!file) return Response.json({ error: "No such backup." }, { status: 404 });
  audit({ action: "backup", ok: true, ownerId: g.session.ownerId, detail: path.basename(file), ip: g.ip, userAgent: g.userAgent });
  const bytes = await readFile(file);
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/vnd.sqlite3",
      "Content-Disposition": `attachment; filename="${path.basename(file)}"`,
      "Cache-Control": "no-store",
    },
  });
}
