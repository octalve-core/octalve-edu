import { Decimal } from "@prisma/client/runtime/library";
import { Prisma, ResultStatus, Permission } from "@prisma/client";
import type { Tx } from "@/lib/tenant/for-tenant";
import { gradeFor } from "@/lib/academics/scoring";
import { lockScheme, shareSchemeLock } from "@/lib/academics/assessment";
import { lockScale, shareScaleLock } from "@/lib/academics/grading";
import { auditAcademic } from "@/lib/academics/sessions";
import { effectiveStatus } from "@/lib/academics/rules";
import { currentPlaces, openSessions } from "@/lib/academics/current-session";
import { assignedArmIds } from "@/lib/attendance/access";
import { classesOfRole, type Actor } from "@/lib/tenant/acting";
import { approverScope, inScopeResultIds, NO_SCOPE } from "./approver-scope";
import { entryProblem, schemesForStudents } from "./scheme";
import { canTransitionResult, validateComponentScores, generateVerificationToken, calculateVerificationHash } from "./rules";
import { calculateCompetitionRanks, evaluatePromotion } from "./ranking";
import { remarksForCard } from "./remarks-service";
import { feeHoldFor } from "./report-card-gate";
import { OUTSIDE_CAMPUS, isCampusAdmin, ownsNothing, pupilsOutsideCampus } from "./campus-admin";
import { withheldMessage } from "./fee-hold";
import type { RecordResultsInput, TransitionStatusInput, ResultFailure } from "./http";
import { triggerResultsPublishedAlerts } from "@/lib/communication/event-triggers";

export type ServiceResult<T> = { ok: true; data: T } | { ok: false; failure: ResultFailure; message?: string };

/// What a member anchored to a campus works with: that campus's students and the school-wide ones (the rule `transitionResultStatuses` has always
/// applied). `undefined` (no restriction) for an ADMIN and for a member of no campus.
function campusOf(role: string, campusId: string | null): Prisma.StudentRecordWhereInput | undefined {
  if (ownsNothing(role, campusId)) return { id: { in: [] } };
  return role === "ADMIN" || campusId === null ? undefined : { OR: [{ campusId: null }, { campusId }] };
}

const NOT_EDITABLE =
  "Results that have left DRAFT cannot be changed here. Send them back to DRAFT first (an administrator unlocks a LOCKED result, with a reason).";

const NOT_ASSIGNED = "You are not assigned to teach this subject to every student in this request.";

const OUT_OF_SCOPE = "This result is outside the classes you approve results for.";

/// What a mark says: the score, the most it can be, and its parts. Two saves that say the same are one mark.
function markSays(mark: { score: unknown; maxScore: unknown; components: unknown }): string {
  const parts = Array.isArray(mark.components) ? (mark.components as { name: string; score: unknown; maxScore: unknown }[]) : [];
  return JSON.stringify([
    Number(mark.score),
    Number(mark.maxScore),
    parts.map((part) => [part.name, Number(part.score), Number(part.maxScore)]),
  ]);
}

/// The arms this person is assigned to teach `subjectId` in: a subject assignment, for exactly this subject, on their (live) staff record. A timetable
/// slot does not count here: it says when a class meets, not who answers for its marks.
async function armsTaught(tx: Tx, actor: Actor, subjectId: string): Promise<string[]> {
  const { tenantId, userId } = actor;
  const rows = await tx.staffSubjectAssignment.findMany({
    where: { tenantId, subjectId, staffRecord: { userId, archivedAt: null }, classArm: { classGroup: await classesOfRole(tx, actor) } },
    select: { classArmId: true },
  });
  return rows.map((row) => row.classArmId);
}

/**
 * Records or updates score entries for students in a given subject and period. A result is edited only while it is DRAFT (PRD 5): once it has been
 * submitted, a change goes back through the lifecycle, with its reason and its audit row. A teacher records only for the students of an arm they are
 * assigned to teach the subject in. The whole request is accepted or none of it is.
 */
