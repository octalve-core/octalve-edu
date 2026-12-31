import type { EnrollmentStatus, Gender, Prisma } from "@prisma/client";
import type { Tx } from "@/lib/tenant/for-tenant";
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import { currentPlaces, openSessions } from "@/lib/academics/current-session";
import { cleanReason, currentSessionFor, effectiveStatus, fromIsoDate, toIsoDate, type SessionLike } from "@/lib/academics/rules";
import { visibleTo as sessionsVisibleTo } from "@/lib/academics/sessions";
import { groupsVisibleTo } from "@/lib/academics/classes";
import {
  ADMISSION_RETRY_LIMIT,
  checkBirthDate,
  cleanAdmissionNo,
  cleanOptionalGender,
  cleanOptionalName,
  cleanPersonName,
  formatAdmissionNo,
} from "@/lib/people/rules";
import { ACCOUNT_SELECT, toPersonAccount, type PersonAccount } from "@/lib/people/person-account";
import { auditPeople, invalid, refuse, refuseAndRollBack, rollingBack, type PeopleResult } from "@/lib/people/results";
import { dayOf, studentStandingNow } from "@/lib/standing/rules";

// Students and their enrolment (plan "Build design — Phase 1.2", decisions P2–P4 and P7).
//
// Same discipline as the academic services: ONE transaction through `tenant.run`, the tenant named in every query (row-level security is the net underneath),
// an audit row in the same transaction, nothing deleted (records are ARCHIVED), and every uniqueness rule enforced twice — here under an advisory lock,
// and by a unique index. Personal data stays out of the audit trail (see `auditPeople`).

type TenantCtx = TenantAuthContext["tenant"];

export type EnrolmentView = {
  id: string;
  sessionId: string;
  sessionLabel: string;
  classArmId: string;
  armName: string;
  classGroupName: string;
  status: EnrollmentStatus;
  enrolledAt: string;
};

export type StudentView = {
  id: string;
  campusId: string | null;
  campusName: string | null;
  firstName: string;
  middleName: string | null;
  lastName: string;
  gender: Gender | null;
  /// `YYYY-MM-DD`.
  dateOfBirth: string;
  admissionNo: string;
  archived: boolean;
  /// The enrolment in the session the list was asked about (`sessionId`), if any; always null from calls that name no session.
  enrolment: EnrolmentView | null;
  /// The sign-in account linked to this record, if any (task 0065): what the portal's "My work" reads.
  account: PersonAccount;
};

const ENROLMENT_INCLUDE = {
  session: { select: { label: true } },
  classArm: { select: { name: true, classGroup: { select: { name: true } } } },
} satisfies Prisma.StudentEnrollmentInclude;
type EnrolmentRow = Prisma.StudentEnrollmentGetPayload<{ include: typeof ENROLMENT_INCLUDE }>;

const toEnrolment = (row: EnrolmentRow): EnrolmentView => ({
  id: row.id,
  sessionId: row.sessionId,
  sessionLabel: row.session.label,
  classArmId: row.classArmId,
  armName: row.classArm.name,
  classGroupName: row.classArm.classGroup.name,
  status: row.status,
  enrolledAt: row.enrolledAt.toISOString(),
});

const STUDENT_INCLUDE = {
  campus: { select: { name: true } },
  membership: { select: ACCOUNT_SELECT },
} satisfies Prisma.StudentRecordInclude;
type StudentRow = Prisma.StudentRecordGetPayload<{ include: typeof STUDENT_INCLUDE }>;

export const toStudent = (row: StudentRow, enrolment: EnrolmentView | null = null): StudentView => ({
  id: row.id,
  campusId: row.campusId,
  campusName: row.campus?.name ?? null,
  firstName: row.firstName,
  middleName: row.middleName,
  lastName: row.lastName,
  gender: row.gender ?? null,
  dateOfBirth: toIsoDate(row.dateOfBirth),
  admissionNo: row.admissionNo,
  archived: row.archivedAt !== null,
  enrolment,
  account: toPersonAccount("student", row.userId, row.membership),
});

/// Which students this member may see (decision P2): an ADMIN every campus's; anyone else the school-wide ones and their own campus's.
export function studentsVisibleTo(tenant: TenantCtx): Prisma.StudentRecordWhereInput {
  if (tenant.role === "ADMIN") return {};
  return { OR: [{ campusId: null }, ...(tenant.campusId ? [{ campusId: tenant.campusId }] : [])] };
}

const findStudent = (tx: Tx, tenant: TenantCtx, id: string) =>
  tx.studentRecord.findFirst({ where: { id, tenantId: tenant.tenantId, ...studentsVisibleTo(tenant) }, include: STUDENT_INCLUDE });

