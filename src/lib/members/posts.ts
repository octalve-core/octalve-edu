import { Permission, type Role } from "@prisma/client";
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import { auditPeople } from "@/lib/people/results";
import { fitsCampus } from "@/lib/results/approver-view";
import type { Tx } from "@/lib/tenant/for-tenant";
import { PLACES, mayTeachAt, placesOf } from "./places";
import { ADMIN_LEVEL_ROLES, STAFF_ROLES, normalisePermissions } from "./rules";

// A role at a further campus (ADR 0019): giving, changing and ending it. The word "post" stays in the code; a screen says "role at South".
//
// Every refusal is decided before the first write (`tenant.run` commits when its function RETURNS, ADR 0002), and every change is audited in the same transaction. Whoever changes a person's
// places locks that person's membership first, so two changes of one person follow each other.

type TenantCtx = TenantAuthContext["tenant"];

export const POST_ROLES = ["CAMPUS_ADMIN", "TEACHING_STAFF", "NON_TEACHING_STAFF"] as const satisfies readonly Role[];
export type PostRole = (typeof POST_ROLES)[number];
/// `role: null` ends the role there. `permissions` left out: none for a new role, unchanged between the two staff roles, cleared for a campus administrator.
export type PostChange = { campusId: string; role: PostRole | null; permissions?: readonly Permission[] };
export type PublicPost = { campusId: string; campusName: string; role: Role; permissions: Permission[] };

export type PostFailure =
  | "NOT_FOUND"
  | "NO_SUCH_POST"
  | "SELF"
  | "DEACTIVATED"
  /// A school administrator has every campus already; a pupil or a parent works at none.
  | "HAS_EVERY_CAMPUS"
  | "NOT_STAFF"
  | "ADMIN_ONLY"
  /// Somebody becomes a campus administrator by this change, and the person asking has not confirmed it with their password or code.
  | "PROOF_NEEDED"
  | "INVALID_CAMPUS"
  | "MAIN_CAMPUS"
  | "PERMISSIONS_NOT_APPLICABLE";
/// `index`: which of the changes asked for is refused.
/// `approvesNothingAt`: the campuses where a role holds the permission to approve results while nothing the person approves (ADR 0018) is there: an administrator still has to choose what.
/// `lessonsLeft`: the campuses the person no longer works at where lessons on the timetable still name them.
export type PostsResult =
  | { ok: true; posts: PublicPost[]; changed: number; approvesNothingAt: string[]; lessonsLeft: LessonsLeft[] }
  | { ok: false; reason: PostFailure; index?: number };
export type LessonsLeft = { campusId: string; lessons: number };

const POST_SELECT = { id: true, campusId: true, role: true, permissions: true, campus: { select: { name: true } } } as const;

/// Holds the person's membership for the rest of the transaction: a change of their places, their main role or their standing waits for it.
export const lockMember = (tx: Tx, tenantId: string, userId: string) =>
  tx.$queryRaw`SELECT "id" FROM "TenantMembership" WHERE "tenantId" = ${tenantId} AND "userId" = ${userId} FOR UPDATE`;

export const postsOf = (tx: Tx, tenantId: string, userId: string) =>
  tx.staffPost.findMany({ where: { tenantId, userId }, select: POST_SELECT, orderBy: [{ campus: { name: "asc" } }, { id: "asc" }] });

type Held = { campusId: string; role: Role; permissions: readonly Permission[] };
const valueOf = (post: Held) => ({ campusId: post.campusId, role: post.role, permissions: normalisePermissions(post.permissions) });
const same = (a: Held, b: Held) => JSON.stringify(valueOf(a)) === JSON.stringify(valueOf(b));

export const publicPost = (post: Held & { campus: { name: string } }): PublicPost => ({ ...valueOf(post), campusName: post.campus.name });

type Who = { tenantId: string; actorUserId: string; userId: string };

const audit = (tx: Tx, who: Who, action: string, before: Held | null, after: Held | null, endedWith?: string) =>
  tx.auditLog.create({
    data: {
      tenantId: who.tenantId,
      actorUserId: who.actorUserId,
      action,
      targetType: "User",
      targetId: who.userId,
      ...(before ? { beforeValue: valueOf(before) } : {}),
      ...(after ? { afterValue: valueOf(after) } : endedWith ? { afterValue: { endedWith } } : {}),
    },
  });

