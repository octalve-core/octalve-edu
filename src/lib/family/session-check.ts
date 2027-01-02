import { StandingState } from "@prisma/client";
import { forTenant } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";

// What a session opened with an access code must still be true of, asked at every request (task 0108, ADR 0020): the one place a code stops working. A new code, a new term, a real account, an
// unlinked or archived record, an expelled pupil or a school that turned codes off all end it here, with nothing to remember to delete.

export type FamilySession = { tenantId: string; accessCodeId: string; kind: "guardian" | "student" };

export async function liveFamilySession(tenantId: string, accessCodeId: string, userId: string): Promise<FamilySession | null> {
  // The school's id is the one this server wrote on the session after checking the code.
  const verified = trustedTenantId(tenantId);
  return forTenant(verified).transaction(async (tx) => {
    const code = await tx.accessCode.findFirst({
      where: { tenantId: verified, id: accessCodeId, userId, revokedAt: null },
      select: {
        user: { select: { accessCodeOnly: true } },
        period: { select: { isCurrent: true, archivedAt: true } },
        student: { select: { userId: true, archivedAt: true, standing: true } },
        guardian: { select: { userId: true, archivedAt: true } },
      },
    });
    if (!code || !code.user.accessCodeOnly || !code.period.isCurrent || code.period.archivedAt) return null;
    const owner = code.student ?? code.guardian;
    if (!owner || owner.userId !== userId || owner.archivedAt) return null;
    if (code.student?.standing === StandingState.EXPELLED) return null;
    const settings = await tx.schoolSettings.findUniqueOrThrow({ where: { tenantId: verified } });
    const on = code.student ? settings.accessCodesForStudents : settings.accessCodesForGuardians;
    return on ? { tenantId, accessCodeId, kind: code.student ? "student" : "guardian" } : null;
  });
}