/// Serialises every check-then-write on a school's student list (duplicates, admission numbers). One lock per school.
export async function lockStudents(tx: Tx, tenantId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`student:${tenantId}`}::text))`;
}
/// Serialises a student's own enrolment changes (and their archiving).
async function lockStudent(tx: Tx, tenantId: string, studentId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`student-enrolment:${tenantId}:${studentId}`}::text))`;
}

// --- reading ------------------------------------------------------------------------------------------------------------------

export type StudentStatusFilter = "live" | "archived" | "all";
export type StudentFilters = {
  status: StudentStatusFilter;
  campusId?: string;
  q?: string;
  /// With `sessionId`: only students ENROLLED (active) in that arm that session — or, with `notEnrolled`, only those with no active enrolment in it.
  sessionId?: string;
  classArmId?: string;
  notEnrolled?: boolean;
  /// Instead of `sessionId`: each student's place now, in the current session of their own campus (lib/academics/current-session.ts).
  current?: boolean;
};

/// The `where` of a student list. Exported so the CSV export applies exactly the same filter as the screen. `open` is the sessions running now, for `current`.
export function studentWhere(
  tenant: TenantCtx,
  filters: StudentFilters,
  open: readonly SessionLike[] = [],
): Prisma.StudentRecordWhereInput {
  const and: Prisma.StudentRecordWhereInput[] = [studentsVisibleTo(tenant)];
  for (const token of (filters.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5)) {
    and.push({
      OR: [
        { firstName: { contains: token, mode: "insensitive" } },
        { middleName: { contains: token, mode: "insensitive" } },
        { lastName: { contains: token, mode: "insensitive" } },
        { admissionNo: { contains: token, mode: "insensitive" } },
      ],
    });
  }
  const placed: Prisma.StudentEnrollmentWhereInput | null = filters.current
    ? currentPlaces(open)
    : filters.sessionId
      ? { sessionId: filters.sessionId, status: "ACTIVE" }
      : null;
  if (placed && filters.classArmId) and.push({ enrollments: { some: { AND: [placed, { classArmId: filters.classArmId }] } } });
  if (placed && filters.notEnrolled) and.push({ enrollments: { none: placed } });
  return {
    tenantId: tenant.tenantId,
    AND: and,
    ...(filters.campusId ? { campusId: filters.campusId } : {}),
    ...(filters.status === "live" ? { archivedAt: null } : {}),
    ...(filters.status === "archived" ? { archivedAt: { not: null } } : {}),
  };
}

export const STUDENT_ORDER = [
  { lastName: "asc" },
  { firstName: "asc" },
  { id: "asc" },
] satisfies Prisma.StudentRecordOrderByWithRelationInput[];

export async function listStudents(
  tenant: TenantCtx,
  filters: StudentFilters,
  page: { skip: number; take: number },
): Promise<{ students: StudentView[]; total: number }> {
  return tenant.run(async (tx) => {
    const open = filters.current ? await openSessions(tx, tenant.tenantId) : [];
    const where = studentWhere(tenant, filters, open);
    // whose enrolment each student carries: their place now, or the one in the session asked about
    const shown = filters.current ? currentPlaces(open) : filters.sessionId ? { sessionId: filters.sessionId } : null;
    const [total, rows] = await Promise.all([
      tx.studentRecord.count({ where }),
      tx.studentRecord.findMany({
        where,
        include: {
          ...STUDENT_INCLUDE,
          ...(shown ? { enrollments: { where: shown, include: ENROLMENT_INCLUDE, take: 1 } } : {}),
        },
        orderBy: STUDENT_ORDER,
        skip: page.skip,
        take: page.take,
      }),
    ]);
    return {
      students: rows.map((row) => {
        const enrolment = "enrollments" in row ? (row.enrollments as EnrolmentRow[])[0] : undefined;
        return toStudent(row, enrolment ? toEnrolment(enrolment) : null);
      }),
      total,
    };
  });
}

export async function getStudent(
  tenant: TenantCtx,
  id: string,
): Promise<PeopleResult<{ student: StudentView; enrolments: EnrolmentView[] }>> {
  return tenant.run(async (tx) => {
    const row = await findStudent(tx, tenant, id);
    if (!row) return refuse("NOT_FOUND");
    const enrolments = await tx.studentEnrollment.findMany({
      where: { tenantId: tenant.tenantId, studentId: id },
      include: ENROLMENT_INCLUDE,
      orderBy: [{ session: { startDate: "desc" } }, { id: "asc" }],
    });
    return { ok: true, student: toStudent(row), enrolments: enrolments.map(toEnrolment) };
  });
}

