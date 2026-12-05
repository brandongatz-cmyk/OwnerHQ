import { redirect } from "next/navigation";
import { currentOwner } from "@/lib/auth/guard";
import { needsSetup } from "@/lib/auth/owners";

export const dynamic = "force-dynamic";

export default async function Home() {
  if (needsSetup()) redirect("/setup");
  redirect((await currentOwner()) ? "/sites" : "/login");
}
