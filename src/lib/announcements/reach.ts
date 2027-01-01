import { Permission, Role } from "@prisma/client";
import { assignedArmIds } from "@/lib/attendance/access";
import type { Tx } from "@/lib/tenant/for-tenant";
import type { NoticeMember } from "./audience";

// Whom a member may ADDRESS a notice to (the maintainer's decision of 2026-12-24, task 0097). Who may READ one is ./audience.ts.
//   ADMIN                      anyone in the school.
//   CAMPUS_ADMIN               their campus (the route has judged it first: `announcementAudience` in lib/auth/campus-scope.ts).
//   holds CAN_PUBLISH_CONTENT  the campus of the role they act in and its classes; staff bound to no campus belong to the whole school, and reach it.
//   TEACHING_STAFF without it  the classes they teach, one to a notice: the ones they may open the roll of (`armAccess` in lib/attendance/access.ts).
// A notice to a class is stored with the campus it goes to: the class's own or, for a class of the whole school, its author's. So the administrator of that campus sees and manages it, and
// it goes to the pupils its author's own class lists name.

export type NoticeAuthor = NoticeMember & { permissions?: readonly Permission[] };

export type NoticeReach =
  { to: "SCHOOL" } | { to: "CAMPUS"; campusId: string } | { to: "CLASSES"; classArmIds: ReadonlySet<string>; campusId: string | null };

/// `null`: this member writes no notices.
export async function noticeReach(tx: Tx, tenantId: string, author: NoticeAuthor): Promise<NoticeReach | null> {
  const campusId = author.campusId ?? null;
  if (author.role === Role.ADMIN) return { to: "SCHOOL" };
  if (author.role === Role.CAMPUS_ADMIN) return campusId ? { to: "CAMPUS", campusId } : null;
  if (author.role !== Role.TEACHING_STAFF && author.role !== Role.NON_TEACHING_STAFF) return null;
  if (author.permissions?.includes(Permission.CAN_PUBLISH_CONTENT)) return campusId ? { to: "CAMPUS", campusId } : { to: "SCHOOL" };
  if (author.role !== Role.TEACHING_STAFF) return null;
  const { userId, postCampusId } = author;
  return { to: "CLASSES", classArmIds: await assignedArmIds(tx, { tenantId, userId, postCampusId }), campusId };
}

export type Addressed =
  { ok: true; campusId: string | null } | { ok: false; failure: "INVALID_AUDIENCE" | "UNAUTHORIZED"; detail?: string };

export const CLASS_AT_ANOTHER_CAMPUS = "That class is at another campus than the one chosen.";
export const NO_SUCH_CLASS_ARM = "Specified class arm does not exist.";
const YOUR_CLASSES_ONLY = "Choose one of the classes you teach.";
const YOUR_CAMPUS_ONLY = "You can address a notice to your own campus only.";

const refuse = (detail: string): Addressed => ({ ok: false, failure: "INVALID_AUDIENCE", detail });

/// The campus a notice addressed so is stored with, or the refusal. A class out of the author's reach gets the answer of one that does not exist.
export async function addressNotice(
  tx: Tx,
  tenantId: string,
  reach: NoticeReach | null,
  /// `campusId`: undefined = not said, null = the whole school.
  wanted: { campusId?: string | null; classArmId: string | null },
): Promise<Addressed> {
  if (reach === null) return { ok: false, failure: "UNAUTHORIZED" };
  if (reach.to === "SCHOOL") return { ok: true, campusId: wanted.campusId ?? null };
  if (reach.to === "CLASSES" && !(wanted.classArmId && reach.classArmIds.has(wanted.classArmId))) return refuse(YOUR_CLASSES_ONLY);
  if (reach.to === "CAMPUS" && wanted.campusId !== undefined && wanted.campusId !== reach.campusId) return refuse(YOUR_CAMPUS_ONLY);

  const arm = wanted.classArmId
    ? await tx.classArm.findFirst({ where: { tenantId, id: wanted.classArmId }, select: { classGroup: { select: { campusId: true } } } })
    : null;
  if (wanted.classArmId && !arm) return refuse(NO_SUCH_CLASS_ARM);
  const classCampusId = arm?.classGroup.campusId ?? null;

  if (reach.to === "CAMPUS") {
    return classCampusId === null || classCampusId === reach.campusId ? { ok: true, campusId: reach.campusId } : refuse(NO_SUCH_CLASS_ARM);
  }
  if (classCampusId !== null && reach.campusId !== null && classCampusId !== reach.campusId) return refuse(YOUR_CLASSES_ONLY);
  const campusId = classCampusId ?? reach.campusId;
  if (campusId !== null && wanted.campusId && wanted.campusId !== campusId) return refuse(CLASS_AT_ANOTHER_CAMPUS);
  return { ok: true, campusId: campusId ?? wanted.campusId ?? null };
}

type Named = { id: string; name: string };

/// What the composer offers this member (`null`: no composer): the campuses and the live classes `addressNotice` lets them name. Classes go by "JSS 1 A".
export type NoticeChoices = { reach: NoticeReach["to"]; campuses: Named[]; classes: Named[] };

export async function noticeChoices(tx: Tx, tenantId: string, author: NoticeAuthor): Promise<NoticeChoices | null> {
  const reach = await noticeReach(tx, tenantId, author);
  if (reach === null) return null;
  const own = reach.to === "SCHOOL" ? null : reach.campusId;
  const campuses =
    reach.to === "CLASSES"
      ? []
      : await tx.campus.findMany({
          where: { tenantId, ...(own ? { id: own } : {}) },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        });
  // a class of the whole school is not a campus administrator's to name (`armScope` in lib/auth/campus-scope.ts)
  const atCampus = author.role === Role.CAMPUS_ADMIN ? { campusId: own } : { OR: [{ campusId: null }, { campusId: own }] };
  const arms = await tx.classArm.findMany({
    where: {
      tenantId,
      archivedAt: null,
      ...(reach.to === "CLASSES" ? { id: { in: [...reach.classArmIds] } } : {}),
      classGroup: { archivedAt: null, ...(own ? atCampus : {}) },
    },
    select: { id: true, name: true, classGroup: { select: { name: true } } },
    orderBy: [{ classGroup: { sortOrder: "asc" } }, { classGroup: { name: "asc" } }, { name: "asc" }],
  });
  return { reach: reach.to, campuses, classes: arms.map((arm) => ({ id: arm.id, name: `${arm.classGroup.name} ${arm.name}` })) };
}