export async function recordStudentResults(
  tx: Tx,
  tenantId: string,
  actorUserId: string,
  input: RecordResultsInput,
  /// Who is recording: the role the request acts in, the campus it is anchored to (null = the whole school), and the campus of the post when it is one (lib/tenant/acting.ts).
  caller: { role: string; campusId: string | null; postCampusId: string | null },
): Promise<ServiceResult<{ count: number; saved: string[] }>> {
  // Validate period and subject exist
  const [period, subject] = await Promise.all([
    tx.academicPeriod.findFirst({
      where: { tenantId, id: input.periodId, archivedAt: null },
      include: { session: { select: { campusId: true, status: true, closeAt: true, archivedAt: true } } },
    }),
    tx.subject.findFirst({ where: { tenantId, id: input.subjectId, archivedAt: null } }),
  ]);

  if (!period || !subject) {
    return { ok: false, failure: "NOT_FOUND", message: "Academic period or subject not found." };
  }

  // Fetch tenant default grade scale if one exists. The shared scale lock is taken first, so no edit of the scale can land between this read and the lock taken below (task 0048).
  await shareScaleLock(tx, tenantId);
  const defaultScale = await tx.gradeScale.findFirst({
    where: { tenantId, isDefault: true, archivedAt: null },
    include: { bands: true },
  });

  // Every refusal is decided before the first write: `forTenant().transaction` commits when this function RETURNS and rolls back only when it THROWS,
  // so a refusal returned after a write would keep that write (ADR 0002).
  const studentIds = input.results.map((entry) => entry.studentId);
  const known = await tx.studentRecord.count({ where: { tenantId, id: { in: studentIds }, ...campusOf(caller.role, caller.campusId) } });
  if (known !== studentIds.length) {
    return { ok: false, failure: "NOT_FOUND", message: "A student in this request was not found." };
  }

  // A campus administrator enters marks only for pupils on the roll of a class of their own campus, in a term of their campus's calendar or the school's (task 0046, ADR 0016): another
  // campus's term is "not found", and a pupil of a school-wide class, or one not on the roll of a class of their campus, is not theirs to change. An ADMIN is not held to it.
  if (isCampusAdmin(caller.role)) {
    if (period.session.campusId !== null && period.session.campusId !== caller.campusId) {
      return { ok: false, failure: "NOT_FOUND", message: "Academic period or subject not found." };
    }
    if ((await pupilsOutsideCampus(tx, tenantId, caller.campusId, period.sessionId, studentIds)).length > 0) {
      return { ok: false, failure: "OUTSIDE_CAMPUS", message: OUTSIDE_CAMPUS };
    }
  }

  // A closed or archived session is read-only, as it is for enrolments: its marks are no longer entered or changed. After the campus rule, so another campus's term stays "not found".
  if (period.session.archivedAt || effectiveStatus(period.session) === "CLOSED") {
    return {
      ok: false,
      failure: "PERIOD_NOT_ACTIVE",
      message: "That session is closed or archived, so its marks can no longer be changed.",
    };
  }

  // A teacher records a subject only for the students on the roll of an arm they are assigned to teach it in (an ACTIVE enrolment in this period's
  // session); one student outside that refuses the whole request. An ADMIN is not held to it.
  if (caller.role === "TEACHING_STAFF") {
    const arms = await armsTaught(tx, { tenantId, userId: actorUserId, postCampusId: caller.postCampusId }, input.subjectId);
    const rolled =
      arms.length === 0
        ? []
        : await tx.studentEnrollment.findMany({
            where: { tenantId, sessionId: period.sessionId, status: "ACTIVE", studentId: { in: studentIds }, classArmId: { in: arms } },
            select: { studentId: true },
          });
    const covered = new Set(rolled.map((row) => row.studentId));
    if (studentIds.some((id) => !covered.has(id))) {
      return { ok: false, failure: "NOT_ASSIGNED", message: NOT_ASSIGNED };
    }
  }

  // The scheme each pupil is entered under (task 0032). The shared scheme lock is taken first, so no edit of a scheme can land between this read and the lock taken below.
  await shareSchemeLock(tx, tenantId);
  const schemes = await schemesForStudents(tx, tenantId, period.sessionId, studentIds);

  const entries: Array<{
    studentId: string;
    finalScore: number;
    maxScore: number;
    components: (typeof input.results)[number]["components"];
    gradeLetter: string | null;
    gradeRemark: string | null;
  }> = [];

  for (const entry of input.results) {
    const scheme = schemes.get(entry.studentId) ?? null;
    let finalScore = entry.score ?? 0;
    let maxScore = entry.maxScore ?? 100;

    // Under a scheme the parts and the total are the scheme's, whatever the request says; with no scheme there is nothing to tie to and the request stands as it always did.
    if (scheme) {
      const problem = entryProblem(scheme, entry);
      if (problem) return { ok: false, failure: "SCHEME_VALIDATION_FAILED", message: problem };
      maxScore = scheme.totalMax;
    }

    if (entry.components && entry.components.length > 0) {
      const compValidation = validateComponentScores(entry.components, entry.score);
      if (!compValidation.ok) {
        return { ok: false, failure: "SCHEME_VALIDATION_FAILED", message: compValidation.error };
      }
      finalScore = compValidation.totalScore;
    }

    if (finalScore < 0 || finalScore > maxScore) {
      return { ok: false, failure: "SCORE_OUT_OF_BOUNDS", message: `Score ${finalScore} exceeds max ${maxScore}.` };
    }

    // Determine letter grade and remark if scale available
    let gradeLetter: string | null = null;
    let gradeRemark: string | null = null;
    if (defaultScale && defaultScale.bands.length > 0) {
      const percentage = maxScore > 0 ? (finalScore / maxScore) * 100 : finalScore;
      const matched = gradeFor(
        defaultScale.bands.map((b) => ({ min: Number(b.minScore), max: Number(b.maxScore), letter: b.letter, remark: b.remark })),
        percentage,
      );
      if (matched) {
        gradeLetter = matched.letter;
        gradeRemark = matched.remark;
      }
    }

    entries.push({ studentId: entry.studentId, finalScore, maxScore, components: entry.components, gradeLetter, gradeRemark });
  }

  // The rows are locked while they are read: a request moving one of them out of DRAFT waits for this one to finish, and one that has already done so
  // is seen here, so "still DRAFT" holds until this request commits. (In id order, so two overlapping requests cannot wait on each other.)
  const held = await tx.$queryRaw<
    { id: string; studentId: string; status: ResultStatus; score: Prisma.Decimal; maxScore: Prisma.Decimal; components: unknown }[]
  >`
    SELECT id, "studentId", status, score, "maxScore", "componentScores" AS components FROM "Result"
    WHERE "tenantId" = ${tenantId} AND "subjectId" = ${input.subjectId} AND "periodId" = ${input.periodId} AND "studentId" = ANY(${studentIds}::text[])
    ORDER BY id
    FOR UPDATE`;
  if (held.some((row) => row.status !== ResultStatus.DRAFT)) {
    return { ok: false, failure: "NOT_EDITABLE", message: NOT_EDITABLE };
  }
  const existing = new Map(held.map((row) => [row.studentId, row]));

  // The first save under a scheme locks it (task 0032): from then on a change to it is a new version, and the database refuses an edit in place. Every refusal above has been decided, so a
  // refused request locks nothing. In id order, so two overlapping saves cannot wait on each other.
  const used = [...new Set(entries.map((entry) => schemes.get(entry.studentId)?.id).filter((id): id is string => id !== undefined))].sort();
  for (const id of used) {
    if (await lockScheme(tx, tenantId, id))
      await auditAcademic(
        tx,
        tenantId,
        actorUserId,
        "AssessmentScheme",
        "ASSESSMENT_SCHEME_LOCKED",
        id,
        { locked: false },
        { locked: true, periodId: input.periodId },
      );
  }

  // The first save that grades a result by the default grade scale locks that scale too (task 0048, as the scheme above and as AlEemaan does): a grade letter stored with a result must go on meaning what
  // it meant, so from now on a change to the scale is a new version, and the database refuses an edit in place. Every refusal above has been decided, so a refused request locks nothing.
  if (defaultScale && defaultScale.bands.length > 0 && entries.length > 0 && (await lockScale(tx, tenantId, defaultScale.id)))
    await auditAcademic(
      tx,
      tenantId,
      actorUserId,
      "GradeScale",
      "GRADE_SCALE_LOCKED",
      defaultScale.id,
      { locked: false },
      { locked: true, periodId: input.periodId },
    );

  const savedIds: string[] = [];

  for (const entry of entries) {
    const before = existing.get(entry.studentId);
    const content = {
      score: new Decimal(entry.finalScore),
      maxScore: new Decimal(entry.maxScore),
      // The parts always belong to the score beside them: a mark saved as one figure keeps no parts from an earlier save (task 0091).
      componentScores: entry.components?.length ? JSON.parse(JSON.stringify(entry.components)) : Prisma.DbNull,
      gradeLetter: entry.gradeLetter,
      gradeRemark: entry.gradeRemark,
    };

    const upserted = await tx.result.upsert({
      where: {
        tenantId_studentId_subjectId_periodId: {
          tenantId,
          studentId: entry.studentId,
          subjectId: input.subjectId,
          periodId: input.periodId,
        },
      },
      update: { ...content, updatedAt: new Date() },
      create: {
        tenantId,
        studentId: entry.studentId,
        subjectId: input.subjectId,
        periodId: input.periodId,
        ...content,
        status: ResultStatus.DRAFT,
        enteredByStaffId: actorUserId,
        verificationToken: generateVerificationToken(),
      },
    });

    // A row of its history for every change of what the mark says, the parts and the most it can be included: approving asks it who set the mark.
    if (before && markSays(before) !== markSays({ ...entry, score: entry.finalScore })) {
      await tx.resultAudit.create({
        data: {
          tenantId,
          resultId: upserted.id,
          actorUserId,
          fromStatus: before.status,
          toStatus: before.status,
          fromScore: before.score,
          toScore: new Decimal(entry.finalScore),
          reason: "Score update",
        },
      });
    }

    savedIds.push(upserted.id);
  }

  return { ok: true, data: { count: savedIds.length, saved: savedIds } };
}

