import crypto from "node:crypto";
import type { Relationship } from "@prisma/client";
import type { Tx } from "@/lib/tenant/for-tenant";
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import { currentPlaces, openSessions } from "@/lib/academics/current-session";
import { fromIsoDate } from "@/lib/academics/rules";
import { csvCell, parseCsv } from "@/lib/people/csv";
import {
  checkBirthDate,
  cleanAdmissionNo,
  cleanEmail,
  cleanOptional,
  cleanOptionalName,
  cleanPersonName,
  cleanPhone,
  duplicateKey,
  RELATIONSHIPS,
} from "@/lib/people/rules";
import {
  auditPeople,
  auditPeopleTogether,
  refuse,
  refuseAndRollBack,
  rollingBack,
  type PeopleAuditEntry,
  type PeopleResult,
} from "@/lib/people/results";
import {
  admissionYear,
  generateAdmissionNos,
  lockStudents,
  placeFor,
  registerFor,
  studentWhere,
  STUDENT_ORDER,
  type StudentFilters,
} from "@/lib/people/students";

// Importing and exporting students as CSV (plan "Build design — Phase 1.2", decision P8).
//
// IMPORT is ALL OR NOTHING in ONE transaction under the school's student lock (two imports queue): every row is checked, every problem is reported, and if
// there is one — or if this is a dry run — the transaction is rolled back and nothing is written. A dry run runs the very same code as the real thing; the
// real one re-validates everything, because a dry run proves nothing to the server. Re-running a file is safe: a row that is already in the register (same
// admission number, name and birthday; or, with no number, a live student with that name and birthday) is SKIPPED and reported, never duplicated.
// Campus, class, arm and session are looked up BY NAME inside this school — never by id.
//
// It goes in three steps, so that a file of a thousand pupils takes a few dozen statements and not some thirty for each pupil (task 0106): every row is read, the file is compared with the
// register and with itself in memory, and everybody is saved together. The transaction is short, so the school's other work does not wait for it, however far away the database is.
//
// EXPORT is the same filter as the student list, administrators only, capped, audited, with every cell neutralised against spreadsheet formulas (csv.ts).

type TenantCtx = TenantAuthContext["tenant"];

export const IMPORT_MAX_BYTES = 1024 * 1024;
export const IMPORT_MAX_ROWS = 1000;
export const IMPORT_MAX_CELL = 200;
export const EXPORT_MAX_ROWS = 10_000;
/// How many created/skipped rows the report lists in full (every ERROR row is always listed); the counts are always exact.
const REPORT_OK_ROWS = 100;

export const IMPORT_COLUMNS = [
  "first_name",
  "last_name",
  "middle_name",
  "date_of_birth",
  "admission_no",
  "campus",
  "class",
  "arm",
  "session",
  "guardian_name",
  "guardian_phone",
  "guardian_email",
  "relationship",
] as const;
type Column = (typeof IMPORT_COLUMNS)[number];
const REQUIRED: readonly Column[] = ["first_name", "last_name", "date_of_birth"];

export type ImportProblem = { column: Column | null; message: string };
export type ImportRow = {
  row: number;
  status: "created" | "skipped" | "error";
  name: string;
  admissionNo: string | null;
  note: string | null;
  problems: ImportProblem[];
};
export type ImportReport = {
  dryRun: boolean;
  /// True only when this was a real run with no problems: the students exist now.
  committed: boolean;
  counts: { rows: number; created: number; skipped: number; errors: number };
  headerProblems: string[];
  rows: ImportRow[];
  /// SHA-256 of the file as received — what the audit entry records instead of its content.
  fileHash: string;
};

/// Carries the finished report out of the transaction that must roll back.
class ImportRollback extends Error {
  constructor(readonly report: ImportReport) {
    super("import rolled back");
  }
}

const collapse = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();

type Lookups = {
  campuses: { id: string; name: string }[];
  groups: { id: string; name: string; campusId: string | null }[];
  arms: { id: string; name: string; classGroupId: string }[];
  sessions: { id: string; label: string; campusId: string | null }[];
  /// Set for a CAMPUS_ADMIN: every row belongs to THIS campus (a blank campus cell means it; naming another is a row error).
  onlyCampusId?: string;
};

/// Candidates of a scoped thing (class group, session) that a student on `campusId` may use: school-wide ones, or their own campus's.
const fits = <T extends { campusId: string | null }>(items: T[], campusId: string | null) =>
  items.filter((item) => item.campusId === null || item.campusId === campusId);

