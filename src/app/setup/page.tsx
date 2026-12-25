import type { Metadata } from "next";
import { redirect, notFound } from "next/navigation";
import { isSetupComplete, setupKind } from "@/lib/setup/status";
import { expectedSetupToken } from "@/lib/setup/token";
import { SetupWizardForm } from "./SetupWizardForm";

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  return { title: setupKind() === "platform" ? "Set up this installation" : "Set up your school" };
}

export default async function SetupPage() {
  // A Solo install, or an installation for several schools whose operator has set a SETUP_TOKEN (task 0096). Any other server has no set-up page.
  const kind = setupKind();
  if (kind === null) {
    notFound();
  }

  // Already done: this wizard is permanently disabled. Unknown (DB blip)
  // falls through and shows the form — never lock a deployer out of their own
  // bootstrap step because of a transient connection error.
  if ((await isSetupComplete()) === true) {
    redirect("/login");
  }

  // Design §0.5.1: warn if a *production* build is configured for plain HTTP.
  // The session cookie's `Secure` flag follows the APP_URL scheme, so sign-in
  // still works on a trusted LAN — but nothing protects the session in transit.
  const insecureBaseUrl = process.env.NODE_ENV === "production" && !(process.env.APP_URL ?? "").startsWith("https://");

  return <SetupWizardForm kind={kind} requiresToken={expectedSetupToken() !== null} insecureBaseUrl={insecureBaseUrl} />;
}