/**
 * Transitions the lifecycle status of one or more results with audit tracking.
 */
export async function transitionResultStatuses(
  tx: Tx,
  tenantId: string,
  actorUserId: string,
  actorRole: string,
  permissions: readonly (Permission | string)[],
  input: TransitionStatusInput,
  /// The campus the caller's membership is anchored to (null = whole school). A non-admin only sees results of students of their own campus
  /// or of no campus; an ADMIN sees all. A result the caller cannot see is "not found", and a batch containing one moves nothing.
  campusId: string | null = null,
): Promise<ServiceResult<{ updatedCount: number; toStatus: ResultStatus }>> {
  const isAdmin = actorRole === "ADMIN";
  const holdsApprove = permissions.includes("CAN_APPROVE_RESULTS");

  const requested = [...new Set(input.resultIds)];
  const visible = campusOf(actorRole, campusId);
  // The rows are locked before they are read, in the order a save locks them: of two changes at the same moment the second reads what the first left.
  await tx.$queryRaw`SELECT "id" FROM "Result" WHERE "tenantId" = ${tenantId} AND "id" = ANY(${requested}::text[]) ORDER BY "id" FOR UPDATE`;
  const results = await tx.result.findMany({
    where: {
      tenantId,
      id: { in: requested },
      ...(visible ? { student: visible } : {}),
    },
    include: {
      student: true,
      subject: true,
      period: { include: { session: true } },
      tenant: true,
    },
  });

  // All or nothing: an id that does not exist, belongs to another school, or is out of the caller's campus makes the whole batch "not found".
  if (results.length === 0 || results.length !== requested.length) {
    return { ok: false, failure: "NOT_FOUND", message: "No matching results found." };
  }

  // Where this person approves (ADR 0018): an approver acts only on the results their scope covers; an ADMIN is held to no scope. The scope matters only to the
  // transitions that need approval authority, so the author's own submit (DRAFT to SUBMITTED) is not touched by it.
  const scoped = holdsApprove && !isAdmin;
  const covered = scoped
    ? await inScopeResultIds(
        tx,
        tenantId,
        await approverScope(tx, tenantId, actorUserId),
        results.map((res) => ({ id: res.id, studentId: res.studentId, sessionId: res.period.sessionId })),
      )
    : new Set<string>();

  // Who set a mark does not approve it: whoever entered it, and whoever changed it since. At any time, because a mark that was sent back and sent again still says what they typed.
  // A change of a mark is the row of its history that moves no status (`recordStudentResults`).
  const changed = new Set(
    input.toStatus === ResultStatus.APPROVED && !isAdmin
      ? (
          await tx.resultAudit.findMany({
            where: {
              tenantId,
              resultId: { in: requested },
              actorUserId,
              fromStatus: ResultStatus.DRAFT,
              toStatus: ResultStatus.DRAFT,
            },
            select: { resultId: true },
          })
        ).map((row) => row.resultId)
      : [],
  );

  // Pre-validate transitions for all target records
  for (const res of results) {
    const check = canTransitionResult(res.status, input.toStatus, {
      isAdmin,
      hasApprovePermission: scoped ? covered.has(res.id) : holdsApprove,
      isAuthor: res.enteredByStaffId === actorUserId,
      hasChanged: changed.has(res.id),
      reason: input.reason,
    });

    if (!check.allowed) {
      // An approver whose scope does not reach this result is told that, not that they lack the permission they hold.
      const outOfScope = check.code === "UNAUTHORIZED" && scoped && !covered.has(res.id);
      return {
        ok: false,
        failure: check.code,
        message: outOfScope && /requires CAN_APPROVE_RESULTS/.test(check.error) ? OUT_OF_SCOPE : check.error,
      };
    }
  }

  // A class's results of a term are moved on together, so they are saved together (task 0106).
  const now = new Date();
  await tx.result.updateMany({
    where: { tenantId, id: { in: requested } },
    data: {
      status: input.toStatus,
      ...(input.toStatus === ResultStatus.APPROVED ? { approvedByStaffId: actorUserId } : {}),
      ...(input.toStatus === ResultStatus.PUBLISHED ? { publishedAt: now } : {}),
      ...(input.toStatus === ResultStatus.LOCKED ? { lockedAt: now } : {}),
    },
  });
  if (input.toStatus === ResultStatus.PUBLISHED) {
    const hashes = results.map((res) =>
      calculateVerificationHash({
        tenantCode: res.tenant.code,
        admissionNo: res.student.admissionNo,
        periodLabel: res.period.label,
        sessionLabel: res.period.session.label,
        subjectCodeOrName: res.subject.code ?? res.subject.name,
        score: Number(res.score),
        maxScore: Number(res.maxScore),
        gradeLetter: res.gradeLetter,
        issuedAt: now.toISOString(),
      }),
    );
    await tx.$executeRaw`
      UPDATE "Result" SET "verificationHash" = made.hash
      FROM unnest(${results.map((res) => res.id)}::text[], ${hashes}::text[]) AS made(id, hash)
      WHERE "Result"."tenantId" = ${tenantId} AND "Result".id = made.id`;
  }

  // One append-only ResultAudit row for each.
  await tx.resultAudit.createMany({
    data: results.map((res) => ({
      tenantId,
      resultId: res.id,
      actorUserId,
      fromStatus: res.status,
      toStatus: input.toStatus,
      fromScore: res.score,
      toScore: res.score,
      reason: input.reason ?? null,
    })),
  });

  // Automated communication trigger for published results
  if (input.toStatus === ResultStatus.PUBLISHED) {
    await triggerResultsPublishedAlerts(tx, {
      tenantId,
      resultIds: requested,
      actorUserId,
    });
  }

  return { ok: true, data: { updatedCount: results.length, toStatus: input.toStatus } };
}

