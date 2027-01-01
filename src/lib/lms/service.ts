import { Prisma, AssignmentStatus, QuizStatus, Role, type AssignmentSubmission, type QuizAttempt } from "@prisma/client";
import { bankSources } from "@/lib/question-bank/sources";
import { forTenant, type Tx } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";
import {
  isStaff,
  judgeChange,
  judgeClass,
  judgeHandInWrite,
  reaches,
  reachesHandIn,
  type Actor,
  type Pupil,
  type Verdict,
  type Work,
} from "./authority";
import {
  ASSIGNMENT_WORK_SELECT,
  CREATED_ACTION,
  PUPIL_SELECT,
  WORK_SELECT,
  assignmentsInReach,
  findAssignmentWork,
  findMaterialWork,
  keepsQuestionsFrom,
  settersOf,
  staffRecordOf,
  teachingOf,
  toPupil,
  toWork,
  workInReach,
  type WorkKind,
} from "./facts";
import { determineSubmissionStatus, evaluateQuizAttempt } from "./rules";
import type { LmsFailure, LmsRefusal, LmsServiceResult } from "./http";
import type {
  createAssignmentSchema,
  updateAssignmentSchema,
  submitAssignmentSchema,
  gradeSubmissionSchema,
  createLearningMaterialSchema,
  createQuizSchema,
  submitQuizAttemptSchema,
} from "./validation";
import { z } from "zod";

// Every function here takes the person who is acting and asks authority.ts before it answers or writes, in the same transaction: coursework cannot be read or changed around the rules.

export type { Actor } from "./authority";
export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;
export type UpdateAssignmentInput = z.infer<typeof updateAssignmentSchema>;
export type SubmitAssignmentInput = z.infer<typeof submitAssignmentSchema>;
export type GradeSubmissionInput = z.infer<typeof gradeSubmissionSchema>;
export type CreateMaterialInput = z.infer<typeof createLearningMaterialSchema>;
export type CreateQuizInput = z.infer<typeof createQuizSchema>;
export type SubmitQuizInput = z.infer<typeof submitQuizAttemptSchema>;

const NO_ASSIGNMENT = "Assignment not found";
const NO_MATERIAL = "Material not found";
const NO_HAND_IN = "No such submission.";
const NO_STUDENT = "No such student.";

const refuse = (failure: LmsFailure, detail?: string): LmsRefusal => ({ ok: false, failure, detail });
/// A verdict of the rules as a refusal; `missing` is what a 404 says. The other refusals keep the words http.ts gives them.
const refuseVerdict = (verdict: Exclude<Verdict, "OK">, missing: string): LmsRefusal =>
  refuse(verdict, verdict === "NOT_FOUND" ? missing : undefined);

type AuditValue = Prisma.InputJsonValue;
const audit = (
  tx: Tx,
  tenantId: string,
  actor: Actor,
  action: string,
  target: { type: WorkKind | "AssignmentSubmission" | "QuizAttempt"; id: string },
  values: { before?: AuditValue; after?: AuditValue } = {},
) =>
  tx.auditLog.create({
    data: {
      tenantId,
      actorUserId: actor.userId,
      action,
      targetType: target.type,
      targetId: target.id,
      ...(values.before ? { beforeValue: values.before } : {}),
      ...(values.after ? { afterValue: values.after } : {}),
    },
  });

/// The campus of work that names no class: the setter's own (null for the school's administrator and for a member with no campus: the whole school's).
const ownCampus = (actor: Actor): string | null => (actor.role === Role.ADMIN ? null : actor.campusId);

const subjectExists = async (tx: Tx, tenantId: string, id: string): Promise<boolean> =>
  (await tx.subject.findFirst({ where: { tenantId, id, archivedAt: null }, select: { id: true } })) !== null;

