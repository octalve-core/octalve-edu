import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import Link from "next/link";
import { PageHeader } from "@/components/shell/PageHeader";
import { CampusesPanel } from "@/components/settings/CampusesPanel";
import { DisciplineSettingsPanel } from "@/components/settings/DisciplineSettingsPanel";
import { ProgramAssessmentsSettingsPanel } from "@/components/settings/ProgramAssessmentsSettingsPanel";
import { ProgramProgressGuardianSettingsPanel } from "@/components/settings/ProgramProgressGuardianSettingsPanel";
import { ProgramProgressSettingsPanel } from "@/components/settings/ProgramProgressSettingsPanel";
import { ProgramProgressStudentSettingsPanel } from "@/components/settings/ProgramProgressStudentSettingsPanel";
import { ProgramFeesSettingsPanel } from "@/components/settings/ProgramFeesSettingsPanel";
import { ProgramAttendanceSettingsPanel } from "@/components/settings/ProgramAttendanceSettingsPanel";
import { ProgramsSettingsPanel } from "@/components/settings/ProgramsSettingsPanel";
import { ReportCardGatePanel } from "@/components/settings/ReportCardGatePanel";
import { SchoolSettingsPanel } from "@/components/settings/SchoolSettingsPanel";
import { hasActiveMfa } from "@/lib/auth/mfa/service";
import { mayOpenPage } from "@/lib/tenant/page-access";
import { requireTenantPage } from "@/lib/tenant/page-tenant";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

// School settings and configurability panel (PRD §14, plan §1.3, roadmap §1.7) — administrators only.
// Requires step-up re-authentication on every write and maintains an immutable audit ledger.
export default async function SettingsPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { session, tenant } = await requireTenantPage(code, "settings");
  if (!mayOpenPage(tenant, "settings")) forbidden();
  const hasMfa = tenant.support ? false : await hasActiveMfa(session.userId);

  return (
    <div>
      <PageHeader
        title="Settings"
        description={`Configure academic workflows, billing policies, and security controls for ${tenant.tenantName}.`}
      />
      {!tenant.support && (
        <p className="mb-6 text-sm text-fg-muted">
          Need help from the platform team?{" "}
          <Link href={`/schools/${tenant.address}/support`} className="font-semibold text-brand-fg underline">
            Support access
          </Link>{" "}
          lets you allow them to look at parts of the school, and shows what they looked at.
        </p>
      )}
      {/* A support view only reads: the whole form is switched off (a disabled fieldset disables every control inside it). The API refuses a write anyway. */}
      <fieldset disabled={Boolean(tenant.support)} className="min-w-0">
        <SchoolSettingsPanel schoolCode={tenant.address} />
        <CampusesPanel schoolCode={tenant.address} />
      </fieldset>
      {/* The discipline switch is not a grantable support area (a disciplinary policy): a support view does not see it. */}
      {!tenant.support && <DisciplineSettingsPanel schoolCode={tenant.address} hasMfa={hasMfa} />}
      {!tenant.support && <ReportCardGatePanel schoolCode={tenant.address} hasMfa={hasMfa} />}
      {!tenant.support && <ProgramsSettingsPanel schoolCode={tenant.address} hasMfa={hasMfa} />}
      {!tenant.support && <ProgramAttendanceSettingsPanel schoolCode={tenant.address} hasMfa={hasMfa} />}
      {!tenant.support && <ProgramAssessmentsSettingsPanel schoolCode={tenant.address} hasMfa={hasMfa} />}
      {!tenant.support && <ProgramFeesSettingsPanel schoolCode={tenant.address} hasMfa={hasMfa} />}
      {!tenant.support && <ProgramProgressSettingsPanel schoolCode={tenant.address} hasMfa={hasMfa} />}
      {!tenant.support && <ProgramProgressStudentSettingsPanel schoolCode={tenant.address} hasMfa={hasMfa} />}
      {!tenant.support && <ProgramProgressGuardianSettingsPanel schoolCode={tenant.address} hasMfa={hasMfa} />}
    </div>
  );
}