/// How many students are actively enrolled in each arm of a session (decision P7: capacity is displayed, never enforced).
export async function armOccupancy(tenant: TenantCtx, sessionId: string): Promise<PeopleResult<{ counts: Record<string, number> }>> {
  return tenant.run(async (tx) => {
    const session = await tx.academicSession.findFirst({
      where: { id: sessionId, tenantId: tenant.tenantId, ...sessionsVisibleTo(tenant) },
      select: { id: true },
    });
    if (!session) return refuse("INVALID_SESSION");
    const rows = await tx.studentEnrollment.groupBy({
      by: ["classArmId"],
      where: { tenantId: tenant.tenantId, sessionId, status: "ACTIVE", student: { archivedAt: null, ...studentsVisibleTo(tenant) } },
      _count: { _all: true },
    });
    return { ok: true, counts: Object.fromEntries(rows.map((row) => [row.classArmId, row._count._all])) };
  });
}

// --- writing: the record ------------------------------------------------------------------------------------------------------

export type StudentInput = {
  campusId?: string | null;
  firstName: unknown;
  middleName?: unknown;
  lastName: unknown;
  gender?: unknown;
  dateOfBirth: unknown;
  admissionNo?: unknown;
  allowDuplicate?: boolean;
};

type CleanFields = {
  firstName: string;
  middleName: string | null;
  lastName: string;
  gender?: Gender | null;
  dateOfBirth: string;
};

/// The fields every student has, validated (decision P2's field rules). The first bad field is named.
export function cleanStudentFields(input: StudentInput, now: Date): { ok: true; value: CleanFields } | ReturnType<typeof invalid> {
  const firstName = cleanPersonName(input.firstName);
  if (!firstName) return invalid("firstName");
  const lastName = cleanPersonName(input.lastName);
  if (!lastName) return invalid("lastName");
  const middleName = cleanOptionalName(input.middleName);
  if (middleName === undefined) return invalid("middleName");
  const gender = cleanOptionalGender(input.gender);
  if (gender === undefined) return invalid("gender");
  if (checkBirthDate(input.dateOfBirth, now)) return invalid("dateOfBirth");
  return { ok: true, value: { firstName, middleName, lastName, gender, dateOfBirth: input.dateOfBirth as string } };
}

