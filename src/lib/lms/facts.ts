import { EnrollmentStatus, Prisma, Role, SessionStatus } from "@prisma/client";
import { isTemplateHidden } from "@/lib/question-bank/assessments";
import { classesOfRole } from "@/lib/tenant/acting";
import type { Tx } from "@/lib/tenant/for-tenant";
import { isStaff, teachingKey, type Actor, type Pupil, type Teaching, type Work } from "./authority";

// The facts the coursework rules (authority.ts) decide on, read inside the caller's own transaction.

export type WorkKind = "Assignment" | "LearningMaterial" | "Quiz";
/// The audit entry each kind writes when it is created. It also answers "who set this?" for a person with no staff record, so these names must not change.
export const CREATED_ACTION: Record<WorkKind, string> = {
  Assignment: "ASSIGNMENT_CREATED",
  LearningMaterial: "MATERIAL_CREATED",
  Quiz: "QUIZ_CREATED",
};

/// The person's live staff record in this school, or null (an administrator often has none).
export const staffRecordOf = async (tx: Tx, tenantId: string, userId: string): Promise<string | null> =>
  (await tx.staffRecord.findFirst({ where: { tenantId, userId, archivedAt: null }, select: { id: true } }))?.id ?? null;

/// Who set each of these: the person of the staff record a row names, and the actor of its creation entry (the application can add audit entries but never change them).
export async function settersOf(tx: Tx, tenantId: string, kind: WorkKind, ids: readonly string[]): Promise<Map<string, string[]>> {
  const made = await tx.auditLog.findMany({
    where: { tenantId, targetType: kind, targetId: { in: [...ids] }, action: CREATED_ACTION[kind] },
    select: { targetId: true, actorUserId: true },
  });
  const byWork = new Map<string, string[]>();
  for (const entry of made) byWork.set(entry.targetId, [...(byWork.get(entry.targetId) ?? []), entry.actorUserId]);
  return byWork;
}

/// What a query must select for `toWork`.
export const WORK_SELECT = {
  id: true,
  campusId: true,
  subjectId: true,
  classGroupId: true,
  classGroup: { select: { campusId: true } },
  creator: { select: { userId: true } },
} as const;
export const ASSIGNMENT_WORK_SELECT = {
  ...WORK_SELECT,
  classArmId: true,
  classArm: { select: { classGroup: { select: { campusId: true } } } },
} as const;

type WorkRow = {
  id: string;
  campusId: string | null;
  subjectId: string;
  classGroupId: string | null;
  classGroup: { campusId: string | null } | null;
  creator: { userId: string | null } | null;
  classArmId?: string | null;
  classArm?: { classGroup: { campusId: string | null } } | null;
};

export function toWork(row: WorkRow, setters: readonly string[] = []): Work {
  const campuses = [row.classArm?.classGroup.campusId, row.classGroup?.campusId, row.campusId];
  const setBy = [row.creator?.userId, ...setters];
  return {
    campusIds: [...new Set(campuses.filter((id): id is string => Boolean(id)))],
    subjectId: row.subjectId,
    classGroupId: row.classGroupId,
    classArmId: row.classArmId ?? null,
    setBy: [...new Set(setBy.filter((id): id is string => Boolean(id)))],
  };
}

/// The live work of this id with its facts, or null when this school has none.
export async function findAssignmentWork(tx: Tx, tenantId: string, id: string) {
  const row = await tx.assignment.findFirst({
    where: { tenantId, id, archivedAt: null },
    select: { ...ASSIGNMENT_WORK_SELECT, title: true, status: true, dueDate: true, totalPoints: true, allowLate: true },
  });
  return row ? { row, work: toWork(row, (await settersOf(tx, tenantId, "Assignment", [id])).get(id)) } : null;
}

export async function findMaterialWork(tx: Tx, tenantId: string, id: string) {
  const row = await tx.learningMaterial.findFirst({ where: { tenantId, id, archivedAt: null }, select: { ...WORK_SELECT, title: true } });
  return row ? { row, work: toWork(row, (await settersOf(tx, tenantId, "LearningMaterial", [id])).get(id)) } : null;
}