/// Whether the person holds the permission to approve results in any of their roles. Asked before a change, and handed to `followApproval` after it.
export async function approvesSomewhere(tx: Tx, tenantId: string, userId: string): Promise<boolean> {
  const where = { tenantId, userId, permissions: { has: Permission.CAN_APPROVE_RESULTS } };
  return (await tx.tenantMembership.count({ where })) + (await tx.staffPost.count({ where })) > 0;
}

async function campusesWithNothingToApprove(tx: Tx, tenantId: string, userId: string, posts: readonly Held[]): Promise<string[]> {
  const approving = posts.filter((post) => post.permissions.includes(Permission.CAN_APPROVE_RESULTS)).map((post) => post.campusId);
  if (approving.length === 0) return [];
  const scopes = await tx.resultApprovalScope.findMany({
    where: { tenantId, userId },
    select: { kind: true, section: { select: { campusId: true } }, classGroup: { select: { campusId: true } } },
  });
  // a scope for everything, or for a section or class of the whole school, is at every campus
  const places = scopes.map((scope) => (scope.kind === "GENERAL" ? null : ((scope.section ?? scope.classGroup)?.campusId ?? null)));
  return approving.filter((campusId) => !places.some((place) => place === null || place === campusId));
}

/// Where a person approves results (ADR 0018) follows the permission, in whichever of their roles they hold it: the first gives a GENERAL scope (the whole campus of the role that holds it) until an
/// administrator narrows it, and losing the last removes every scope. Audited, in the transaction of the change.
export async function followApproval(tx: Tx, who: Who, approvedBefore: boolean): Promise<void> {
  const { tenantId, actorUserId, userId } = who;
  const approvesNow = await approvesSomewhere(tx, tenantId, userId);
  if (approvesNow === approvedBefore) return;
  const log = (beforeValue: object, afterValue: object) =>
    tx.auditLog.create({
      data: {
        tenantId,
        actorUserId,
        action: "RESULT_APPROVAL_SCOPE_CHANGED",
        targetType: "User",
        targetId: userId,
        beforeValue,
        afterValue,
      },
    });
  if (approvesNow) {
    await tx.resultApprovalScope.createMany({
      data: [{ tenantId, userId, kind: "GENERAL", createdById: actorUserId }],
      skipDuplicates: true,
    });
    await log({ scopes: [] }, { scopes: [{ kind: "GENERAL" }], grantedWith: "CAN_APPROVE_RESULTS" });
    return;
  }
  const removed = await tx.resultApprovalScope.deleteMany({ where: { tenantId, userId } });
  if (removed.count > 0) await log({ scopeCount: removed.count }, { scopes: [], removedWith: "CAN_APPROVE_RESULTS" });
}

/// Ends every post of the person, because something else about them changed: `endedWith` says what. The caller has locked the membership, and follows the permission to approve afterwards.
export async function endAllPosts(tx: Tx, who: Who, endedWith: string): Promise<number> {
  const posts = await postsOf(tx, who.tenantId, who.userId);
  if (posts.length === 0) return 0;
  await tx.staffPost.deleteMany({ where: { tenantId: who.tenantId, userId: who.userId } });
  for (const post of posts) await audit(tx, who, "MEMBER_POST_ENDED", post, null, endedWith);
  return posts.length;
}