const admissionTaken = async (tx: Tx, tenantId: string, admissionNo: string, exceptId?: string) =>
  Boolean(
    await tx.studentRecord.findFirst({
      where: { tenantId, admissionNo: { equals: admissionNo, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    }),
  );

/// A live student with the same name and date of birth (decision P4), or null.
export const findDuplicate = (tx: Tx, tenantId: string, fields: CleanFields, exceptId?: string) =>
  tx.studentRecord.findFirst({
    where: {
      tenantId,
      archivedAt: null,
      firstName: { equals: fields.firstName, mode: "insensitive" },
      lastName: { equals: fields.lastName, mode: "insensitive" },
      dateOfBirth: fromIsoDate(fields.dateOfBirth),
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    select: { admissionNo: true },
  });

/// The year a generated number carries (decision P3): the start year of the campus's current session, else the calendar year.
export async function admissionYear(tx: Tx, tenantId: string, campusId: string | null, now: Date): Promise<number> {
  const sessions = await tx.academicSession.findMany({
    where: { tenantId, archivedAt: null, status: "ACTIVE" },
    select: { id: true, campusId: true, status: true, closeAt: true, startDate: true },
  });
  const current = currentSessionFor(
    campusId,
    sessions.map((session) => ({ ...session, archived: false })),
    now,
  );
  return current ? current.startDate.getUTCFullYear() : now.getUTCFullYear();
}

/// Which of these admission numbers the school has given out, whoever holds them (archived students keep theirs). Lower case, as the unique index compares them.
async function takenAdmissionNos(tx: Tx, tenantId: string, admissionNos: string[]): Promise<Set<string>> {
  const rows = await tx.$queryRaw<{ no: string }[]>`
    SELECT lower("admissionNo") AS no FROM "StudentRecord"
    WHERE "tenantId" = ${tenantId} AND lower("admissionNo") = ANY(${admissionNos.map((no) => no.toLowerCase())}::text[])`;
  return new Set(rows.map((row) => row.no));
}

export type RegisterRow = { firstName: string; lastName: string; dateOfBirth: string; admissionNo: string };

/// What the register holds about the people of a file, in two statements: `holders`, whoever has one of these admission numbers (archived students keep theirs), and `sameBirthday`, the
/// live students born on one of these days, among whom a duplicate (`duplicateKey`, decision P4) is looked for.
export async function registerFor(
  tx: Tx,
  tenantId: string,
  admissionNos: string[],
  birthDates: string[],
): Promise<{ holders: RegisterRow[]; sameBirthday: RegisterRow[] }> {
  const view = (row: { firstName: string; lastName: string; dateOfBirth: Date; admissionNo: string }): RegisterRow => ({
    ...row,
    dateOfBirth: toIsoDate(row.dateOfBirth),
  });
  const holders = await tx.$queryRaw<{ firstName: string; lastName: string; dateOfBirth: Date; admissionNo: string }[]>`
    SELECT "firstName", "lastName", "dateOfBirth", "admissionNo" FROM "StudentRecord"
    WHERE "tenantId" = ${tenantId} AND lower("admissionNo") = ANY(${admissionNos.map((no) => no.toLowerCase())}::text[])`;
  const sameBirthday = await tx.studentRecord.findMany({
    where: { tenantId, archivedAt: null, dateOfBirth: { in: [...new Set(birthDates)].map(fromIsoDate) } },
    select: { firstName: true, lastName: true, dateOfBirth: true, admissionNo: true },
  });
  return { holders: holders.map(view), sameBirthday: sameBirthday.map(view) };
}

/// Takes the next `need` free numbers of a year from the school's counter, in order, passing over those already given out and those in `reserved` (lower case), or gives up after
/// `ADMISSION_RETRY_LIMIT` of them in a row (decision P3). The counter row's lock serialises concurrent creates; the increment is in the caller's transaction, so a failed insert leaves no gap.
/// Returns null when exhausted.
export async function generateAdmissionNos(
  tx: Tx,
  tenantId: string,
  year: number,
  need: number,
  reserved: ReadonlySet<string> = new Set(),
): Promise<string[] | null> {
  const free: string[] = [];
  let passedOver = 0;
  while (free.length < need) {
    const block = need - free.length;
    const rows = await tx.$queryRaw<{ first: number }[]>`
      INSERT INTO "AdmissionCounter" ("tenantId", "year", "next") VALUES (${tenantId}, ${year}::int, ${block}::int + 1)
      ON CONFLICT ("tenantId", "year") DO UPDATE SET "next" = "AdmissionCounter"."next" + ${block}::int
      RETURNING ("next" - ${block}::int)::int AS first`;
    const candidates = Array.from({ length: block }, (_, i) => formatAdmissionNo(year, rows[0].first + i));
    const taken = await takenAdmissionNos(tx, tenantId, candidates);
    for (const candidate of candidates) {
      if (!taken.has(candidate) && !reserved.has(candidate)) {
        free.push(candidate);
        passedOver = 0;
      } else if (++passedOver >= ADMISSION_RETRY_LIMIT) {
        return null;
      }
    }
  }
  return free;
}

/// The next free number, or null when exhausted.
export async function generateAdmissionNo(tx: Tx, tenantId: string, year: number): Promise<string | null> {
  return (await generateAdmissionNos(tx, tenantId, year, 1))?.[0] ?? null;
}

/// Creates one student INSIDE the caller's transaction. Assumes `lockStudents` is held and the caller is wrapped in `rollingBack` (running out of admission
/// numbers is refused by throwing, after the counter has moved). An import saves many at once and has its own step for it (import.ts).
async function insertStudent(
  tx: Tx,
  tenantId: string,
  actorUserId: string,
  campusId: string | null,
  fields: CleanFields,
  typedAdmissionNo: string | null,
  now: Date,
  allowDuplicate = false,
): Promise<PeopleResult<{ row: StudentRow }>> {
  const duplicate = await findDuplicate(tx, tenantId, fields);
  if (duplicate && !allowDuplicate) return refuse("POSSIBLE_DUPLICATE", { admissionNo: duplicate.admissionNo });
  let admissionNo = typedAdmissionNo;
  if (admissionNo) {
    if (await admissionTaken(tx, tenantId, admissionNo)) return refuse("ADMISSION_NUMBER_TAKEN");
  } else {
    admissionNo = await generateAdmissionNo(tx, tenantId, await admissionYear(tx, tenantId, campusId, now));
    // The search already advanced the counter; a refusal now must undo that, so it rolls the transaction back (callers wrap this in `rollingBack`).
    if (!admissionNo) return refuseAndRollBack("ADMISSION_NUMBER_EXHAUSTED");
  }
  const row = await tx.studentRecord.create({
    data: {
      tenantId,
      campusId,
      firstName: fields.firstName,
      middleName: fields.middleName,
      lastName: fields.lastName,
      gender: fields.gender,
      dateOfBirth: fromIsoDate(fields.dateOfBirth),
      admissionNo,
    },
    include: STUDENT_INCLUDE,
  });
  await auditPeople(tx, tenantId, actorUserId, "StudentRecord", "STUDENT_CREATED", row.id, undefined, {
    admissionNo,
    campusId,
    generated: typedAdmissionNo === null,
    ...(duplicate && allowDuplicate ? { duplicateOverridden: true, existingAdmissionNo: duplicate.admissionNo } : {}),
  });
  return { ok: true, row };
}

export async function createStudent(
  tenant: TenantCtx,
  actorUserId: string,
  input: StudentInput,
  now: Date = new Date(),
): Promise<PeopleResult<{ student: StudentView }>> {
  const fields = cleanStudentFields(input, now);
  if (!fields.ok) return fields;
  let typed: string | null = null;
  if (
    input.admissionNo !== undefined &&
    input.admissionNo !== null &&
    !(typeof input.admissionNo === "string" && input.admissionNo.trim() === "")
  ) {
    typed = cleanAdmissionNo(input.admissionNo);
    if (!typed) return invalid("admissionNo");
  }
  const campusId = input.campusId ?? null;
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      if (campusId) {
        const campus = await tx.campus.findFirst({ where: { id: campusId, tenantId }, select: { id: true } });
        if (!campus) return refuse("INVALID_CAMPUS");
      }
      await lockStudents(tx, tenantId);
      const created = await insertStudent(tx, tenantId, actorUserId, campusId, fields.value, typed, now, Boolean(input.allowDuplicate));
      if (!created.ok) return created;
      return { ok: true as const, student: toStudent(created.row) };
    }),
  );
}

