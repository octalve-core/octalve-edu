import "../support/env";
import { test, expect } from "@playwright/test";
import { EnrollmentStatus, Role, StandingState } from "@prisma/client";
import { SAAS_URL } from "../support/env";
import {
  addMembership,
  createTenant,
  createUser,
  db,
  removeCreatedTenants,
  seedInstance,
  type TestTenant,
  type TestUser,
} from "../support/db";
import { api, cookieHeader, loginAs } from "../support/http";

// Higher-education records over real HTTP (task 0085): who reads a transcript, who registers a course, who records a grade and who sets up
// departments and courses. Another campus's pupil is the 404 an unknown id gets; a school-wide pupil is the school administrator's to change.

const SAAS = { baseUrl: SAAS_URL };
let a: TestTenant;
let north: string;
let south: string;
let departmentId: string;
let counter = 0;
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${++counter}`;
const users: Record<string, TestUser> = {};
const cookie: Record<string, string> = {};
const pupils: Record<string, string> = {};
const period: Record<string, string> = {};

const base = () => `/api/v1/schools/${a.code}/higher-ed`;
const as = (who: string, extra: object = {}) => ({ ...SAAS, cookie: cookie[who], ...extra });

async function member(who: string, role: Role, campusId: string | null = null) {
  const user = await createUser({ name: who });
  await addMembership(user.id, a.id, role, campusId);
  users[who] = user;
  return user;
}

async function pupil(key: string, campusId: string | null, extra: { userId?: string; standing?: StandingState } = {}) {
  const record = await db.studentRecord.create({
    data: {
      tenantId: a.id,
      campusId,
      firstName: uniq("Pupil"),
      lastName: key,
      dateOfBirth: new Date("2005-05-05"),
      admissionNo: uniq("HE/"),
      ...extra,
    },
  });
  pupils[key] = record.id;
  return record;
}

const course = async (code: string) =>
  (await db.course.create({ data: { tenantId: a.id, departmentId, code, title: `Course ${code}`, creditUnits: 3 } })).id;

const register = (who: string, body: { studentId: string; courseId: string; periodId: string }) =>
  api(`${base()}/registrations`, as(who, { method: "POST", body }));
const grade = (who: string, registrationId: string, score: number) =>
  api(`${base()}/registrations`, as(who, { method: "PATCH", body: { registrationId, score } }));
const transcript = (who: string, studentId: string) => api(`${base()}/transcript/${studentId}`, as(who));
const registrationRow = async (studentId: string, courseId: string, periodId: string) =>
  (await db.courseRegistration.create({ data: { tenantId: a.id, studentId, courseId, periodId, creditUnits: 3 } })).id;

test.beforeAll(async () => {
  await seedInstance();
  a = await createTenant({ name: "Higher Ed Access College", campuses: ["North", "South"] });
  [north, south] = [a.campuses[0].id, a.campuses[1].id];

  // One ACTIVE session for the whole school; each campus has a planned one of its own.
  const session = async (key: string, campusId: string | null, status: "ACTIVE" | "PLANNED") => {
    const row = await db.academicSession.create({
      data: { tenantId: a.id, campusId, label: `2048 ${key}`, startDate: new Date("2048-09-01"), endDate: new Date("2049-07-01"), status },
    });
    period[key] = (
      await db.academicPeriod.create({
        data: {
          tenantId: a.id,
          sessionId: row.id,
          kind: "SEMESTER",
          ordinal: 1,
          label: `${key} first`,
          startDate: new Date("2048-09-01"),
          endDate: new Date("2048-12-15"),
        },
      })
    ).id;
    return row.id;
  };
  const activeSession = await session("whole", null, "ACTIVE");
  await session("north", north, "PLANNED");
  await session("south", south, "PLANNED");
  departmentId = (await db.department.create({ data: { tenantId: a.id, name: "Computing", code: "CSC" } })).id;

  await member("admin", Role.ADMIN);
  await member("campusAdmin", Role.CAMPUS_ADMIN, north);
  await member("registrar", Role.NON_TEACHING_STAFF, north);
  await member("parent", Role.PARENT);
  const own = await member("student", Role.STUDENT);
  await pupil("north", north, { userId: own.id });
  const held = await member("suspended", Role.STUDENT);
  await pupil("held", north, { userId: held.id, standing: StandingState.SUSPENDED });
  await pupil("south", south);
  await pupil("wide", null);

  const group = await db.classGroup.create({ data: { tenantId: a.id, campusId: north, name: "North 100 level", sortOrder: 1 } });
  const arm = await db.classArm.create({ data: { tenantId: a.id, classGroupId: group.id, name: "A" } });
  await db.studentEnrollment.create({
    data: { tenantId: a.id, sessionId: activeSession, classArmId: arm.id, studentId: pupils.north, status: EnrollmentStatus.ACTIVE },
  });
  const subject = await db.subject.create({ data: { tenantId: a.id, name: "Computing", code: "CSCHE" } });
  for (const who of ["teacher", "unassigned"]) {
    const user = await member(who, Role.TEACHING_STAFF, north);
    const record = await db.staffRecord.create({
      data: { tenantId: a.id, campusId: north, userId: user.id, category: "TEACHING", firstName: who, lastName: "Lecturer" },
    });
    if (who === "teacher") {
      await db.staffSubjectAssignment.create({
        data: { tenantId: a.id, staffRecordId: record.id, subjectId: subject.id, classArmId: arm.id },
      });
    }
  }

  for (const [who, user] of Object.entries(users)) {
    const res = await loginAs(user, SAAS);
    expect(res.status, who).toBe(200);
    cookie[who] = cookieHeader(res.token!);
  }
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test.describe("transcripts", () => {
  test("a student reads their own record, and no other id", async () => {
    const res = await transcript("student", pupils.north);
    expect(res.status).toBe(200);
    expect(res.json.data.transcript.registrations).toEqual(expect.any(Array));
    for (const id of [pupils.south, users.student.id, "no-such-pupil"]) {
      expect((await transcript("student", id)).status, id).toBe(403);
    }
    expect((await transcript("parent", pupils.north)).status).toBe(403);
  });

  test("a campus administrator and other staff read their own campus; another campus's pupil is like an unknown id", async () => {
    for (const who of ["campusAdmin", "registrar"]) {
      expect((await transcript(who, pupils.north)).status, who).toBe(200);
      expect((await transcript(who, pupils.wide)).status, who).toBe(200);
      expect((await transcript(who, pupils.south)).status, who).toBe(404);
    }
    const unknown = await transcript("campusAdmin", "no-such-pupil");
    expect((await transcript("campusAdmin", pupils.south)).json.error).toEqual(unknown.json.error);
  });

  test("a teacher reads the pupils of a class they are assigned to; an administrator reads every pupil", async () => {
    expect((await transcript("teacher", pupils.north)).status).toBe(200);
    expect((await transcript("teacher", pupils.south)).status).toBe(404);
    expect((await transcript("unassigned", pupils.north)).status).toBe(404);
    expect((await transcript("admin", pupils.south)).status).toBe(200);
    const none = await transcript("admin", "no-such-pupil");
    expect(none.status).toBe(404);
    expect(none.json.error.message).toBe("No such student.");
  });
});

test.describe("course registration", () => {
  test("a student registers their own record only, and not while suspended", async () => {
    const courseId = await course("CSC101");
    const made = await register("student", { studentId: pupils.north, courseId, periodId: period.whole });
    expect(made.status).toBe(201);
    expect(made.json.data.registration).toMatchObject({ status: "REGISTERED", creditUnits: 3 });
    const again = await register("student", { studentId: pupils.north, courseId, periodId: period.whole });
    expect(again.status).toBe(409);
    expect(again.json.error.code).toBe("DUPLICATE");

    expect((await register("student", { studentId: pupils.wide, courseId, periodId: period.whole })).status).toBe(403);
    const held = await register("suspended", { studentId: pupils.held, courseId, periodId: period.whole });
    expect(held.status).toBe(403);
    expect(held.json.error.code).toBe("SUSPENDED");
    expect((await register("teacher", { studentId: pupils.north, courseId, periodId: period.whole })).status).toBe(403);
    expect(await db.courseRegistration.count({ where: { courseId } })).toBe(1);
  });

  test("a campus administrator registers their own campus's pupils, in a period of the pupil's calendar", async () => {
    const courseId = await course("CSC102");
    expect((await register("campusAdmin", { studentId: pupils.north, courseId, periodId: period.north })).status).toBe(201);
    expect((await register("campusAdmin", { studentId: pupils.south, courseId, periodId: period.whole })).status).toBe(404);
    expect((await register("campusAdmin", { studentId: pupils.wide, courseId, periodId: period.whole })).status).toBe(403);
    for (const who of ["campusAdmin", "admin"]) {
      const res = await register(who, { studentId: pupils.north, courseId, periodId: period.south });
      expect(res.status, who).toBe(404);
      expect(res.json.error.message, who).toBe("No such academic period.");
    }
    expect(await db.courseRegistration.count({ where: { courseId } })).toBe(1);
  });
});

test.describe("grades", () => {
  test("a grade is audited with the mark it replaced", async () => {
    const id = await registrationRow(pupils.north, await course("CSC103"), period.whole);
    const first = await grade("campusAdmin", id, 65);
    expect(first.status).toBe(200);
    expect(first.json.data.registration).toMatchObject({ status: "COMPLETED", grade: "B" });
    expect((await grade("admin", id, 72)).status).toBe(200);
    const rows = await db.auditLog.findMany({ where: { tenantId: a.id, targetId: id }, orderBy: { createdAt: "asc" } });
    expect(rows.map((row) => row.action)).toEqual(["COURSE_GRADE_RECORDED", "COURSE_GRADE_RECORDED"]);
    expect(rows[0].beforeValue).toEqual({ score: null, grade: null, gradePoint: null, status: "REGISTERED" });
    expect(rows[1].beforeValue).toEqual(rows[0].afterValue);
  });

  test("nobody else records a grade, and a refusal changes nothing", async () => {
    const courseId = await course("CSC104");
    const [southRow, wideRow, northRow] = [
      await registrationRow(pupils.south, courseId, period.whole),
      await registrationRow(pupils.wide, courseId, period.whole),
      await registrationRow(pupils.north, courseId, period.whole),
    ];
    expect((await grade("campusAdmin", southRow, 50)).status).toBe(404);
    expect((await grade("campusAdmin", "no-such-registration", 50)).status).toBe(404);
    expect((await grade("campusAdmin", wideRow, 50)).status).toBe(403);
    expect((await grade("teacher", northRow, 50)).status).toBe(403);
    expect((await grade("student", northRow, 100)).status).toBe(403);
    expect((await grade("admin", "no-such-registration", 50)).status).toBe(404);
    const ids = [southRow, wideRow, northRow];
    expect(await db.courseRegistration.count({ where: { id: { in: ids }, score: null } })).toBe(3);
    expect(await db.auditLog.count({ where: { tenantId: a.id, targetId: { in: ids } } })).toBe(0);
  });
});

test.describe("departments and courses", () => {
  test("only the school's administrator sets them up; a taken code or a wrong level is refused in words", async () => {
    const dept = (who: string, code: string) =>
      api(`${base()}/departments`, as(who, { method: "POST", body: { name: `Dept ${code}`, code } }));
    expect((await dept("campusAdmin", "PHY")).status).toBe(403);
    expect((await dept("admin", "PHY")).status).toBe(201);
    const taken = await dept("admin", "phy");
    expect(taken.status).toBe(409);
    expect(taken.json.error).toMatchObject({ code: "DUPLICATE", details: [{ path: "body.code" }] });

    const body = { departmentId, code: "CSC200", title: "Data", creditUnits: 3, level: 200, semester: 1 };
    const add = (who: string, extra: object = {}) => api(`${base()}/courses`, as(who, { method: "POST", body: { ...body, ...extra } }));
    expect((await add("campusAdmin")).status).toBe(403);
    expect((await add("admin", { level: 150 })).status).toBe(400);
    expect((await add("admin", { departmentId: "no-such-department" })).status).toBe(404);
    expect((await add("admin")).status).toBe(201);
    expect((await add("admin")).status).toBe(409);
  });
});
