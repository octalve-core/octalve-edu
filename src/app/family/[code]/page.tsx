import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { AuthShell } from "@/components/auth/AuthShell";
import { FamilySignInForm } from "@/components/family/FamilySignInForm";

export const metadata: Metadata = { title: "Family sign-in" };
export const dynamic = "force-dynamic";

// The families' door (task 0108, ADR 0020): the school is the one the address names. The page says nothing about whether there is such a school or whether it gives codes: the sign-in answers
// every failure alike.
export default async function FamilySignInPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (await getSession({ family: true })) redirect("/dashboard");
  return (
    <AuthShell>
      <FamilySignInForm school={code.slice(0, 60)} />
    </AuthShell>
  );
}