/**
 * Queries results with optional filters. A teacher sees the results of the students on the roll of the arms they are assigned to (the rule the student's
 * attendance history and report card apply), plus - when they hold CAN_APPROVE_RESULTS - those of the classes their approver scope covers (ADR 0018). An approver
 * with a GENERAL scope is held to the campus rule alone.
 */
export async function queryResults(
  tx: Tx,
  tenantId: string,
  filter: {
    periodId?: string;
    subjectId?: string;
    classArmId?: string;
    status?: ResultStatus;
  },
  /// Who is asking: the role the request acts in, the campus it is anchored to (null = the whole school), the campus of the post when it is one, who they are and what they may do here.
  caller: {
    role: string;
    campusId: string | null;
    postCampusId: string | null;
    userId: string;
    permissions: readonly (Permission | string)[];
  },
) {
  let enrolled: Prisma.StudentEnrollmentWhereInput | undefined = filter.classArmId
    ? { classArmId: filter.classArmId, status: "ACTIVE" }
    : undefined;
  // A teacher works with the arms they are assigned to, plus - when they hold CAN_APPROVE_RESULTS - the arms of their approver scope (ADR 0018); a GENERAL approver
  // is held to the campus rule alone.
  const scope =
    caller.role === "TEACHING_STAFF" && caller.permissions.includes("CAN_APPROVE_RESULTS")
      ? await approverScope(tx, tenantId, caller.userId)
      : NO_SCOPE;
  if (caller.role === "TEACHING_STAFF" && !scope.general) {
    // Whose place now (the current session of the pupil's campus) is in such an arm; a teacher with none, or a school with no session running, sees none.
    const actor = { tenantId, userId: caller.userId, postCampusId: caller.postCampusId };
    const arms = new Set([...(await assignedArmIds(tx, actor)), ...scope.armIds]);
    const mine = filter.classArmId ? [...arms].filter((id) => id === filter.classArmId) : [...arms];
    if (mine.length === 0) return [];
    enrolled = { classArmId: { in: mine }, ...currentPlaces(await openSessions(tx, tenantId)) };
  }
  const student: Prisma.StudentRecordWhereInput = {
    ...campusOf(caller.role, caller.campusId),
    ...(enrolled ? { enrollments: { some: enrolled } } : {}),
  };
  return tx.result.findMany({
    where: {
      tenantId,
      periodId: filter.periodId,
      subjectId: filter.subjectId,
      status: filter.status,
      student: Object.keys(student).length > 0 ? student : undefined,
    },
    include: {
      student: { select: { id: true, firstName: true, lastName: true, admissionNo: true } },
      subject: { select: { id: true, name: true, code: true } },
      period: { select: { id: true, label: true, kind: true } },
    },
    orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
  });
}