export type StudentChanges = Partial<Omit<StudentInput, "campusId">>;

export async function updateStudent(
  tenant: TenantCtx,
  actorUserId: string,
  id: string,
  input: StudentChanges,
  now: Date = new Date(),
): Promise<PeopleResult<{ student: StudentView; changed: boolean }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const current = await findStudent(tx, tenant, id);
      if (!current) return refuse("NOT_FOUND");
      if (current.archivedAt) return refuse("ARCHIVED");
      const merged = cleanStudentFields(
        {
          firstName: input.firstName ?? current.firstName,
          middleName: input.middleName === undefined ? current.middleName : input.middleName,
          lastName: input.lastName ?? current.lastName,
          gender: input.gender === undefined ? current.gender : input.gender,
          dateOfBirth: input.dateOfBirth ?? toIsoDate(current.dateOfBirth),
        },
        now,
      );
      if (!merged.ok) return merged;
      let admissionNo = current.admissionNo;
      if (input.admissionNo !== undefined) {
        const typed = cleanAdmissionNo(input.admissionNo);
        if (!typed) return invalid("admissionNo");
        admissionNo = typed;
      }
      const fields = merged.value;
      const changedFields = [
        fields.firstName !== current.firstName && "firstName",
        fields.middleName !== current.middleName && "middleName",
        fields.lastName !== current.lastName && "lastName",
        fields.gender !== current.gender && "gender",
        fields.dateOfBirth !== toIsoDate(current.dateOfBirth) && "dateOfBirth",
        admissionNo !== current.admissionNo && "admissionNo",
      ].filter((name): name is string => Boolean(name));
      if (changedFields.length === 0) return { ok: true as const, student: toStudent(current), changed: false };

      await lockStudents(tx, tenantId);
      let duplicateOverridden = false;
      if (changedFields.some((name) => name !== "admissionNo" && name !== "middleName")) {
        const duplicate = await findDuplicate(tx, tenantId, fields, id);
        if (duplicate) {
          if (!input.allowDuplicate) return refuse("POSSIBLE_DUPLICATE", { admissionNo: duplicate.admissionNo });
          duplicateOverridden = true;
        }
      }
      if (admissionNo !== current.admissionNo && (await admissionTaken(tx, tenantId, admissionNo, id)))
        return refuse("ADMISSION_NUMBER_TAKEN");
      const row = await tx.studentRecord.update({
        where: { id },
        data: {
          firstName: fields.firstName,
          middleName: fields.middleName,
          lastName: fields.lastName,
          gender: fields.gender,
          dateOfBirth: fromIsoDate(fields.dateOfBirth),
          admissionNo,
        },
        include: STUDENT_INCLUDE,
      });
      await auditPeople(
        tx,
        tenantId,
        actorUserId,
        "StudentRecord",
        "STUDENT_UPDATED",
        id,
        { admissionNo: current.admissionNo },
        {
          admissionNo,
          changed: changedFields,
          ...(duplicateOverridden ? { duplicateOverridden: true } : {}),
        },
      );
      return { ok: true as const, student: toStudent(row), changed: true };
    }),
  );
}