/// The campus of the class (and arm) named, once this person may set work for it: a live class of this school, the arm an arm of it, and within the campus rule. `null` when none is named
/// or the class is the whole school's.
async function campusOfClass(
  tx: Tx,
  tenantId: string,
  actor: Actor,
  classGroupId: string | null,
  classArmId: string | null,
): Promise<{ ok: true; campusId: string | null } | LmsRefusal> {
  if (classArmId) {
    const arm = await tx.classArm.findFirst({
      where: { tenantId, id: classArmId, archivedAt: null, classGroup: { archivedAt: null } },
      select: { classGroupId: true, classGroup: { select: { campusId: true } } },
    });
    if (!arm) return refuse("NOT_FOUND", "No such class arm.");
    const verdict = judgeClass(actor, arm.classGroup.campusId);
    if (verdict !== "OK") return refuseVerdict(verdict, "No such class arm.");
    if (classGroupId && classGroupId !== arm.classGroupId) return refuse("WRONG_ARM");
    return { ok: true, campusId: arm.classGroup.campusId };
  }
  if (!classGroupId) return { ok: true, campusId: null };
  const group = await tx.classGroup.findFirst({ where: { tenantId, id: classGroupId, archivedAt: null }, select: { campusId: true } });
  if (!group) return refuse("NOT_FOUND", "No such class.");
  const verdict = judgeClass(actor, group.campusId);
  return verdict === "OK" ? { ok: true, campusId: group.campusId } : refuseVerdict(verdict, "No such class.");
}

/// Where new work belongs, once its subject and class have been checked: the campus of the class it names, else the setter's own.
async function placeNewWork(
  tx: Tx,
  tenantId: string,
  actor: Actor,
  data: { subjectId: string; classGroupId?: string | null; classArmId?: string | null },
): Promise<{ ok: true; campusId: string | null } | LmsRefusal> {
  if (!(await subjectExists(tx, tenantId, data.subjectId))) return refuse("NOT_FOUND", "No such subject.");
  const place = await campusOfClass(tx, tenantId, actor, data.classGroupId || null, data.classArmId || null);
  return place.ok ? { ok: true, campusId: place.campusId ?? ownCampus(actor) } : place;
}

// --- assignments ----------------------------------------------------------------------------------------------------------------------

/// One pupil's hand-ins on these assignments, by assignment id. Staff get only those the hand-in rule lets them read.
async function handInsByAssignment(tx: Tx, tenantId: string, viewer: Actor, assignmentIds: string[], studentId: string) {
  const rows = await tx.assignmentSubmission.findMany({
    where: { tenantId, studentId, assignmentId: { in: assignmentIds } },
    select: {
      id: true,
      assignmentId: true,
      status: true,
      score: true,
      submittedAt: true,
      gradedAt: true,
      assignment: { select: ASSIGNMENT_WORK_SELECT },
      student: { select: PUPIL_SELECT },
    },
  });
  const staff = isStaff(viewer);
  const teaching = await teachingOf(tx, tenantId, viewer);
  const setters = staff
    ? await settersOf(
        tx,
        tenantId,
        "Assignment",
        rows.map((row) => row.assignmentId),
      )
    : new Map<string, string[]>();
  return new Map(
    rows
      .filter(
        (row) => !staff || reachesHandIn(viewer, toWork(row.assignment, setters.get(row.assignmentId)), toPupil(row.student), teaching),
      )
      .map(({ id, assignmentId, status, score, submittedAt, gradedAt }) => [assignmentId, { id, status, score, submittedAt, gradedAt }]),
  );
}