/**
 * Retrieves the compiled term report card for an individual student.
 * Gated by strict IDOR boundaries: students/parents can only see PUBLISHED results for their own child.
 */
/// What a pupil or a guardian is shown: published results, and the ones the term has since closed on (PUBLISHED -> LOCKED). Before task 0036 only PUBLISHED was shown, so a pupil's card went
/// empty the day the term's results were locked.
const PUBLIC_STATUSES = [ResultStatus.PUBLISHED, ResultStatus.LOCKED];

export async function getStudentReportCard(
  tx: Tx,
  tenantId: string,
  studentId: string,
  periodId: string,
  /// `campusId`: the campus the viewer's role is anchored to; only a campus administrator's remark rights depend on it (task 0046). `postCampusId`: lib/tenant/acting.ts.
  viewer: { role: string; userId: string; campusId: string | null; postCampusId: string | null },
) {
  const viewerRole = viewer.role;
  const viewerUserId = viewer.userId;
  // IDOR Verification
  if (viewerRole === "STUDENT") {
    const student = await tx.studentRecord.findFirst({
      where: { tenantId, id: studentId, userId: viewerUserId, archivedAt: null },
    });
    if (!student) {
      return { ok: false, failure: "FORBIDDEN_STUDENT_ACCESS" as const };
    }
  } else if (viewerRole === "PARENT") {
    const guardianLink = await tx.guardianLink.findFirst({
      where: {
        tenantId,
        studentId,
        status: "APPROVED",
        guardian: { userId: viewerUserId },
      },
    });
    if (!guardianLink) {
      return { ok: false, failure: "FORBIDDEN_STUDENT_ACCESS" as const };
    }
  }

  const isPublicViewer = viewerRole === "STUDENT" || viewerRole === "PARENT";

  const [student, period] = await Promise.all([
    tx.studentRecord.findFirst({
      where: { tenantId, id: studentId },
      include: {
        campus: true,
        // Every enrolment, not only the ACTIVE one: a card is for a PERIOD, and the pupil's class in that period's session is the one it must show. After a promotion the ACTIVE
        // enrolment is the next session's, so reading it would put the new class (and the new class's rank) on the card of a past term (task 0031).
        enrollments: { include: { classArm: { include: { classGroup: true } } } },
      },
    }),
    tx.academicPeriod.findFirst({
      where: { tenantId, id: periodId },
      include: { session: true },
    }),
  ]);

  if (!student || !period) {
    return { ok: false, failure: "NOT_FOUND" as const };
  }

  // The payment gate (task 0037): a pupil or parent is not given the card while the school holds it for unpaid fees; staff are told it is held instead (`feeHold` below).
  const hold = await feeHoldFor(tx, tenantId, { id: student.id, campusId: student.campusId });
  if (hold && isPublicViewer) {
    return { ok: false, failure: "REPORT_CARD_WITHHELD" as const, message: withheldMessage(hold.outstanding) };
  }

  const results = await tx.result.findMany({
    where: {
      tenantId,
      studentId,
      periodId,
      status: isPublicViewer ? { in: PUBLIC_STATUSES } : undefined,
    },
    include: { subject: true },
    // One order for the card on the screen, its print and the PDF file: by the subject's name, then the id (task 0091).
    orderBy: [{ subject: { name: "asc" } }, { id: "asc" }],
  });

  // The enrolment of the period's own session; a pupil who has none in it has no class on the card.
  const activeEnrollment = student.enrollments.find((e) => e.sessionId === period.sessionId);
  const classArmId = activeEnrollment?.classArmId;

  // Retrieve peer results for competition ranking if class arm is known
  let classRank: number | null = null;
  let classSize: number = 0;

  if (classArmId) {
    // The pupils who were in this arm in that session and finished it there: still ACTIVE, or since promoted, repeating or graduated (a pupil who withdrew, transferred or was
    // expelled was never ranked, as before).
    const peerEnrollments = await tx.studentEnrollment.findMany({
      where: { tenantId, classArmId, sessionId: period.sessionId, status: { in: ["ACTIVE", "PROMOTED", "REPEATED", "ALUMNI"] } },
      select: { studentId: true },
    });
    classSize = peerEnrollments.length;

    const peerStudentIds = peerEnrollments.map((e) => e.studentId);
    const peerResults = await tx.result.findMany({
      where: {
        tenantId,
        periodId,
        studentId: { in: peerStudentIds },
        status: isPublicViewer ? { in: PUBLIC_STATUSES } : undefined,
      },
    });

    const peerTotals: Record<string, number> = {};
    for (const sid of peerStudentIds) peerTotals[sid] = 0;
    for (const pr of peerResults) {
      peerTotals[pr.studentId] = (peerTotals[pr.studentId] ?? 0) + Number(pr.score);
    }

    const rankingData = Object.entries(peerTotals).map(([sid, total]) => ({ id: sid, total }));
    const { ranked } = calculateCompetitionRanks(rankingData, (r) => r.total);
    const myRank = ranked.find((r) => r.item.id === studentId);
    if (myRank) {
      classRank = myRank.rank;
    }
  }

  // Calculate student subject summaries
  let totalScore = 0;
  let totalMax = 0;
  const subjectsData = results.map((r) => {
    const sc = Number(r.score);
    const mx = Number(r.maxScore);
    totalScore += sc;
    totalMax += mx;
    return {
      subjectId: r.subjectId,
      subjectName: r.subject.name,
      subjectCode: r.subject.code,
      score: sc,
      maxScore: mx,
      gradeLetter: r.gradeLetter,
      gradeRemark: r.gradeRemark,
      status: r.status,
      verificationToken: r.verificationToken,
      verificationHash: r.verificationHash,
    };
  });

  const cumulativePercentage = totalMax > 0 ? Number(((totalScore / totalMax) * 100).toFixed(2)) : 0;
  const promotion = evaluatePromotion(
    subjectsData.map((s) => ({ score: s.score, maxScore: s.maxScore, passed: s.score >= s.maxScore * 0.5 })),
  );

  return {
    ok: true as const,
    data: {
      student: {
        id: student.id,
        admissionNo: student.admissionNo,
        firstName: student.firstName,
        lastName: student.lastName,
        classGroup: activeEnrollment?.classArm.classGroup.name,
        classArm: activeEnrollment?.classArm.name,
      },
      period: {
        id: period.id,
        label: period.label,
        sessionLabel: period.session.label,
      },
      summary: {
        totalScore,
        totalMax,
        percentage: cumulativePercentage,
        classRank,
        classSize,
        promotionOutcome: promotion.outcome,
      },
      subjects: subjectsData,
      feeHold: hold ? { outstanding: Number(hold.outstanding) } : null,
      remarks: await remarksForCard(tx, tenantId, {
        studentId,
        periodId,
        armId: classArmId ?? null,
        viewer,
      }),
    },
  };
}