/// What a person was given to do at a campus they no longer work at goes with the role: the subjects they teach there, their question-bank reviews and the sections and classes they approve results for.
/// Given again if a role is given again, by whoever gives it. Lessons stay on the timetable, because a lesson needs a teacher: their number is answered, so that somebody gives them to another.
/// Nothing is taken that another of their roles, or the campus that keeps their record, still allows.
async function takeBack(tx: Tx, who: Who, campusId: string): Promise<number> {
  const { tenantId, userId, actorUserId } = who;
  const member = await tx.tenantMembership.findUnique({ where: { userId_tenantId: { userId, tenantId } }, select: PLACES });
  if (!member) return 0;
  const places = placesOf(member);
  const atCampus = { classGroup: { campusId } };

  const record = await tx.staffRecord.findFirst({ where: { tenantId, userId }, select: { id: true, campusId: true } });
  let lessons = 0;
  if (record && !mayTeachAt({ campusId: record.campusId, membership: member }, campusId)) {
    const taken = await tx.staffSubjectAssignment.findMany({
      where: { tenantId, staffRecordId: record.id, classArm: atCampus },
      select: { id: true, subjectId: true, classArmId: true },
    });
    await tx.staffSubjectAssignment.deleteMany({ where: { tenantId, id: { in: taken.map((row) => row.id) } } });
    for (const { id, subjectId, classArmId } of taken)
      await auditPeople(tx, tenantId, actorUserId, "StaffSubjectAssignment", "STAFF_UNASSIGNED", id, {
        staffRecordId: record.id,
        subjectId,
        classArmId,
      });
    lessons = await tx.timetableSlot.count({ where: { tenantId, staffRecordId: record.id, classArm: atCampus } });
  }

  // A role for the whole school still reaches the campus; a reviewer's row counts for whoever has one.
  if (!places.some((place) => place.campusId === null)) {
    const reviews = await tx.questionBankReviewer.deleteMany({ where: { tenantId, userId, campusId } });
    if (reviews.count > 0) await log(tx, who, "MEMBER_POST_REVIEWS_REMOVED", { campusId, reviews: reviews.count });
  }

  const approvesAt = places.filter((place) => place.permissions.includes(Permission.CAN_APPROVE_RESULTS)).map((place) => place.campusId);
  if (approvesAt.length > 0 && !fitsCampus(approvesAt, campusId)) {
    const scopes = await tx.resultApprovalScope.deleteMany({
      where: { tenantId, userId, OR: [{ section: { campusId } }, { classGroup: { campusId } }] },
    });
    if (scopes.count > 0) await log(tx, who, "RESULT_APPROVAL_SCOPE_CHANGED", { campusId, scopeCount: scopes.count });
  }
  return lessons;
}

const log = (tx: Tx, who: Who, action: string, beforeValue: object) =>
  tx.auditLog.create({
    data: { tenantId: who.tenantId, actorUserId: who.actorUserId, action, targetType: "User", targetId: who.userId, beforeValue },
  });

/**
 * Gives, changes and ends the roles a person has at further campuses: all of the changes or none. A school administrator's (the route says so). A campus that is not named stays as it is.
 * `proven`: whether the person asking has just confirmed who they are; making somebody a campus administrator needs it.
 */
