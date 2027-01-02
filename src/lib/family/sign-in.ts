import { StandingState } from "@prisma/client";
import { prisma } from "@/lib/db";
import { forTenant } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";
import { accessCodeSecret, codeMatches, typedCode } from "./code";

// Who an admission number and an access code stand for, at the school the address names (task 0108, ADR 0020). Every failure is one answer after the same work, so it says nothing about which
// part was wrong or what exists. The one exception is the right code of an ended term, said only once the code itself has been proved.

export type FamilySignIn =
  | { ok: true; userId: string; name: string; tenantId: string; accessCodeId: string; schoolCode: string }
  | { ok: false; reason: "INVALID" | "ENDED_TERM" };

/// At least this many comparisons every time, so the time taken does not say how many guardians a pupil has, or whether there is a pupil.
const COMPARISONS = 3;

export async function familySignIn(input: { school: string; admissionNo: string; code: string }): Promise<FamilySignIn> {
  const secret = accessCodeSecret();
  const code = typedCode(input.code);
  const school = secret
    ? await prisma.tenant.findFirst({ where: { code: input.school, suspendedAt: null }, select: { id: true, code: true } })
    : null;

  const candidates = school
    ? await forTenant(trustedTenantId(school.id)).transaction(async (tx) => {
        const tenantId = school.id;
        const pupil = await tx.studentRecord.findFirst({
          where: {
            tenantId,
            admissionNo: { equals: input.admissionNo, mode: "insensitive" },
            archivedAt: null,
            standing: { not: StandingState.EXPELLED },
          },
          select: { id: true, guardians: { where: { status: "APPROVED", guardian: { archivedAt: null } }, select: { guardianId: true } } },
        });
        if (!pupil) return [];
        const settings = await tx.schoolSettings.findUniqueOrThrow({ where: { tenantId } });
        const whose = [
          ...(settings.accessCodesForStudents ? [{ studentId: pupil.id }] : []),
          ...(settings.accessCodesForGuardians ? [{ guardianId: { in: pupil.guardians.map((g) => g.guardianId) } }] : []),
        ];
        if (whose.length === 0) return [];
        return tx.accessCode.findMany({
          where: { tenantId, revokedAt: null, OR: whose },
          select: {
            id: true,
            userId: true,
            studentId: true,
            guardianId: true,
            codeHash: true,
            period: { select: { isCurrent: true, archivedAt: true } },
            student: { select: { userId: true } },
            guardian: { select: { userId: true } },
            user: { select: { name: true, accessCodeOnly: true } },
          },
        });
      })
    : [];

  const answers = await Promise.all(
    Array.from({ length: Math.max(COMPARISONS, candidates.length) }, (_, i) => {
      const row = candidates[i];
      const ownerId = row?.studentId ?? row?.guardianId ?? "none";
      return codeMatches(code, row?.codeHash ?? null, school?.id ?? "none", ownerId, secret ?? "none");
    }),
  );
  const found = candidates[answers.findIndex(Boolean)];
  if (!school || !found) return { ok: false, reason: "INVALID" };
  const owner = found.student ?? found.guardian;
  if (!owner || owner.userId !== found.userId || !found.user.accessCodeOnly) return { ok: false, reason: "INVALID" };
  if (!found.period.isCurrent || found.period.archivedAt) return { ok: false, reason: "ENDED_TERM" };
  return {
    ok: true,
    userId: found.userId,
    name: found.user.name ?? "",
    tenantId: school.id,
    accessCodeId: found.id,
    schoolCode: school.code,
  };
}