export async function listAssignments(
  tenantId: string,
  viewer: Actor,
  filters: {
    subjectId?: string;
    classGroupId?: string;
    classArmId?: string;
    status?: AssignmentStatus;
    studentId?: string;
  } = {},
) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const staff = isStaff(viewer);
    // everyone else is asking about PUBLISHED work, whatever the filter says
    if (!staff && filters.status !== undefined && filters.status !== AssignmentStatus.PUBLISHED) return [];

    const where: Prisma.AssignmentWhereInput = {
      tenantId,
      archivedAt: null,
      AND: assignmentsInReach(viewer),
    };

    if (filters.subjectId) where.subjectId = filters.subjectId;
    if (filters.classGroupId) where.classGroupId = filters.classGroupId;
    if (filters.classArmId) where.classArmId = filters.classArmId;
    if (staff) {
      if (filters.status) where.status = filters.status;
    } else {
      where.status = AssignmentStatus.PUBLISHED;
    }

    const assignments = await tx.assignment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        subject: { select: { id: true, name: true, code: true } },
        classGroup: { select: { id: true, name: true } },
        classArm: { select: { id: true, name: true } },
        creator: { select: { id: true, firstName: true, lastName: true } },
        // how many have handed in is for the people who mark the work
        ...(staff ? { _count: { select: { submissions: true } } } : {}),
      },
    });

    // Whose submissions ride along: staff, the student the filter names; a student, their own whatever the filter names; anyone else, none
    let submissionsOf: string | undefined;
    if (staff) {
      submissionsOf = filters.studentId;
    } else if (viewer.role === Role.STUDENT) {
      submissionsOf = (
        await tx.studentRecord.findFirst({ where: { tenantId, userId: viewer.userId, archivedAt: null }, select: { id: true } })
      )?.id;
    }
    if (!submissionsOf) return assignments;

    const handIns = await handInsByAssignment(
      tx,
      tenantId,
      viewer,
      assignments.map((assignment) => assignment.id),
      submissionsOf,
    );
    return assignments.map((assignment) => {
      const handIn = handIns.get(assignment.id);
      return { ...assignment, submissions: handIn ? [handIn] : [] };
    });
  });
}

/// One live assignment, or null. Staff get the hand-ins the rule lets them read, each with `mayMark`, and `hiddenSubmissions`: how many more there are, so that a short list is never taken
/// for the whole one. A STUDENT gets their own hand-in; anyone else none.
export async function getAssignment(tenantId: string, assignmentId: string, viewer: Actor) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const staff = isStaff(viewer);
    const assignment = await tx.assignment.findFirst({
      where: {
        tenantId,
        id: assignmentId,
        archivedAt: null,
        AND: assignmentsInReach(viewer),
        ...(staff ? {} : { status: AssignmentStatus.PUBLISHED }),
      },
      include: {
        subject: { select: { id: true, name: true, code: true } },
        classGroup: { select: { id: true, name: true } },
        classArm: { select: { id: true, name: true } },
        creator: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    if (!assignment || (!staff && viewer.role !== Role.STUDENT)) return assignment;

    const rows = await tx.assignmentSubmission.findMany({
      where: { tenantId, assignmentId, ...(staff ? {} : { student: { userId: viewer.userId } }) },
      include: {
        student: { select: { id: true, firstName: true, lastName: true, admissionNo: true, ...PUPIL_SELECT } },
        grader: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    const handIns = rows.map(({ student, ...handIn }) => ({
      pupil: toPupil(student),
      handIn: {
        ...handIn,
        student: { id: student.id, firstName: student.firstName, lastName: student.lastName, admissionNo: student.admissionNo },
      },
    }));
    if (!staff) return { ...assignment, submissions: handIns.map(({ handIn }) => handIn) };

    const found = await findAssignmentWork(tx, tenantId, assignmentId);
    if (!found) return null;
    const teaching = await teachingOf(tx, tenantId, viewer);
    const submissions = handIns.flatMap(({ pupil, handIn }) =>
      reachesHandIn(viewer, found.work, pupil, teaching)
        ? [{ ...handIn, mayMark: judgeHandInWrite(viewer, found.work, pupil, teaching) === "OK" }]
        : [],
    );
    return { ...assignment, submissions, hiddenSubmissions: handIns.length - submissions.length };
  });
}

/// What the audit entry of a change to an assignment keeps: the facts a pupil is held to, not the long texts.
const assignmentFacts = (row: {
  title: string;
  subjectId: string;
  classGroupId: string | null;
  classArmId: string | null;
  status: AssignmentStatus;
  dueDate: Date | null;
  totalPoints: number;
  allowLate: boolean;
}): AuditValue => ({
  title: row.title,
  subjectId: row.subjectId,
  classGroupId: row.classGroupId,
  classArmId: row.classArmId,
  status: row.status,
  dueDate: row.dueDate?.toISOString() ?? null,
  totalPoints: row.totalPoints,
  allowLate: row.allowLate,
});

export async function createAssignment(tenantId: string, actor: Actor, data: CreateAssignmentInput) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const place = await placeNewWork(tx, tenantId, actor, data);
    if (!place.ok) return place;

    const created = await tx.assignment.create({
      data: {
        tenantId,
        campusId: place.campusId,
        subjectId: data.subjectId,
        classGroupId: data.classGroupId || null,
        classArmId: data.classArmId || null,
        title: data.title,
        description: data.description ?? null,
        instructions: data.instructions ?? null,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        totalPoints: data.totalPoints ?? 100,
        status: data.status,
        allowLate: data.allowLate ?? true,
        attachments: data.attachments as unknown as Prisma.InputJsonValue,
        createdById: await staffRecordOf(tx, tenantId, actor.userId),
      },
      include: {
        subject: { select: { id: true, name: true } },
        classGroup: { select: { id: true, name: true } },
        classArm: { select: { id: true, name: true } },
      },
    });
    await audit(
      tx,
      tenantId,
      actor,
      CREATED_ACTION.Assignment,
      { type: "Assignment", id: created.id },
      { after: assignmentFacts(created) },
    );
    return { ok: true as const, data: created };
  });
}