type Parsed = {
  firstName: string;
  middleName: string | null;
  lastName: string;
  dateOfBirth: string;
  admissionNo: string | null;
  campusId: string | null;
  place: { sessionId: string; classArmId: string } | null;
  guardian: { firstName: string; lastName: string; phone: string | null; email: string | null; relationship: Relationship } | null;
};

/// Reads one data row into clean values, or the problems with it. Pure given the lookups: no writes.
function readRow(
  cells: Record<Column, string>,
  lookups: Lookups,
  now: Date,
): { ok: true; value: Parsed } | { ok: false; problems: ImportProblem[] } {
  const problems: ImportProblem[] = [];
  const bad = (column: Column, message: string) => problems.push({ column, message });

  const firstName = cleanPersonName(cells.first_name);
  if (!firstName) bad("first_name", "Give a first name of 1 to 80 characters.");
  const lastName = cleanPersonName(cells.last_name);
  if (!lastName) bad("last_name", "Give a last name of 1 to 80 characters.");
  const middleName = cleanOptionalName(cells.middle_name);
  if (middleName === undefined) bad("middle_name", "A middle name is 1 to 80 characters, or leave it empty.");
  const birth = checkBirthDate(cells.date_of_birth, now);
  if (birth) bad("date_of_birth", "Write the date of birth as YYYY-MM-DD: a real day from 1900 up to today.");

  let admissionNo: string | null = null;
  if (cells.admission_no !== "") {
    admissionNo = cleanAdmissionNo(cells.admission_no);
    if (!admissionNo) bad("admission_no", "An admission number is 1 to 30 letters, digits, / - or . and starts with a letter or digit.");
  }

  let campusId: string | null = lookups.onlyCampusId ?? null;
  if (cells.campus !== "") {
    const found = lookups.campuses.filter((campus) => collapse(campus.name) === collapse(cells.campus));
    if (found.length === 1 && lookups.onlyCampusId && found[0].id !== lookups.onlyCampusId)
      bad("campus", "You can only import students of your own campus.");
    else if (found.length === 1) campusId = found[0].id;
    else
      bad(
        "campus",
        found.length === 0 ? `No campus called "${cells.campus}" in this school.` : `More than one campus is called "${cells.campus}".`,
      );
  }

  let place: Parsed["place"] = null;
  const placeCells = [cells.class, cells.arm, cells.session];
  if (placeCells.some((cell) => cell !== "")) {
    if (placeCells.some((cell) => cell === "")) {
      for (const column of ["class", "arm", "session"] as const)
        if (cells[column] === "") bad(column, "To enrol a student give the class, the arm and the session together.");
    } else {
      const groups = fits(lookups.groups, campusId).filter((group) => collapse(group.name) === collapse(cells.class));
      const sessions = fits(lookups.sessions, campusId).filter((session) => collapse(session.label) === collapse(cells.session));
      if (groups.length !== 1)
        bad(
          "class",
          groups.length === 0
            ? `No class called "${cells.class}" fits this student.`
            : `More than one class called "${cells.class}" fits this student.`,
        );
      if (sessions.length !== 1)
        bad(
          "session",
          sessions.length === 0
            ? `No session called "${cells.session}" fits this student.`
            : `More than one session called "${cells.session}" fits this student.`,
        );
      if (groups.length === 1) {
        const arms = lookups.arms.filter((arm) => arm.classGroupId === groups[0].id && collapse(arm.name) === collapse(cells.arm));
        if (arms.length !== 1) bad("arm", `Class "${cells.class}" has no arm called "${cells.arm}".`);
        else if (sessions.length === 1) place = { sessionId: sessions[0].id, classArmId: arms[0].id };
      }
    }
  }

  let guardian: Parsed["guardian"] = null;
  const guardianCells = [cells.guardian_name, cells.guardian_phone, cells.guardian_email, cells.relationship];
  if (guardianCells.some((cell) => cell !== "")) {
    const tokens = cells.guardian_name.split(/\s+/).filter(Boolean);
    const relationship = RELATIONSHIPS.find((name) => name === cells.relationship.trim().toUpperCase());
    if (tokens.length < 2) bad("guardian_name", "Give the guardian's first and last name.");
    const phone = cleanOptional(cells.guardian_phone, cleanPhone);
    if (phone === undefined) bad("guardian_phone", "A phone number has 7 to 20 digits, spaces, + - or brackets.");
    const email = cleanOptional(cells.guardian_email, cleanEmail);
    if (email === undefined) bad("guardian_email", "Give a valid email address.");
    if (!relationship) bad("relationship", "Write mother, father, guardian or other.");
    const first = cleanPersonName(tokens.slice(0, -1).join(" "));
    const last = cleanPersonName(tokens[tokens.length - 1] ?? "");
    if (tokens.length >= 2 && (!first || !last)) bad("guardian_name", "A guardian's first and last names are each 1 to 80 characters.");
    if (first && last && phone !== undefined && email !== undefined && relationship)
      guardian = { firstName: first, lastName: last, phone, email, relationship };
  }

  if (problems.length > 0 || !firstName || !lastName || middleName === undefined) return { ok: false, problems };
  return { ok: true, value: { firstName, middleName, lastName, dateOfBirth: cells.date_of_birth, admissionNo, campusId, place, guardian } };
}