/// Archives a student — refused while an ACTIVE enrolment remains (withdraw first: nothing is archived silently). Conditional, so two clicks archive once.
export async function archiveStudent(
  tenant: TenantCtx,
  actorUserId: string,
  id: string,
): Promise<PeopleResult<{ student: StudentView; changed: boolean }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const current = await findStudent(tx, tenant, id);
      if (!current) return refuse("NOT_FOUND");
      if (current.archivedAt) return { ok: true as const, student: toStudent(current), changed: false };
      await lockStudent(tx, tenantId, id);
      if (await tx.studentEnrollment.findFirst({ where: { tenantId, studentId: id, status: "ACTIVE" }, select: { id: true } })) {
        return refuse("HAS_ACTIVE_ENROLMENT");
      }
      const done = await tx.studentRecord.updateMany({ where: { id, tenantId, archivedAt: null }, data: { archivedAt: new Date() } });
      if (done.count !== 1) return refuseAndRollBack("WRONG_STATE");
      await auditPeople(tx, tenantId, actorUserId, "StudentRecord", "STUDENT_ARCHIVED", id, undefined, {
        admissionNo: current.admissionNo,
      });
      return {
        ok: true as const,
        student: toStudent(await tx.studentRecord.findUniqueOrThrow({ where: { id }, include: STUDENT_INCLUDE })),
        changed: true,
      };
    }),
  );
}

/// Puts an archived student back. A live student with the same name and birthday may have been added since (decision P4), so the check runs again.
export async function restoreStudent(
  tenant: TenantCtx,
  actorUserId: string,
  id: string,
  allowDuplicate = false,
): Promise<PeopleResult<{ student: StudentView; changed: boolean }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const current = await findStudent(tx, tenant, id);
      if (!current) return refuse("NOT_FOUND");
      if (!current.archivedAt) return { ok: true as const, student: toStudent(current), changed: false };
      await lockStudents(tx, tenantId);
      const duplicate = await findDuplicate(
        tx,
        tenantId,
        {
          firstName: current.firstName,
          middleName: current.middleName,
          lastName: current.lastName,
          gender: current.gender,
          dateOfBirth: toIsoDate(current.dateOfBirth),
        },
        id,
      );
      if (duplicate && !allowDuplicate) return refuse("POSSIBLE_DUPLICATE", { admissionNo: duplicate.admissionNo });
      const done = await tx.studentRecord.updateMany({ where: { id, tenantId, archivedAt: { not: null } }, data: { archivedAt: null } });
      if (done.count !== 1) return refuseAndRollBack("WRONG_STATE");
      await auditPeople(tx, tenantId, actorUserId, "StudentRecord", "STUDENT_RESTORED", id, undefined, {
        admissionNo: current.admissionNo,
        ...(duplicate && allowDuplicate ? { duplicateOverridden: true, existingAdmissionNo: duplicate.admissionNo } : {}),
      });
      return {
        ok: true as const,
        student: toStudent(await tx.studentRecord.findUniqueOrThrow({ where: { id }, include: STUDENT_INCLUDE })),
        changed: true,
      };
    }),
  );
}

// --- writing: enrolment (decision P7) -----------------------------------------------------------------------------------------

/// A session or class may be used for a student when it is school-wide or belongs to the student's own campus; a student with no campus fits only the school-wide ones.
const scopeFits = (studentCampusId: string | null, scopeCampusId: string | null) =>
  scopeCampusId === null || scopeCampusId === studentCampusId;

/// The session an enrolment goes into: visible to the caller, fitting the student, not archived, and not CLOSED (effective status, so a close that is due counts).
async function sessionForEnrolment(tx: Tx, tenant: TenantCtx, studentCampusId: string | null, sessionId: string, now: Date) {
  const session = await tx.academicSession.findFirst({
    where: { id: sessionId, tenantId: tenant.tenantId, ...sessionsVisibleTo(tenant) },
    select: { id: true, campusId: true, status: true, closeAt: true, archivedAt: true },
  });
  if (!session || !scopeFits(studentCampusId, session.campusId)) return refuse("INVALID_SESSION");
  if (session.archivedAt || effectiveStatus(session, now) === "CLOSED") return refuse("SESSION_CLOSED");
  return { ok: true as const, session };
}