/// Changes the fields that are sent and no others. A new subject or class is checked as for new work; work moved to another class goes to that class's campus, and work taken off its class
/// stays in the campus it had.
export async function updateAssignment(tenantId: string, assignmentId: string, actor: Actor, data: UpdateAssignmentInput) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const found = await findAssignmentWork(tx, tenantId, assignmentId);
    if (!found) return refuse("NOT_FOUND", NO_ASSIGNMENT);
    const { row, work } = found;
    const verdict = judgeChange(actor, work);
    if (verdict !== "OK") return refuseVerdict(verdict, NO_ASSIGNMENT);

    const change: Prisma.AssignmentUncheckedUpdateInput = {};
    if (data.subjectId !== undefined && data.subjectId !== row.subjectId) {
      if (!(await subjectExists(tx, tenantId, data.subjectId))) return refuse("NOT_FOUND", "No such subject.");
      change.subjectId = data.subjectId;
    }
    const classGroupId = data.classGroupId === undefined ? row.classGroupId : data.classGroupId || null;
    const classArmId = data.classArmId === undefined ? row.classArmId : data.classArmId || null;
    if (classGroupId !== row.classGroupId || classArmId !== row.classArmId) {
      const place = await campusOfClass(tx, tenantId, actor, classGroupId, classArmId);
      if (!place.ok) return place;
      Object.assign(change, { classGroupId, classArmId, campusId: place.campusId ?? work.campusIds[0] ?? ownCampus(actor) });
    }
    if (data.totalPoints !== undefined && data.totalPoints < row.totalPoints) {
      const { _max } = await tx.assignmentSubmission.aggregate({ where: { tenantId, assignmentId }, _max: { score: true } });
      if ((_max.score ?? 0) > data.totalPoints)
        return refuse("TOTAL_BELOW_SCORE", `A pupil already has ${_max.score} for this work, so its total cannot be lower than that.`);
    }
    if (data.title !== undefined) change.title = data.title;
    if (data.description !== undefined) change.description = data.description;
    if (data.instructions !== undefined) change.instructions = data.instructions;
    if (data.dueDate !== undefined) change.dueDate = data.dueDate ? new Date(data.dueDate) : null;
    if (data.totalPoints !== undefined) change.totalPoints = data.totalPoints;
    if (data.status !== undefined) change.status = data.status;
    if (data.allowLate !== undefined) change.allowLate = data.allowLate;
    if (data.attachments !== undefined) change.attachments = data.attachments as unknown as Prisma.InputJsonValue;

    const updated = await tx.assignment.update({ where: { tenantId_id: { tenantId, id: assignmentId } }, data: change });
    await audit(
      tx,
      tenantId,
      actor,
      "ASSIGNMENT_UPDATED",
      { type: "Assignment", id: assignmentId },
      { before: assignmentFacts(row), after: assignmentFacts(updated) },
    );
    return { ok: true as const, data: updated };
  });
}