const REFUSAL_TEXT: Record<string, ImportProblem> = {
  POSSIBLE_DUPLICATE: { column: "first_name", message: "A student with this name and date of birth already exists." },
  ADMISSION_NUMBER_TAKEN: { column: "admission_no", message: "That admission number belongs to another student." },
  INVALID_SESSION: { column: "session", message: "This session does not fit the student's campus." },
  SESSION_CLOSED: { column: "session", message: "That session is closed or archived." },
  EXPELLED: { column: "class", message: "This pupil was expelled; reinstate them first." },
  INVALID_ARM: { column: "arm", message: "This class does not fit the student's campus." },
  ALREADY_ENROLLED: { column: "class", message: "Already enrolled in a class for that session." },
};

export type ImportInput = { csv: string; dryRun: boolean; allowDuplicate?: boolean };

export async function importStudents(
  tenant: TenantCtx,
  actorUserId: string,
  input: ImportInput,
  now: Date = new Date(),
): Promise<PeopleResult<{ report: ImportReport }>> {
  const bytes = Buffer.byteLength(input.csv, "utf8");
  if (bytes > IMPORT_MAX_BYTES) return refuse("TOO_LARGE", { bytes, max: IMPORT_MAX_BYTES });
  const fileHash = crypto.createHash("sha256").update(input.csv).digest("hex");
  const empty = (headerProblems: string[]): ImportReport => ({
    dryRun: input.dryRun,
    committed: false,
    counts: { rows: 0, created: 0, skipped: 0, errors: 0 },
    headerProblems,
    rows: [],
    fileHash,
  });

  const parsed = parseCsv(input.csv);
  if (!parsed.ok) return { ok: true, report: empty([`Line ${parsed.line}: ${parsed.message}`]) };
  const [header = [], ...dataRows] = parsed.rows;
  if (dataRows.length > IMPORT_MAX_ROWS) return refuse("TOO_MANY_ROWS", { rows: dataRows.length, max: IMPORT_MAX_ROWS });

  const headerProblems: string[] = [];
  const names = header.map((name) => name.trim().toLowerCase());
  const known = new Set<string>(IMPORT_COLUMNS);
  for (const name of names)
    if (!known.has(name)) headerProblems.push(`Unknown column "${name}". The columns are: ${IMPORT_COLUMNS.join(", ")}.`);
  for (const name of new Set(names))
    if (names.filter((x) => x === name).length > 1) headerProblems.push(`The column "${name}" appears more than once.`);
  for (const column of REQUIRED) if (!names.includes(column)) headerProblems.push(`The column "${column}" is missing.`);
  if (headerProblems.length === 0 && dataRows.length === 0) headerProblems.push("The file has no students in it.");
  if (headerProblems.length > 0) return { ok: true, report: empty(headerProblems) };

  const { tenantId } = tenant;
  try {
    const result = await rollingBack(() =>
      tenant.run(async (tx): Promise<PeopleResult<{ report: ImportReport }>> => {
        await lockStudents(tx, tenantId);
        const lookups = await loadLookups(tx, tenantId);
        if (tenant.role === "CAMPUS_ADMIN" && tenant.campusId) lookups.onlyCampusId = tenant.campusId;
        const read = readRows(names as Column[], dataRows, lookups, now);
        const { rows, pupils } = await compareWithRegister(tx, tenant, read, Boolean(input.allowDuplicate), now);

        const count = (status: ImportRow["status"]) => rows.filter((row) => row.status === status).length;
        const counts = { rows: rows.length, created: count("created"), skipped: count("skipped"), errors: count("error") };
        const shown = [
          ...rows.filter((r) => r.status === "error"),
          ...rows.filter((r) => r.status !== "error").slice(0, REPORT_OK_ROWS),
        ].sort((x, y) => x.row - y.row);
        const report: ImportReport = { dryRun: input.dryRun, committed: false, counts, headerProblems: [], rows: shown, fileHash };

        if (counts.errors === 0) await savePupils(tx, tenantId, actorUserId, pupils);
        if (input.dryRun || counts.errors > 0) throw new ImportRollback(report);
        await auditPeople(tx, tenantId, actorUserId, "StudentRecord", "STUDENTS_IMPORTED", fileHash.slice(0, 32), undefined, {
          rows: counts.rows,
          created: counts.created,
          skipped: counts.skipped,
          fileHash,
        });
        return { ok: true as const, report: { ...report, committed: true } };
      }),
    );
    return result as PeopleResult<{ report: ImportReport }>;
  } catch (error) {
    if (error instanceof ImportRollback) return { ok: true, report: error.report };
    throw error;
  }
}

