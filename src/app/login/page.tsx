import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { safeReturnTo } from "@/lib/auth/return-to";
import { getSession } from "@/lib/auth/session";
import { isSetupComplete, isSoloMode } from "@/lib/setup/status";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Sign in" };
// Depends on the request's cookies and the database — never statically cached.
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  // The page the person was sent here from, if it is one to come back to (null otherwise).
  const { next } = await searchParams;
  const returnTo = safeReturnTo(Array.isArray(next) ? next[0] : next);
  // Already signed in: nothing to do here.
  if (await getSession()) redirect(returnTo ?? "/dashboard");

  // A fresh Solo install has no accounts yet — sending the deployer to a
  // sign-in form that can never succeed is a dead end; send them to setup.
  if (isSoloMode() && (await isSetupComplete()) === false) redirect("/setup");

  return (
    <AuthShell>
      <LoginForm returnTo={returnTo} />
    </AuthShell>
  );
}