export async function archiveAssignment(tenantId: string, assignmentId: string, actor: Actor) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const found = await findAssignmentWork(tx, tenantId, assignmentId);
    if (!found) return refuse("NOT_FOUND", NO_ASSIGNMENT);
    const verdict = judgeChange(actor, found.work);
    if (verdict !== "OK") return refuseVerdict(verdict, NO_ASSIGNMENT);
    const archived = await tx.assignment.update({
      where: { tenantId_id: { tenantId, id: assignmentId } },
      data: { archivedAt: new Date(), status: AssignmentStatus.ARCHIVED },
    });
    await audit(
      tx,
      tenantId,
      actor,
      "ASSIGNMENT_ARCHIVED",
      { type: "Assignment", id: assignmentId },
      { before: { status: found.row.status } },
    );
    return { ok: true as const, data: archived };
  });
}

type Submitter = { ok: true; studentId: string; pupil: Pupil } | LmsRefusal;

/// Whose work a submission or a quiz attempt is. A STUDENT always acts for their OWN student record: a `studentId` that names anyone else is refused. Staff who may submit on a student's
/// behalf (ADMIN, CAMPUS_ADMIN, TEACHING_STAFF) name the student, who must be a live record of this school; whether they may act for that student is `mayRecordFor`, once the work is known.
/// Runs before any write, so a refusal leaves nothing behind.
async function resolveSubmitter(tx: Tx, tenantId: string, actor: Actor, named: string | undefined): Promise<Submitter> {
  const own = await tx.studentRecord.findFirst({
    where: { tenantId, userId: actor.userId, archivedAt: null },
    select: { id: true, ...PUPIL_SELECT },
  });
  if (actor.role === Role.STUDENT) {
    if (!own) return refuse("NO_STUDENT_RECORD");
    if (named !== undefined && named !== own.id) return refuse("NOT_YOURS");
    return { ok: true, studentId: own.id, pupil: toPupil(own) };
  }
  if (named === undefined) return own ? { ok: true, studentId: own.id, pupil: toPupil(own) } : refuse("STUDENT_REQUIRED");
  const student = await tx.studentRecord.findFirst({
    where: { tenantId, id: named, archivedAt: null },
    select: { id: true, ...PUPIL_SELECT },
  });
  return student ? { ok: true, studentId: student.id, pupil: toPupil(student) } : refuse("NOT_FOUND", NO_STUDENT);
}

/// Staff record a pupil's work under the rule they mark it by. A student is held to their own record (`resolveSubmitter`). null = allowed.
async function mayRecordFor(tx: Tx, tenantId: string, actor: Actor, work: Work, pupil: Pupil): Promise<LmsRefusal | null> {
  if (actor.role === Role.STUDENT) return null;
  const verdict = judgeHandInWrite(actor, work, pupil, await teachingOf(tx, tenantId, actor));
  return verdict === "OK" ? null : refuseVerdict(verdict, NO_STUDENT);
}

/// What a STUDENT may hand in: only a PUBLISHED assignment, not once it has closed to late work (`allowLate` off and the due date passed), and never over work that has been
/// marked (GRADED): a resubmission is possible only while the work is not marked, or when the teacher asked for one (RESUBMIT_REQUESTED). Staff who hand work in on a student's
/// behalf are not held to the due date or the marks: they decide what is recorded, and they can see drafts. Every refusal comes before the write.
export async function submitAssignment(
  tenantId: string,
  assignmentId: string,
  actor: Actor,
  data: SubmitAssignmentInput & { studentId?: string },
): Promise<LmsServiceResult<AssignmentSubmission>> {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const submitter = await resolveSubmitter(tx, tenantId, actor, data.studentId);
    if (!submitter.ok) return submitter;

    const asStudent = actor.role === Role.STUDENT;
    const found = await findAssignmentWork(tx, tenantId, assignmentId);
    if (!found || !reaches(actor, found.work.campusIds) || (asStudent && found.row.status !== AssignmentStatus.PUBLISHED))
      return refuse("NOT_FOUND", "No such assignment.");
    const refusal = await mayRecordFor(tx, tenantId, actor, found.work, submitter.pupil);
    if (refusal) return refusal;
    const { dueDate, allowLate } = found.row;

    const now = new Date();
    if (asStudent) {
      const earlier = await tx.assignmentSubmission.findUnique({
        where: { tenantId_assignmentId_studentId: { tenantId, assignmentId, studentId: submitter.studentId } },
        select: { status: true },
      });
      if (earlier?.status === "GRADED") return refuse("ALREADY_MARKED");
      if (!allowLate && dueDate && now.getTime() > dueDate.getTime()) return refuse("CLOSED");
    }

    const status = determineSubmissionStatus({ submittedAt: now, dueDate, allowLate });

    const saved = await tx.assignmentSubmission.upsert({
      where: {
        tenantId_assignmentId_studentId: {
          tenantId,
          assignmentId,
          studentId: submitter.studentId,
        },
      },
      create: {
        tenantId,
        assignmentId,
        studentId: submitter.studentId,
        content: data.content ?? null,
        attachments: data.attachments as unknown as Prisma.InputJsonValue,
        status,
        submittedAt: now,
      },
      update: {
        content: data.content ?? null,
        attachments: data.attachments as unknown as Prisma.InputJsonValue,
        status,
        submittedAt: now,
      },
    });
    if (!asStudent)
      await audit(
        tx,
        tenantId,
        actor,
        "SUBMISSION_RECORDED",
        { type: "AssignmentSubmission", id: saved.id },
        { after: { assignmentId, studentId: submitter.studentId, status } },
      );
    return { ok: true, data: saved };
  });
}