/// A row of the file: what it says, or what is wrong with it.
type ReadRow = { row: number; name: string; typedNo: string | null } & (
  { ok: true; value: Parsed } | { ok: false; problems: ImportProblem[] }
);

/// Step 1. Every row that holds anything, read. No database work.
function readRows(names: Column[], dataRows: string[][], lookups: Lookups, now: Date): ReadRow[] {
  return dataRows.flatMap((cellsRaw, index): ReadRow[] => {
    if (cellsRaw.every((cell) => cell.trim() === "")) return []; // a row of nothing but commas
    const record = Object.fromEntries(IMPORT_COLUMNS.map((column) => [column, ""])) as Record<Column, string>;
    const problems: ImportProblem[] = [];
    if (cellsRaw.length !== names.length) {
      problems.push({ column: null, message: `Expected ${names.length} values but found ${cellsRaw.length}.` });
    } else {
      names.forEach((name, i) => {
        const cell = cellsRaw[i].trim();
        if (cell.length > IMPORT_MAX_CELL) problems.push({ column: name, message: `Too long: at most ${IMPORT_MAX_CELL} characters.` });
        record[name] = cell;
      });
    }
    const about = {
      row: index + 2, // the header is row 1, as in a spreadsheet
      name: `${record.first_name} ${record.last_name}`.trim(),
      typedNo: record.admission_no || null,
    };
    return [{ ...about, ...(problems.length > 0 ? { ok: false as const, problems } : readRow(record, lookups, now)) }];
  });
}

/// Somebody a row is compared with: a student of the register, or the pupil of an earlier row (whose number may still have to be generated).
type Known = { person: string; admissionNo: string | null };
/// A pupil the file adds to the register. `twin` is the student with the same name and birthday they are added in spite of (`allowDuplicate`).
type NewPupil = Known & { value: Parsed; twin?: Known };

