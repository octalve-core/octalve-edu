import type { Role } from "@prisma/client";
import { mfaConfigured } from "@/lib/auth/mfa/secret-box";
import { hasActiveMfa } from "@/lib/auth/mfa/service";
import { getSchoolSettings } from "@/lib/school-settings/read";
import { forTenant } from "@/lib/tenant/for-tenant";
import type { VerifiedTenantId } from "@/lib/tenant/verified-tenant";

// A school's own two-step requirements (task 0109). Administrators and campus administrators: everything in that school, when the school turns it on. Teaching staff: writing scores and
// attendance, on unless the school turns it off. Both are about the role the person ACTS in at this school (ADR 0019); their account, their sign-in and their other schools are untouched.
// Without a key for two-step verification nobody can set it up, so a requirement then has no effect instead of shutting people out.

export const TWO_STEP_REQUIRED = "TWO_STEP_REQUIRED";

export type TwoStepFor = "administrator" | "teaching";

export const TWO_STEP_MESSAGES: Record<TwoStepFor, string> = {
  administrator: "This school asks administrators to use two-step verification. Set it up under Account to continue.",
  teaching:
    "This school asks teachers to use two-step verification before entering scores or attendance. Set it up under Account to continue.",
};

/// Which requirement, if any, could apply. `records`: the request writes scores or attendance.
export function requirementFor(role: Role, records: boolean): TwoStepFor | null {
  if (role === "ADMIN" || role === "CAMPUS_ADMIN") return "administrator";
  if (role === "TEACHING_STAFF" && records) return "teaching";
  return null;
}

/// The requirement this person still has to meet in this school, or null. Somebody with two-step verification costs one read.
export async function twoStepOwed(input: {
  userId: string;
  tenantId: VerifiedTenantId;
  role: Role;
  records?: boolean;
}): Promise<TwoStepFor | null> {
  const asked = requirementFor(input.role, input.records ?? false);
  if (!asked || !mfaConfigured()) return null;
  if (await hasActiveMfa(input.userId)) return null;
  const settings = await forTenant(input.tenantId).transaction((tx) => getSchoolSettings(tx, input.tenantId));
  const on = asked === "administrator" ? settings.mfaRequiredForAdmins : settings.mfaRequiredForTeaching;
  return on ? asked : null;
}
