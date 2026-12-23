import { Role, StandingState } from "@prisma/client";
import { forTenant, forUser, type Tx } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";
import { asDate, today, writeEvent } from "./common";

/// Lifts one membership's suspension if its end date has passed: the membership is reactivated, the standing cleared (and the staff record's), with a history row written by
/// "system". False when there is nothing to lift. The row is locked first. For a transaction already in the school's context: sign-in, and wherever else a person with an ended
/// suspension is let back in (Reactivate, an invitation), so that no ended suspension stays stored on an active membership.
export async function liftEndedSuspension(tx: Tx, tenantId: string, membershipId: string): Promise<boolean> {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT "id" FROM "TenantMembership" WHERE "id" = ${membershipId} AND "tenantId" = ${tenantId} FOR UPDATE`;
  if (rows.length === 0) return false;
  const fresh = await tx.tenantMembership.findUniqueOrThrow({ where: { id: membershipId } });
  // Re-checked under the lock: someone may have lifted, extended or terminated it a moment ago.
  if (fresh.standing !== StandingState.SUSPENDED || !fresh.standingUntil || fresh.standingUntil >= asDate(today())) return false;
  const userId = fresh.userId;
  const record = await tx.staffRecord.findFirst({ where: { tenantId, userId, standing: StandingState.SUSPENDED } });
  await tx.tenantMembership.update({
    where: { id: membershipId },
    data: { deactivatedAt: null, standing: StandingState.ACTIVE, standingUntil: null },
  });
  if (record)
    await tx.staffRecord.update({
      where: { tenantId_id: { tenantId, id: record.id } },
      data: { standing: StandingState.ACTIVE, standingUntil: null },
    });
  await writeEvent(
    tx,
    tenantId,
    {
      subject: "STAFF",
      memberUserId: userId,
      staffRecordId: record?.id ?? null,
      campusId: fresh.campusId,
      action: "LIFT",
      reason: "The suspension's end date has passed.",
      decidedByUserId: "system",
    },
    {
      targetType: "User",
      targetId: userId,
      before: { standing: "SUSPENDED", until: fresh.standingUntil.toISOString().slice(0, 10) },
      after: { standing: "ACTIVE", until: null },
    },
  );
  return true;
}

/// A suspension of a member of staff ends by itself, with no background job (design note 0028, section 4.5): suspending deactivates the membership (which is how every authority
/// check already works), so the lift happens at the one moment a person becomes signed in (`completeSignIn`). Every membership of the person still suspended whose end date has
/// passed is lifted (`liftEndedSuspension`). Returns how many were.
///
/// The school ids come from the person's OWN membership rows, read through the user context (the way `lib/auth/audit.ts` does it), and each lift runs in that school's context.
export async function liftEndedSuspensions(userId: string): Promise<number> {
  const due = await forUser(userId).transaction((tx) =>
    tx.tenantMembership.findMany({
      where: { userId, standing: StandingState.SUSPENDED, standingUntil: { lt: asDate(today()) } },
      select: { id: true, tenantId: true },
    }),
  );
  let lifted = 0;
  for (const { id, tenantId } of due) {
    if (await forTenant(trustedTenantId(tenantId)).transaction((tx) => liftEndedSuspension(tx, tenantId, id))) lifted++;
  }
  return lifted;
}

/// Is this person refused altogether? An expelled pupil is (task 0028, decided 2026-11-08): they cannot sign in, and the answer is the one generic sign-in sentence, the same as for a wrong
/// password, so nothing says that the account exists or why. It holds only when EVERY place the person can still go is a school that expelled them: a person who is also a guardian,
/// a member of staff or an administrator anywhere (or a pupil in good standing in another school) can sign in, and each school's own pages and API still close what is closed to
/// them there (an expelled pupil's record is not reachable in the portal). A person with no active membership at all is not decided here: that is how sign-in already behaved.
///
/// The school ids come from the person's OWN membership rows through the user context; each pupil record is read in that school's context.
export async function isExpelledEverywhere(userId: string): Promise<boolean> {
  const memberships = await forUser(userId).transaction((tx) =>
    tx.tenantMembership.findMany({ where: { userId, deactivatedAt: null }, select: { tenantId: true, role: true } }),
  );
  if (memberships.length === 0) return false;
  for (const { tenantId, role } of memberships) {
    if (role !== Role.STUDENT) return false;
    const record = await forTenant(trustedTenantId(tenantId)).transaction((tx) =>
      tx.studentRecord.findFirst({ where: { tenantId, userId }, select: { standing: true } }),
    );
    if (record?.standing !== StandingState.EXPELLED) return false;
  }
  return true;
}