/// Step 2. Which rows are new pupils, which are in the register already (re-running a file must not duplicate anyone), and what is wrong with the others. New pupils without a number get theirs.
async function compareWithRegister(
  tx: Tx,
  tenant: TenantCtx,
  read: ReadRow[],
  allowDuplicate: boolean,
  now: Date,
): Promise<{ rows: ImportRow[]; pupils: NewPupil[] }> {
  const { tenantId } = tenant;
  const values = read.flatMap((row) => (row.ok ? [row.value] : []));
  const typedNos = values.flatMap((value) => (value.admissionNo ? [value.admissionNo.toLowerCase()] : []));
  const register = await registerFor(
    tx,
    tenantId,
    typedNos,
    values.map((value) => value.dateOfBirth),
  );
  const known = (row: { firstName: string; lastName: string; dateOfBirth: string; admissionNo: string | null }): Known => ({
    person: duplicateKey(row.firstName, row.lastName, row.dateOfBirth),
    admissionNo: row.admissionNo,
  });
  const byNumber = new Map(register.holders.map((row) => [row.admissionNo.toLowerCase(), known(row)]));
  const byPerson = new Map(register.sameBirthday.map(known).map((student) => [student.person, student]));

  const places = new Map<string, ImportProblem | null>();
  /// What is wrong with the place a row asks for, if anything: asked once for each campus, session and arm.
  const placeProblem = async ({ campusId, place }: Parsed): Promise<ImportProblem | null> => {
    if (!place) return null;
    const key = `${campusId ?? ""}|${place.sessionId}|${place.classArmId}`;
    if (!places.has(key)) {
      const fit = await placeFor(tx, tenant, campusId, place, now);
      places.set(key, fit.ok ? null : (REFUSAL_TEXT[fit.reason] ?? { column: "class", message: "The student could not be enrolled." }));
    }
    return places.get(key)!;
  };

  const pupils: NewPupil[] = [];
  /// The report's rows, made once every number is known: a skipped row names the number of the student it repeats.
  const report: (() => ImportRow)[] = [];
  for (const row of read) {
    const { name } = row;
    const fail = (problems: ImportProblem[]) =>
      report.push(() => ({ row: row.row, status: "error", name, admissionNo: row.typedNo, note: null, problems }));
    const skip = (who: Known, note: () => string) =>
      report.push(() => ({ row: row.row, status: "skipped", name, admissionNo: who.admissionNo, note: note(), problems: [] }));
    if (!row.ok) {
      fail(row.problems);
      continue;
    }
    const { value } = row;
    const { person, admissionNo } = known(value);
    const holder = admissionNo ? byNumber.get(admissionNo.toLowerCase()) : undefined;
    const twin = byPerson.get(person);
    if (holder?.person === person) {
      skip(holder, () => "Already in the register; nothing changed.");
      continue;
    }
    if (holder) {
      fail([REFUSAL_TEXT.ADMISSION_NUMBER_TAKEN]);
      continue;
    }
    if (twin && !admissionNo) {
      skip(twin, () => `Already in the register as ${twin.admissionNo}; nothing changed.`);
      continue;
    }
    if (twin && !allowDuplicate) {
      fail([REFUSAL_TEXT.POSSIBLE_DUPLICATE]);
      continue;
    }

    const pupil: NewPupil = { person, admissionNo, value, twin };
    pupils.push(pupil);
    if (admissionNo) byNumber.set(admissionNo.toLowerCase(), pupil);
    if (!twin) byPerson.set(person, pupil);
    const problem = await placeProblem(value);
    if (problem) fail([problem]);
    else report.push(() => ({ row: row.row, status: "created", name, admissionNo: pupil.admissionNo, note: null, problems: [] }));
  }

  await giveNumbers(
    tx,
    tenantId,
    pupils.filter((pupil) => !pupil.admissionNo),
    new Set(typedNos),
    now,
  );
  return { rows: report.map((row) => row()), pupils };
}

/// Gives each of these pupils the next free number of their year, in the order of the file. A number the file itself types is never given to somebody else.
async function giveNumbers(tx: Tx, tenantId: string, pupils: NewPupil[], typed: ReadonlySet<string>, now: Date): Promise<void> {
  const years = new Map<string | null, number>();
  const byYear = new Map<number, NewPupil[]>();
  for (const pupil of pupils) {
    const { campusId } = pupil.value;
    const year = years.get(campusId) ?? (await admissionYear(tx, tenantId, campusId, now));
    years.set(campusId, year);
    byYear.set(year, [...(byYear.get(year) ?? []), pupil]);
  }
  for (const [year, waiting] of byYear) {
    const numbers = await generateAdmissionNos(tx, tenantId, year, waiting.length, typed);
    // The search has already advanced the counter, so running out rolls the transaction back.
    if (!numbers) return refuseAndRollBack("ADMISSION_NUMBER_EXHAUSTED");
    waiting.forEach((pupil, i) => (pupil.admissionNo = numbers[i]));
  }
}

const guardianKey = (guardian: { firstName: string; lastName: string; phone: string | null; email: string | null }) =>
  `${collapse(`${guardian.firstName} ${guardian.lastName}`)}|${guardian.phone ?? ""}|${guardian.email ?? ""}`;