/**
 * Public lookup of a published credential token (referencing VerifyCertificateForm pattern).
 * Returns what a verifier needs and no more: the school, the student's name IN FULL (the maintainer's decision, ISS-0008, 2026-10-11), the
 * session, period, subject and grade. The admission number is an internal identifier and is NOT public.
 */
export async function verifyPublicCredential(token: string) {
  if (!/^[0-9a-f]{32}$/.test(token)) {
    return null;
  }

  const { forVerification, setTenantContext } = await import("@/lib/tenant/for-tenant");
  const { trustedTenantId } = await import("@/lib/tenant/verified-tenant");

  return forVerification(token).transaction(async (tx) => {
    // 1. Locate Result row permitted by app_verification_token() policy
    const probe = await tx.result.findFirst({
      where: {
        verificationToken: token,
        status: { in: [ResultStatus.PUBLISHED, ResultStatus.LOCKED] },
      },
      select: { id: true, tenantId: true },
    });

    if (!probe) {
      return null;
    }

    // 2. Promote context to discovered tenant so relation models can be joined
    await setTenantContext(tx, trustedTenantId(probe.tenantId));

    const result = await tx.result.findFirst({
      where: { id: probe.id },
      include: {
        tenant: { select: { name: true, code: true } },
        student: { select: { firstName: true, middleName: true, lastName: true } },
        subject: { select: { name: true, code: true } },
        period: { select: { label: true, session: { select: { label: true } } } },
      },
    });

    if (!result) {
      return null;
    }

    const studentName = [result.student.firstName, result.student.middleName, result.student.lastName].filter(Boolean).join(" ");

    return {
      verified: true,
      institution: result.tenant.name,
      studentName,
      academicSession: result.period.session.label,
      academicPeriod: result.period.label,
      subject: result.subject.name,
      gradeLetter: result.gradeLetter,
      publishedAt: result.publishedAt,
      verificationHash: result.verificationHash,
    };
  });
}