export async function setPosts(
  tenant: TenantCtx,
  actorUserId: string,
  targetUserId: string,
  changes: readonly PostChange[],
  proven: boolean,
): Promise<PostsResult> {
  if (targetUserId === actorUserId) return { ok: false, reason: "SELF" };
  const { tenantId } = tenant;
  const who: Who = { tenantId, actorUserId, userId: targetUserId };
  return tenant.run(async (tx): Promise<PostsResult> => {
    if (tenant.role !== "ADMIN") return { ok: false, reason: "ADMIN_ONLY" };
    await lockMember(tx, tenantId, targetUserId);
    const member = await tx.tenantMembership.findUnique({
      where: { userId_tenantId: { userId: targetUserId, tenantId } },
      select: { role: true, campusId: true, deactivatedAt: true },
    });
    if (!member) return { ok: false, reason: "NOT_FOUND" };

    // A campus of ANOTHER school is, to this one, a campus that does not exist.
    const campuses = await tx.campus.findMany({
      where: { tenantId, id: { in: changes.map((change) => change.campusId) } },
      select: { id: true },
    });
    const known = new Set(campuses.map((campus) => campus.id));
    const unknown = changes.findIndex((change) => !known.has(change.campusId));
    if (unknown !== -1) return { ok: false, reason: "INVALID_CAMPUS", index: unknown };

    const held = new Map((await postsOf(tx, tenantId, targetUserId)).map((post) => [post.campusId, post]));
    const wanted: { index: number; before: Held | null; after: Held | null }[] = [];
    for (const [index, { campusId, role, permissions }] of changes.entries()) {
      const before = held.get(campusId) ?? null;
      if (role === null) {
        if (before) wanted.push({ index, before, after: null });
        continue;
      }
      const canHold = STAFF_ROLES.includes(role);
      if (!canHold && permissions && permissions.length > 0) return { ok: false, reason: "PERMISSIONS_NOT_APPLICABLE", index };
      const after: Held = { campusId, role, permissions: canHold ? normalisePermissions(permissions ?? before?.permissions ?? []) : [] };
      if (!before || !same(before, after)) wanted.push({ index, before, after });
    }
    const answer = async (changed: number, lessonsLeft: LessonsLeft[] = []): Promise<PostsResult> => {
      const now = await postsOf(tx, tenantId, targetUserId);
      const approvesNothingAt = await campusesWithNothingToApprove(tx, tenantId, targetUserId, now);
      return { ok: true, posts: now.map(publicPost), changed, approvesNothingAt, lessonsLeft };
    };
    if (wanted.length === 0) return answer(0); // nothing different: nothing written

    const given = wanted.filter((change) => change.after !== null);
    if (given.length > 0) {
      if (member.deactivatedAt) return { ok: false, reason: "DEACTIVATED" };
      if (member.role === "ADMIN") return { ok: false, reason: "HAS_EVERY_CAMPUS" };
      if (!(POST_ROLES as readonly Role[]).includes(member.role)) return { ok: false, reason: "NOT_STAFF" };
      const atMain = given.find((change) => change.after?.campusId === member.campusId);
      if (atMain) return { ok: false, reason: "MAIN_CAMPUS", index: atMain.index };
      const promoted = given.some(({ before, after }) => after?.role === "CAMPUS_ADMIN" && before?.role !== "CAMPUS_ADMIN");
      if (promoted && !proven) return { ok: false, reason: "PROOF_NEEDED" };
    }

    const approvedBefore = await approvesSomewhere(tx, tenantId, targetUserId);
    for (const { before, after } of wanted) {
      const campusId = (after ?? before)!.campusId;
      const at = { tenantId_userId_campusId: { tenantId, userId: targetUserId, campusId } };
      if (after === null) await tx.staffPost.delete({ where: at });
      else {
        const data = { role: after.role, permissions: [...after.permissions] };
        await tx.staffPost.upsert({ where: at, update: data, create: { tenantId, userId: targetUserId, campusId, ...data } });
      }
      const action = after === null ? "MEMBER_POST_ENDED" : before === null ? "MEMBER_POST_GIVEN" : "MEMBER_POST_CHANGED";
      await audit(tx, who, action, before, after);
    }
    const lessonsLeft: LessonsLeft[] = [];
    for (const { before, after } of wanted) {
      if (after !== null || before === null) continue;
      const lessons = await takeBack(tx, who, before.campusId);
      if (lessons > 0) lessonsLeft.push({ campusId: before.campusId, lessons });
    }
    await followApproval(tx, who, approvedBefore);
    return answer(wanted.length, lessonsLeft);
  });
}

/// Ends one role at a further campus. A school administrator ends any; a campus administrator one at their own campus, below their own level. Any other campus is "no such member" to them.
export async function endPost(
  tenant: TenantCtx,
  actorUserId: string,
  targetUserId: string,
  campusId: string,
): Promise<{ ok: true; lessons: number } | { ok: false; reason: PostFailure }> {
  if (targetUserId === actorUserId) return { ok: false, reason: "SELF" };
  const { tenantId } = tenant;
  const who: Who = { tenantId, actorUserId, userId: targetUserId };
  return tenant.run(async (tx): Promise<{ ok: true; lessons: number } | { ok: false; reason: PostFailure }> => {
    const isAdmin = tenant.role === "ADMIN";
    if (!isAdmin && (tenant.role !== "CAMPUS_ADMIN" || tenant.campusId !== campusId)) return { ok: false, reason: "NOT_FOUND" };
    await lockMember(tx, tenantId, targetUserId);
    const post = (await postsOf(tx, tenantId, targetUserId)).find((row) => row.campusId === campusId);
    if (!post) {
      const member = isAdmin ? await tx.tenantMembership.count({ where: { tenantId, userId: targetUserId } }) : 0;
      return { ok: false, reason: member > 0 ? "NO_SUCH_POST" : "NOT_FOUND" };
    }
    if (!isAdmin && ADMIN_LEVEL_ROLES.includes(post.role)) return { ok: false, reason: "ADMIN_ONLY" };
    const approvedBefore = await approvesSomewhere(tx, tenantId, targetUserId);
    await tx.staffPost.delete({ where: { id: post.id } });
    await audit(tx, who, "MEMBER_POST_ENDED", post, null);
    const lessons = await takeBack(tx, who, campusId);
    await followApproval(tx, who, approvedBefore);
    return { ok: true, lessons };
  });
}