/// Marks one hand-in of this assignment. The score cannot be above the assignment's total.
export async function gradeSubmission(
  tenantId: string,
  assignmentId: string,
  submissionId: string,
  actor: Actor,
  data: GradeSubmissionInput,
) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const found = await findAssignmentWork(tx, tenantId, assignmentId);
    if (!found || !reaches(actor, found.work.campusIds)) return refuse("NOT_FOUND", NO_ASSIGNMENT);
    const handIn = await tx.assignmentSubmission.findFirst({
      where: { tenantId, id: submissionId, assignmentId },
      select: { score: true, status: true, student: { select: PUPIL_SELECT } },
    });
    if (!handIn) return refuse("NOT_FOUND", NO_HAND_IN);
    const verdict = judgeHandInWrite(actor, found.work, toPupil(handIn.student), await teachingOf(tx, tenantId, actor));
    if (verdict !== "OK") return refuseVerdict(verdict, NO_HAND_IN);
    if (data.score > found.row.totalPoints)
      return refuse(
        "SCORE_ABOVE_TOTAL",
        `This work is marked out of ${found.row.totalPoints}. Give a score from 0 to ${found.row.totalPoints}.`,
      );

    const graded = await tx.assignmentSubmission.update({
      where: { tenantId_id: { tenantId, id: submissionId } },
      data: {
        score: data.score,
        ...(data.feedback !== undefined ? { feedback: data.feedback } : {}),
        status: data.status,
        gradedById: await staffRecordOf(tx, tenantId, actor.userId),
        gradedAt: new Date(),
      },
      include: {
        student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } },
      },
    });
    await audit(
      tx,
      tenantId,
      actor,
      "SUBMISSION_GRADED",
      { type: "AssignmentSubmission", id: submissionId },
      { before: { score: handIn.score, status: handIn.status }, after: { score: graded.score, status: graded.status } },
    );
    return { ok: true as const, data: graded };
  });
}

// --- learning materials ---------------------------------------------------------------------------------------------------------------

export async function listLearningMaterials(tenantId: string, viewer: Actor, filters: { subjectId?: string; classGroupId?: string } = {}) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const where: Prisma.LearningMaterialWhereInput = {
      tenantId,
      archivedAt: null,
      AND: workInReach(viewer),
    };
    if (filters.subjectId) where.subjectId = filters.subjectId;
    if (filters.classGroupId) where.classGroupId = filters.classGroupId;

    return tx.learningMaterial.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        subject: { select: { id: true, name: true, code: true } },
        classGroup: { select: { id: true, name: true } },
        creator: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  });
}

