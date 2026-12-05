import { db } from "@/lib/db";

/** For the container's health check: the server answers and the database opens. */
export function GET() {
  db().prepare("SELECT 1").get();
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