/// Step 3. Saves the pupils with their places, guardians and audit rows: one statement for each kind of row. Nobody else can know of these pupils yet, so what enrolling or linking is
/// checked for on a student who exists already (an expulsion, a place in the session, another primary contact) cannot be the case here.
async function savePupils(tx: Tx, tenantId: string, actorUserId: string, pupils: NewPupil[]): Promise<void> {
  if (pupils.length === 0) return;
  const students = await tx.studentRecord.createManyAndReturn({
    data: pupils.map(({ value, admissionNo }) => ({
      tenantId,
      campusId: value.campusId,
      firstName: value.firstName,
      middleName: value.middleName,
      lastName: value.lastName,
      dateOfBirth: fromIsoDate(value.dateOfBirth),
      admissionNo: admissionNo!,
    })),
    select: { id: true, admissionNo: true },
  });
  const idByNumber = new Map(students.map((student) => [student.admissionNo, student.id]));
  const studentId = (pupil: NewPupil) => idByNumber.get(pupil.admissionNo!)!;

  const placed = pupils.flatMap((pupil) => (pupil.value.place ? [{ studentId: studentId(pupil), ...pupil.value.place }] : []));
  const enrolments = await tx.studentEnrollment.createManyAndReturn({
    data: placed.map((place) => ({ tenantId, ...place })),
    select: { id: true, studentId: true, sessionId: true, classArmId: true },
  });

  // Brothers and sisters in one file share one guardian record: the first of them brings it.
  const brought = new Map<string, { studentId: string; guardian: NonNullable<Parsed["guardian"]> }>();
  const linked = pupils.flatMap((pupil) => (pupil.value.guardian ? [{ studentId: studentId(pupil), guardian: pupil.value.guardian }] : []));
  for (const link of linked) if (!brought.has(guardianKey(link.guardian))) brought.set(guardianKey(link.guardian), link);
  const guardians = await tx.guardianRecord.createManyAndReturn({
    data: [...brought.values()].map(({ guardian: { firstName, lastName, phone, email } }) => ({
      tenantId,
      firstName,
      lastName,
      phone,
      email,
    })),
    select: { id: true, firstName: true, lastName: true, phone: true, email: true },
  });
  const guardianIds = new Map(guardians.map((guardian) => [guardianKey(guardian), guardian.id]));
  const links = await tx.guardianLink.createManyAndReturn({
    data: linked.map((link) => ({
      tenantId,
      studentId: link.studentId,
      guardianId: guardianIds.get(guardianKey(link.guardian))!,
      relationship: link.guardian.relationship,
      isPrimary: true, // the first guardian of a pupil is their primary contact
      status: "APPROVED" as const,
      approvedById: actorUserId,
    })),
    select: { id: true, studentId: true, guardianId: true, relationship: true, isPrimary: true },
  });

  const entry = (targetType: string, action: string, targetId: string, afterValue: PeopleAuditEntry["afterValue"]) => ({
    targetType,
    action,
    targetId,
    afterValue,
  });
  await auditPeopleTogether(tx, tenantId, actorUserId, [
    ...pupils.map((pupil) =>
      entry("StudentRecord", "STUDENT_CREATED", studentId(pupil), {
        admissionNo: pupil.admissionNo,
        campusId: pupil.value.campusId,
        generated: pupil.value.admissionNo === null,
        ...(pupil.twin ? { duplicateOverridden: true, existingAdmissionNo: pupil.twin.admissionNo } : {}),
      }),
    ),
    ...enrolments.map(({ id, ...place }) => entry("StudentEnrollment", "ENROLMENT_CREATED", id, place)),
    ...[...brought].map(([key, first]) =>
      entry("GuardianRecord", "GUARDIAN_CREATED", guardianIds.get(key)!, { studentId: first.studentId }),
    ),
    ...links.map(({ id, ...link }) => entry("GuardianLink", "GUARDIAN_LINKED", id, link)),
  ]);
}

async function loadLookups(tx: Tx, tenantId: string): Promise<Lookups> {
  const [campuses, groups, arms, sessions] = await Promise.all([
    tx.campus.findMany({ where: { tenantId }, select: { id: true, name: true } }),
    tx.classGroup.findMany({ where: { tenantId, archivedAt: null }, select: { id: true, name: true, campusId: true } }),
    tx.classArm.findMany({
      where: { tenantId, archivedAt: null, classGroup: { archivedAt: null } },
      select: { id: true, name: true, classGroupId: true },
    }),
    tx.academicSession.findMany({ where: { tenantId, archivedAt: null }, select: { id: true, label: true, campusId: true } }),
  ]);
  return { campuses, groups, arms, sessions };
}

// --- export ----------------------------------------------------------------------------------------------------------------------