export async function createLearningMaterial(tenantId: string, actor: Actor, data: CreateMaterialInput) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const place = await placeNewWork(tx, tenantId, actor, data);
    if (!place.ok) return place;

    const created = await tx.learningMaterial.create({
      data: {
        tenantId,
        campusId: place.campusId,
        subjectId: data.subjectId,
        classGroupId: data.classGroupId || null,
        title: data.title,
        description: data.description ?? null,
        content: data.content ?? null,
        attachments: data.attachments as unknown as Prisma.InputJsonValue,
        createdById: await staffRecordOf(tx, tenantId, actor.userId),
      },
      include: {
        subject: { select: { id: true, name: true } },
        classGroup: { select: { id: true, name: true } },
      },
    });
    const { title, subjectId, classGroupId } = created;
    await audit(
      tx,
      tenantId,
      actor,
      CREATED_ACTION.LearningMaterial,
      { type: "LearningMaterial", id: created.id },
      { after: { title, subjectId, classGroupId } },
    );
    return { ok: true as const, data: created };
  });
}

export async function archiveLearningMaterial(tenantId: string, materialId: string, actor: Actor) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const found = await findMaterialWork(tx, tenantId, materialId);
    if (!found) return refuse("NOT_FOUND", NO_MATERIAL);
    const verdict = judgeChange(actor, found.work);
    if (verdict !== "OK") return refuseVerdict(verdict, NO_MATERIAL);
    const archived = await tx.learningMaterial.update({
      where: { tenantId_id: { tenantId, id: materialId } },
      data: { archivedAt: new Date() },
    });
    await audit(
      tx,
      tenantId,
      actor,
      "MATERIAL_ARCHIVED",
      { type: "LearningMaterial", id: materialId },
      { before: { title: found.row.title } },
    );
    return { ok: true as const, data: archived };
  });
}

// --- quizzes --------------------------------------------------------------------------------------------------------------------------

export async function listQuizzes(tenantId: string, viewer: Actor, filters: { subjectId?: string; status?: QuizStatus } = {}) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const staff = isStaff(viewer);
    // everyone else is asking about PUBLISHED quizzes, whatever the filter says
    if (!staff && filters.status !== undefined && filters.status !== QuizStatus.PUBLISHED) return [];

    const where: Prisma.QuizWhereInput = {
      tenantId,
      archivedAt: null,
      AND: workInReach(viewer),
    };
    if (filters.subjectId) where.subjectId = filters.subjectId;
    if (staff) {
      if (filters.status) where.status = filters.status;
    } else {
      where.status = QuizStatus.PUBLISHED;
    }

    return tx.quiz.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        subject: { select: { id: true, name: true, code: true } },
        classGroup: { select: { id: true, name: true } },
        creator: { select: { id: true, firstName: true, lastName: true } },
        // how many attempts there are is for the people who manage the quiz
        _count: { select: staff ? { questions: true, attempts: true } : { questions: true } },
      },
    });
  });
}

/// One live quiz with its questions, or null. The answer key is for staff only, and an exam template keeps its questions to its setter and the administrator until its window has closed.
export async function getQuiz(tenantId: string, quizId: string, viewer: Actor) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const staff = isStaff(viewer);
    const quiz = await tx.quiz.findFirst({
      where: { tenantId, id: quizId, archivedAt: null, AND: workInReach(viewer), ...(staff ? {} : { status: QuizStatus.PUBLISHED }) },
      include: {
        subject: { select: { id: true, name: true } },
        classGroup: { select: { id: true, name: true } },
        questions: {
          orderBy: { sortOrder: "asc" },
        },
      },
    });
    if (!quiz) return null;

    if (!staff) {
      // Only staff see the answer key; everyone else gets the quiz without it
      return {
        ...quiz,
        questions: quiz.questions.map((q) => ({
          id: q.id,
          prompt: q.prompt,
          questionType: q.questionType,
          options: q.options,
          points: q.points,
          sortOrder: q.sortOrder,
        })),
      };
    }

    // Exam template secrecy: hide questions from other staff members during the window
    if (await keepsQuestionsFrom(tx, tenantId, viewer, quiz)) return { ...quiz, questions: [] };

    return quiz;
  });
}

