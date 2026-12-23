import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import { Role, addMembership, createTenant, createUser, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { api, cookieHeader, loginAs } from "../support/http";

// A closed school year is read-only for marks, and of two status changes made at the same moment one takes hold. Over real HTTP.

const SAAS = { baseUrl: SAAS_URL };
let school: TestTenant;
let admin: string;
let subjectId: string;
let openPeriod: string;
let closedPeriod: string;
let duePeriod: string;
const students: string[] = [];
const route = (path = "") => `/api/v1/schools/${school.code}/academics/results${path}`;
const post = (url: string, body: object) => api(url, { ...SAAS, cookie: admin, method: "POST", body });

/// A session with one term. A second ACTIVE one needs a campus of its own: a school has one active session per scope.
async function term(
  label: string,
  status: "ACTIVE" | "CLOSED",
  extra: { campusId?: string; closeAt?: Date; closeRequestedById?: string } = {},
) {
  const session = await db.academicSession.create({
    data: { tenantId: school.id, label, startDate: new Date("2030-09-01"), endDate: new Date("2031-07-01"), status, ...extra },
  });
  const period = await db.academicPeriod.create({
    data: {
      tenantId: school.id,
      sessionId: session.id,
      kind: "TERM",
      ordinal: 1,
      label: "First term",
      startDate: new Date("2030-09-02"),
      endDate: new Date("2030-12-15"),
    },
  });
  return period.id;
}

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Closed Year School" });
  const user = await createUser({ name: "Closed Year Admin" });
  await addMembership(user.id, school.id, Role.ADMIN);
  const res = await loginAs(user, SAAS);
  expect(res.status).toBe(200);
  admin = cookieHeader(res.token!);
  subjectId = (await db.subject.create({ data: { tenantId: school.id, name: "Algebra" } })).id;
  const campus = await db.campus.create({ data: { tenantId: school.id, name: "North" } });
  openPeriod = await term("2030/2031", "ACTIVE");
  closedPeriod = await term("2029/2030", "CLOSED");
  duePeriod = await term("2028/2029", "ACTIVE", {
    campusId: campus.id,
    closeAt: new Date(Date.now() - 60_000),
    closeRequestedById: user.id,
  });
  for (let i = 0; i < 10; i++) {
    const student = await db.studentRecord.create({
      data: {
        tenantId: school.id,
        firstName: "Pupil",
        lastName: `Number ${i}`,
        dateOfBirth: new Date("2015-01-01"),
        admissionNo: `CY/${Date.now().toString(36)}/${i}`,
      },
    });
    students.push(student.id);
  }
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test("marks are not saved into a year that is closed, or whose scheduled close has passed", async () => {
  const save = (periodId: string) => post(route(), { periodId, subjectId, results: [{ studentId: students[0], score: 50 }] });
  for (const periodId of [closedPeriod, duePeriod]) {
    const res = await save(periodId);
    expect(res.status, res.text).toBe(409);
    expect(res.json.error.message).toBe("That session is closed or archived, so its marks can no longer be changed.");
    expect(await db.result.count({ where: { tenantId: school.id, periodId } })).toBe(0);
  }
  expect((await save(openPeriod)).status).toBeLessThan(300); // control
});

test("of two approvals of one mark at the same moment, one approves and the other is told", async () => {
  const marks = [];
  for (const studentId of students.slice(1))
    marks.push(
      await db.result.create({
        data: { tenantId: school.id, studentId, subjectId, periodId: openPeriod, score: 60, status: "SUBMITTED" },
      }),
    );
  const approve = (id: string) => post(route("/transition"), { resultIds: [id], toStatus: "APPROVED" });
  const answers = await Promise.all(marks.map((mark) => Promise.all([approve(mark.id), approve(mark.id)])));
  for (const [index, pair] of answers.entries()) {
    expect(pair.map((res) => res.status).sort(), pair.map((res) => res.text).join(" | ")).toEqual([200, 400]);
    expect(await db.resultAudit.count({ where: { tenantId: school.id, resultId: marks[index].id } })).toBe(1);
  }
});