/// The students matching the list's own filters, as CSV text. Refused (`TOO_MANY_ROWS`) above 10,000 rows — narrow the filter. Audited in the same transaction
/// with WHO exported and with which filters (never the search text itself) — and how many rows. The class columns describe the enrolment in `filters.sessionId`.
export async function exportStudents(
  tenant: TenantCtx,
  actorUserId: string,
  filters: StudentFilters,
): Promise<PeopleResult<{ csv: string; count: number }>> {
  return tenant.run(async (tx) => {
    const open = filters.current ? await openSessions(tx, tenant.tenantId) : [];
    const where = studentWhere(tenant, filters, open);
    const shown = filters.current ? currentPlaces(open) : filters.sessionId ? { sessionId: filters.sessionId } : null;
    const rows = await tx.studentRecord.findMany({ where, orderBy: STUDENT_ORDER, take: EXPORT_MAX_ROWS + 1 });
    if (rows.length > EXPORT_MAX_ROWS) return refuse("TOO_MANY_ROWS", { max: EXPORT_MAX_ROWS, export: true });

    // Related rows are fetched in chunks of 1,000 ids — one query with ten thousand parents makes Postgres run out of stack ("stack depth limit exceeded"),
    // which the cap test found.
    const campusNames = new Map(
      (await tx.campus.findMany({ where: { tenantId: tenant.tenantId }, select: { id: true, name: true } })).map((c) => [c.id, c.name]),
    );
    const primaries = new Map<
      string,
      { relationship: string; guardian: { firstName: string; lastName: string; phone: string | null; email: string | null } }
    >();
    const places = new Map<string, { session: { label: string }; classArm: { name: string; classGroup: { name: string } } }>();
    for (let i = 0; i < rows.length; i += 1000) {
      const ids = rows.slice(i, i + 1000).map((row) => row.id);
      const links = await tx.guardianLink.findMany({
        where: { tenantId: tenant.tenantId, studentId: { in: ids }, isPrimary: true, status: { not: "REVOKED" } },
        include: { guardian: true },
      });
      for (const link of links) primaries.set(link.studentId, link);
      if (shown) {
        const enrolments = await tx.studentEnrollment.findMany({
          where: { tenantId: tenant.tenantId, studentId: { in: ids }, ...shown },
          include: { session: { select: { label: true } }, classArm: { select: { name: true, classGroup: { select: { name: true } } } } },
        });
        for (const enrolment of enrolments) places.set(enrolment.studentId, enrolment);
      }
    }

    // The columns are EXACTLY the import's, in the same order, so a file exported here can be imported into another school (class, arm and session are filled
    // when the export names a session; guardian columns hold the primary contact).
    const lines: (string | null)[][] = [[...IMPORT_COLUMNS]];
    for (const row of rows) {
      const enrolment = places.get(row.id);
      const primary = primaries.get(row.id);
      const cells: Record<Column, string | null> = {
        first_name: row.firstName,
        last_name: row.lastName,
        middle_name: row.middleName,
        date_of_birth: row.dateOfBirth.toISOString().slice(0, 10),
        admission_no: row.admissionNo,
        campus: row.campusId ? (campusNames.get(row.campusId) ?? null) : null,
        class: enrolment?.classArm.classGroup.name ?? null,
        arm: enrolment?.classArm.name ?? null,
        session: enrolment?.session.label ?? null,
        guardian_name: primary ? `${primary.guardian.firstName} ${primary.guardian.lastName}` : null,
        guardian_phone: primary?.guardian.phone ?? null,
        guardian_email: primary?.guardian.email ?? null,
        relationship: primary?.relationship.toLowerCase() ?? null,
      };
      lines.push(IMPORT_COLUMNS.map((column) => cells[column]));
    }
    await auditPeople(tx, tenant.tenantId, actorUserId, "StudentRecord", "STUDENTS_EXPORTED", "export", undefined, {
      count: rows.length,
      filters: {
        status: filters.status,
        campusId: filters.campusId ?? null,
        sessionId: filters.sessionId ?? null,
        classArmId: filters.classArmId ?? null,
        notEnrolled: filters.notEnrolled ?? false,
        current: filters.current ?? false,
        search: Boolean(filters.q?.trim()),
      },
    });
    return { ok: true as const, csv: lines.map((line) => line.map(csvCell).join(",")).join("\r\n") + "\r\n", count: rows.length };
  });
}