/// The arm an enrolment goes into: live, its class group live and fitting the student and visible to the caller.
async function armForEnrolment(tx: Tx, tenant: TenantCtx, studentCampusId: string | null, classArmId: string) {
  const arm = await tx.classArm.findFirst({
    where: { id: classArmId, tenantId: tenant.tenantId, archivedAt: null, classGroup: { archivedAt: null, ...groupsVisibleTo(tenant) } },
    select: { id: true, name: true, classGroup: { select: { name: true, campusId: true } } },
  });
  if (!arm || !scopeFits(studentCampusId, arm.classGroup.campusId)) return refuse("INVALID_ARM");
  return { ok: true as const, arm };
}

/// Whether a student of this campus may be given a place in this session and arm: the rule of every enrolment, one at a time or a whole file of them.
export async function placeFor(
  tx: Tx,
  tenant: TenantCtx,
  studentCampusId: string | null,
  input: { sessionId: string; classArmId: string },
  now: Date,
) {
  const session = await sessionForEnrolment(tx, tenant, studentCampusId, input.sessionId, now);
  return session.ok ? armForEnrolment(tx, tenant, studentCampusId, input.classArmId) : session;
}

const enrolmentRow = (tx: Tx, id: string) => tx.studentEnrollment.findUniqueOrThrow({ where: { id }, include: ENROLMENT_INCLUDE });

/// Enrols a student INSIDE the caller's transaction. Assumes the student was read through the caller's visibility and is
/// live. Same rules as `enrolStudent`; callers wrap in `rollingBack` (a lost race is refused by throwing).
async function enrolWithin(
  tx: Tx,
  tenant: TenantCtx,
  actorUserId: string,
  student: { id: string; campusId: string | null },
  input: { sessionId: string; classArmId: string },
  now: Date,
): Promise<PeopleResult<{ enrolment: EnrolmentView; reenrolled: boolean }>> {
  const { tenantId } = tenant;
  const studentId = student.id;
  const arm = await placeFor(tx, tenant, student.campusId, input, now);
  if (!arm.ok) return arm;
  await lockStudent(tx, tenantId, studentId);
  // An expelled pupil is not placed again by enrolling them: the way back is Reinstate, under Standing (task 0028).
  await tx.$queryRaw`SELECT "id" FROM "StudentRecord" WHERE "tenantId" = ${tenantId} AND "id" = ${studentId} FOR UPDATE`; // the row an expulsion changes
  const held = await tx.studentRecord.findUniqueOrThrow({ where: { id: studentId }, select: { standing: true, standingUntil: true } });
  if (studentStandingNow(held, dayOf(now)) === "EXPELLED") return refuse("EXPELLED");
  const existing = await tx.studentEnrollment.findFirst({
    where: { tenantId, studentId, sessionId: input.sessionId },
    include: ENROLMENT_INCLUDE,
  });
  // A WITHDRAWN place, or one that an undone roll CANCELLED (task 0040), is brought back to life; any other is a place the pupil already has.
  const revivable = existing && (existing.status === "WITHDRAWN" || existing.status === "CANCELLED");
  if (existing && !revivable) {
    return refuse("ALREADY_ENROLLED", {
      classArmId: existing.classArmId,
      armName: existing.classArm.name,
      className: existing.classArm.classGroup.name,
    });
  }
  if (existing) {
    // A withdrawn student coming back into the same session: the row (one per student per session) is reactivated, not duplicated.
    const done = await tx.studentEnrollment.updateMany({
      where: { id: existing.id, tenantId, status: { in: ["WITHDRAWN", "CANCELLED"] } },
      data: { status: "ACTIVE", classArmId: arm.arm.id },
    });
    if (done.count !== 1) return refuseAndRollBack("WRONG_STATE");
    await auditPeople(
      tx,
      tenantId,
      actorUserId,
      "StudentEnrollment",
      "ENROLMENT_REACTIVATED",
      existing.id,
      { status: existing.status, classArmId: existing.classArmId },
      { status: "ACTIVE", classArmId: arm.arm.id, studentId, sessionId: input.sessionId },
    );
    return { ok: true as const, enrolment: toEnrolment(await enrolmentRow(tx, existing.id)), reenrolled: true };
  }
  const created = await tx.studentEnrollment.create({
    data: { tenantId, studentId, sessionId: input.sessionId, classArmId: arm.arm.id },
    include: ENROLMENT_INCLUDE,
  });
  await auditPeople(tx, tenantId, actorUserId, "StudentEnrollment", "ENROLMENT_CREATED", created.id, undefined, {
    studentId,
    sessionId: input.sessionId,
    classArmId: arm.arm.id,
  });
  return { ok: true as const, enrolment: toEnrolment(created), reenrolled: false };
}