export async function createQuiz(tenantId: string, actor: Actor, data: CreateQuizInput) {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const place = await placeNewWork(tx, tenantId, actor, data);
    if (!place.ok) return place;
    const sources = data.questions.flatMap((q) => (q.sourceItemId ? [q.sourceItemId] : []));
    if (!(await bankSources(tx, { tenantId, userId: actor.userId, postCampusId: actor.postCampusId, ids: sources })))
      return refuse("NOT_FOUND", "No such question in the question bank.");

    const quiz = await tx.quiz.create({
      data: {
        tenantId,
        campusId: place.campusId,
        subjectId: data.subjectId,
        classGroupId: data.classGroupId || null,
        title: data.title,
        instructions: data.instructions ?? null,
        timeLimitMinutes: data.timeLimitMinutes ?? null,
        passingScore: data.passingScore ?? null,
        status: data.status,
        isExamTemplate: data.isExamTemplate ?? false,
        examWindowStart: data.examWindowStart ?? null,
        examWindowEnd: data.examWindowEnd ?? null,
        createdById: await staffRecordOf(tx, tenantId, actor.userId),
      },
    });

    // The questions are written with their own statement, not as a nested create: a question that may name its source in the bank (`sourceItemId`) is tied to the school by a
    // second composite key, and a nested create then refuses `tenantId` ("Unknown argument"), which answered every quiz creation with a 500.
    await tx.quizQuestion.createMany({
      data: data.questions.map((q, idx) => ({
        tenantId,
        quizId: quiz.id,
        prompt: q.prompt,
        questionType: q.questionType,
        options: q.options as unknown as Prisma.InputJsonValue,
        correctAnswer: q.correctAnswer,
        points: q.points ?? 1,
        sortOrder: q.sortOrder ?? idx,
        sourceItemId: q.sourceItemId || null,
        sourceVersion: q.sourceVersion ?? null,
        exposedToPractice: q.exposedToPractice ?? false,
      })),
    });

    const { title, subjectId, classGroupId, status, isExamTemplate } = quiz;
    await audit(
      tx,
      tenantId,
      actor,
      CREATED_ACTION.Quiz,
      { type: "Quiz", id: quiz.id },
      { after: { title, subjectId, classGroupId, status, isExamTemplate, questions: data.questions.length } },
    );
    return { ok: true as const, data: await tx.quiz.findFirstOrThrow({ where: { tenantId, id: quiz.id }, include: { questions: true } }) };
  });
}

export async function submitQuizAttempt(
  tenantId: string,
  quizId: string,
  actor: Actor,
  data: SubmitQuizInput & { studentId?: string },
): Promise<LmsServiceResult<QuizAttempt>> {
  const tId = trustedTenantId(tenantId);

  return forTenant(tId).transaction(async (tx) => {
    const submitter = await resolveSubmitter(tx, tenantId, actor, data.studentId);
    if (!submitter.ok) return submitter;

    // a student attempts PUBLISHED quizzes only; staff recording an attempt on a student's behalf can use a draft
    const quiz = await tx.quiz.findFirst({
      where: { tenantId, id: quizId, archivedAt: null, ...(actor.role === Role.STUDENT ? { status: QuizStatus.PUBLISHED } : {}) },
      select: { ...WORK_SELECT, passingScore: true, questions: true },
    });
    const work = quiz && toWork(quiz, (await settersOf(tx, tenantId, "Quiz", [quizId])).get(quizId));
    if (!quiz || !work || !reaches(actor, work.campusIds)) return refuse("NOT_FOUND", "No such quiz.");
    const refusal = await mayRecordFor(tx, tenantId, actor, work, submitter.pupil);
    if (refusal) return refusal;

    const evaluation = evaluateQuizAttempt(
      quiz.questions.map((q) => ({
        id: q.id,
        questionType: q.questionType,
        correctAnswer: q.correctAnswer,
        points: q.points,
      })),
      data.answers,
      quiz.passingScore,
    );

    const attempt = await tx.quizAttempt.create({
      data: {
        tenantId,
        quizId,
        studentId: submitter.studentId,
        answers: data.answers as unknown as Prisma.InputJsonValue,
        score: evaluation.percentage,
        isPassed: evaluation.isPassed,
        completedAt: new Date(),
      },
    });
    if (actor.role !== Role.STUDENT)
      await audit(
        tx,
        tenantId,
        actor,
        "QUIZ_ATTEMPT_RECORDED",
        { type: "QuizAttempt", id: attempt.id },
        { after: { quizId, studentId: submitter.studentId, score: attempt.score } },
      );
    return { ok: true, data: attempt };
  });
}
