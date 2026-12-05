import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth-shell";
import { needsSetup } from "@/lib/auth/owners";
import { SetupForm } from "./setup-form";

export const dynamic = "force-dynamic";

export default function SetupPage() {
  if (!needsSetup()) redirect("/login");
  return (
    <AuthShell title="Set up OwnerHQ">
      <SetupForm />
    </AuthShell>
  );
}