export async function enrolStudent(
  tenant: TenantCtx,
  actorUserId: string,
  studentId: string,
  input: { sessionId: string; classArmId: string },
  now: Date = new Date(),
): Promise<PeopleResult<{ enrolment: EnrolmentView; reenrolled: boolean }>> {
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const student = await findStudent(tx, tenant, studentId);
      if (!student) return refuse("NOT_FOUND");
      if (student.archivedAt) return refuse("ARCHIVED");
      return enrolWithin(tx, tenant, actorUserId, student, input, now);
    }),
  );
}

/// Moves an ACTIVE enrolment to another arm inside the same session (an edit, audited with before/after).
export async function moveEnrolment(
  tenant: TenantCtx,
  actorUserId: string,
  studentId: string,
  enrolmentId: string,
  input: { classArmId: string },
  now: Date = new Date(),
): Promise<PeopleResult<{ enrolment: EnrolmentView; changed: boolean }>> {
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const student = await findStudent(tx, tenant, studentId);
      if (!student) return refuse("NOT_FOUND");
      const current = await tx.studentEnrollment.findFirst({ where: { id: enrolmentId, tenantId, studentId }, include: ENROLMENT_INCLUDE });
      if (!current) return refuse("NOT_FOUND");
      if (student.archivedAt) return refuse("ARCHIVED");
      if (current.status !== "ACTIVE") return refuse("WRONG_STATE");
      const session = await sessionForEnrolment(tx, tenant, student.campusId, current.sessionId, now);
      if (!session.ok) return session;
      const arm = await armForEnrolment(tx, tenant, student.campusId, input.classArmId);
      if (!arm.ok) return arm;
      if (arm.arm.id === current.classArmId) return { ok: true as const, enrolment: toEnrolment(current), changed: false };
      await lockStudent(tx, tenantId, studentId);
      const done = await tx.studentEnrollment.updateMany({
        where: { id: enrolmentId, tenantId, status: "ACTIVE" },
        data: { classArmId: arm.arm.id },
      });
      if (done.count !== 1) return refuseAndRollBack("WRONG_STATE");
      await auditPeople(
        tx,
        tenantId,
        actorUserId,
        "StudentEnrollment",
        "ENROLMENT_MOVED",
        enrolmentId,
        { classArmId: current.classArmId },
        {
          classArmId: arm.arm.id,
          studentId,
          sessionId: current.sessionId,
        },
      );
      return { ok: true as const, enrolment: toEnrolment(await enrolmentRow(tx, enrolmentId)), changed: true };
    }),
  );
}

/// Withdraws an ACTIVE enrolment with a typed reason (5–300 characters), which goes into the audit entry.
export async function withdrawEnrolment(
  tenant: TenantCtx,
  actorUserId: string,
  studentId: string,
  enrolmentId: string,
  input: { reason: unknown },
): Promise<PeopleResult<{ enrolment: EnrolmentView }>> {
  const reason = cleanReason(input.reason);
  if (!reason) return invalid("reason");
  const { tenantId } = tenant;
  return rollingBack(() =>
    tenant.run(async (tx) => {
      const student = await findStudent(tx, tenant, studentId);
      if (!student) return refuse("NOT_FOUND");
      const current = await tx.studentEnrollment.findFirst({
        where: { id: enrolmentId, tenantId, studentId },
        select: { id: true, status: true, classArmId: true, sessionId: true },
      });
      if (!current) return refuse("NOT_FOUND");
      if (current.status !== "ACTIVE") return refuse("WRONG_STATE");
      await lockStudent(tx, tenantId, studentId);
      const done = await tx.studentEnrollment.updateMany({
        where: { id: enrolmentId, tenantId, status: "ACTIVE" },
        data: { status: "WITHDRAWN" },
      });
      if (done.count !== 1) return refuseAndRollBack("WRONG_STATE");
      await auditPeople(
        tx,
        tenantId,
        actorUserId,
        "StudentEnrollment",
        "ENROLMENT_WITHDRAWN",
        enrolmentId,
        { status: "ACTIVE" },
        { status: "WITHDRAWN", studentId, sessionId: current.sessionId, classArmId: current.classArmId },
        reason,
      );
      return { ok: true as const, enrolment: toEnrolment(await enrolmentRow(tx, enrolmentId)) };
    }),
  );
}
