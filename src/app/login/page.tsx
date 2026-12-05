import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { currentOwner } from "@/lib/auth/guard";
import { needsSetup } from "@/lib/auth/owners";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  if (needsSetup()) redirect("/setup");
  if (await currentOwner()) redirect("/sites");
  return (
    <AuthShell title="Sign in">
      <LoginForm />
    </AuthShell>
  );
}