/// What a teacher is assigned to teach in the role the request acts in (subject assignments of their live staff record). Only a teacher's reach depends on it, so nobody else pays for the look-up.
export async function teachingOf(tx: Tx, tenantId: string, actor: Actor): Promise<Teaching> {
  if (actor.role !== Role.TEACHING_STAFF) return new Set();
  const rows = await tx.staffSubjectAssignment.findMany({
    where: {
      tenantId,
      staffRecord: { userId: actor.userId, archivedAt: null },
      classArm: { classGroup: await classesOfRole(tx, { tenantId, ...actor }) },
    },
    select: { classArmId: true, subjectId: true },
  });
  return new Set(rows.map((row) => teachingKey(row.classArmId, row.subjectId)));
}

/// What a query must select on a student record for `toPupil`.
export const PUPIL_SELECT = {
  campusId: true,
  enrollments: {
    where: { status: EnrollmentStatus.ACTIVE, session: { status: SessionStatus.ACTIVE, archivedAt: null } },
    select: { classArm: { select: { id: true, classGroupId: true } } },
  },
} satisfies Prisma.StudentRecordSelect;

export const toPupil = (row: { campusId: string | null; enrollments: { classArm: { id: string; classGroupId: string } }[] }): Pupil => ({
  campusId: row.campusId,
  arms: row.enrollments.map((enrolment) => enrolment.classArm),
});

type InCampus = { OR: ({ campusId: null } | { campusId: string })[] };
/// Rows of the person's own campus and the school-wide ones; null for a person whose reach is the whole school.
function campusCondition(actor: Actor): InCampus | null {
  if (actor.role === Role.ADMIN) return null;
  if (actor.campusId === null) return actor.role === Role.CAMPUS_ADMIN ? { OR: [{ campusId: null }] } : null;
  return { OR: [{ campusId: null }, { campusId: actor.campusId }] };
}

/// `reaches` as a query: every campus the row names is within the person's reach.
export function workInReach(actor: Actor) {
  const mine = campusCondition(actor);
  return mine ? [mine, { OR: [{ classGroupId: null }, { classGroup: mine }] }] : [];
}
export function assignmentsInReach(actor: Actor): Prisma.AssignmentWhereInput[] {
  const mine = campusCondition(actor);
  return mine ? [...workInReach(actor), { OR: [{ classArmId: null }, { classArm: { classGroup: mine } }] }] : [];
}

/// The classes this person may set work for (`judgeClass` as a query): what the "Create Assignment" box offers.
export function classesToSetWorkFor(actor: Actor): Prisma.ClassGroupWhereInput {
  if (actor.role === Role.CAMPUS_ADMIN) return { campusId: actor.campusId ?? "" };
  return campusCondition(actor) ?? {};
}

type Template = {
  id: string;
  isExamTemplate: boolean;
  examWindowStart: Date | null;
  examWindowEnd: Date | null;
  createdById: string | null;
};
/// Whether this quiz keeps its questions from this member of staff now: an exam template shows them to whoever set it and to the school's administrator only, until its window has closed.
/// Every way of getting at the questions asks this: the screen, a copy offered to the question bank, and paper (where an exam approver and a campus administrator are let through).
export async function keepsQuestionsFrom(
  tx: Tx,
  tenantId: string,
  actor: Pick<Actor, "userId" | "role">,
  quiz: Template,
): Promise<boolean> {
  if (!quiz.isExamTemplate) return false;
  if ((await settersOf(tx, tenantId, "Quiz", [quiz.id])).get(quiz.id)?.includes(actor.userId)) return false;
  return isTemplateHidden(quiz, {
    userId: actor.userId,
    role: actor.role,
    staffRecordId: await staffRecordOf(tx, tenantId, actor.userId),
  });
}

/// One question of a live quiz with its answer, for a member of staff who may read both on the quiz itself; null when there is none or it is not for them.
export async function findQuizQuestion(tx: Tx, tenantId: string, actor: Actor, id: string) {
  if (!isStaff(actor)) return null;
  const question = await tx.quizQuestion.findFirst({
    where: { tenantId, id, quiz: { archivedAt: null, AND: workInReach(actor) } },
    include: { quiz: { select: { id: true, isExamTemplate: true, examWindowStart: true, examWindowEnd: true, createdById: true } } },
  });
  return question && !(await keepsQuestionsFrom(tx, tenantId, actor, question.quiz)) ? question : null;
}
