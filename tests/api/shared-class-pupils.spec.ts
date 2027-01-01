import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import {
  Role,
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
import { pdfPages } from "../support/pdf";

// A class of the whole school has pupils of several campuses (task 0098, the maintainer's decision of 2026-12-24): a teacher bound to a campus is shown that campus's pupils and those of none, on the
// roll, the marks sheet, its file to fill in, the class list and the class's report cards, and may save for no other. A teacher bound to no campus, and the administrator, have the whole class.

const SAAS = { baseUrl: SAAS_URL };
let a: TestTenant;
let armId: string;
let periodId: string;
let subjectId: string;
let counter = 0;
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${++counter}`;
const today = new Date().toISOString().slice(0, 10);
const users: Record<string, TestUser> = {};
const cookie: Record<string, string> = {};
const pupils: Record<string, string> = {};
const EVERYONE = ["Nora", "Sade", "Wale"];
const THEIRS: Record<string, string[]> = {
  northTeacher: ["Nora", "Wale"],
  southTeacher: ["Sade", "Wale"],
  wideTeacher: EVERYONE,
  admin: EVERYONE,
};

const as = (who: string, extra: object = {}) => ({ ...SAAS, cookie: cookie[who], ...extra });
const school = () => `/api/v1/schools/${a.code}`;
const roll = () => `${school()}/academics/arms/${armId}/attendance`;
const results = (path: string, withSubject = false) =>
  `${school()}/academics/results/${path}?${new URLSearchParams({ periodId, classArmId: armId, ...(withSubject ? { subjectId } : {}) })}`;
const named = (ids: string[]) => ids.map((id) => Object.keys(pupils).find((name) => pupils[name] === id) ?? id).sort();

test.beforeAll(async () => {
  await seedInstance();
  a = await createTenant({ name: "Shared Class School", campuses: ["North", "South"] });
  const [north, south] = a.campuses.map((campus) => campus.id);
  const session = await db.academicSession.create({
    data: { tenantId: a.id, label: "Shared year", startDate: new Date("2020-01-01"), endDate: new Date("2099-12-31"), status: "ACTIVE" },
  });
  periodId = (
    await db.academicPeriod.create({
      data: {
        tenantId: a.id,
        sessionId: session.id,
        kind: "TERM",
        ordinal: 1,
        label: "First Term",
        startDate: new Date("2020-01-01"),
        endDate: new Date("2099-12-31"),
        isCurrent: true,
      },
    })
  ).id;
  const group = await db.classGroup.create({ data: { tenantId: a.id, name: "JSS 1", sortOrder: 1 } });
  armId = (await db.classArm.create({ data: { tenantId: a.id, classGroupId: group.id, name: "A" } })).id;
  subjectId = (await db.subject.create({ data: { tenantId: a.id, name: "Mathematics", code: "MTHSHA" } })).id;
  await db.subjectOffering.create({ data: { tenantId: a.id, classGroupId: group.id, subjectId } });

  for (const [firstName, campusId] of [
    ["Nora", north],
    ["Sade", south],
    ["Wale", null],
  ] as const) {
    const record = await db.studentRecord.create({
      data: { tenantId: a.id, campusId, firstName, lastName: "Shared", dateOfBirth: new Date("2013-03-03"), admissionNo: uniq("SH/") },
    });
    await db.studentEnrollment.create({ data: { tenantId: a.id, sessionId: session.id, classArmId: armId, studentId: record.id } });
    pupils[firstName] = record.id;
  }

  users.admin = await createUser({ name: "admin" });
  await addMembership(users.admin.id, a.id, Role.ADMIN);
  for (const [who, campusId] of [
    ["northTeacher", north],
    ["southTeacher", south],
    ["wideTeacher", null],
  ] as const) {
    users[who] = await createUser({ name: who });
    await addMembership(users[who].id, a.id, Role.TEACHING_STAFF, campusId);
    const staff = await db.staffRecord.create({
      data: { tenantId: a.id, campusId, userId: users[who].id, category: "TEACHING", firstName: who, lastName: "Shared" },
    });
    await db.staffSubjectAssignment.create({ data: { tenantId: a.id, staffRecordId: staff.id, subjectId, classArmId: armId } });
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

for (const who of ["northTeacher", "southTeacher", "wideTeacher", "admin"]) {
  test.describe(who, () => {
    test("reads the roll, the marks sheet and the class list of the same pupils", async () => {
      const day = await api(`${roll()}?date=${today}`, as(who));
      expect(day.status, day.text).toBe(200);
      expect(named((day.json.data.students as { studentId: string }[]).map((row) => row.studentId))).toEqual(THEIRS[who]);

      const sheet = await api(results("sheet", true), as(who));
      expect(sheet.status, sheet.text).toBe(200);
      expect(named((sheet.json.data.rows as { studentId: string }[]).map((row) => row.studentId))).toEqual(THEIRS[who]);

      const list = await api(results("roster"), as(who));
      expect(list.status, list.text).toBe(200);
      expect(named((list.json.data.rows as { studentId: string }[]).map((row) => row.studentId))).toEqual(THEIRS[who]);
    });

    test("downloads the marks file and the report cards of those pupils, and no others are named in them", async () => {
      const file = await api(results("import-template", true), as(who));
      expect(file.status, file.text.slice(0, 200)).toBe(200);
      const cards = await api(results("report-cards/pdf"), as(who));
      expect(cards.status, cards.text.slice(0, 200)).toBe(200);
      const pages = pdfPages(cards.bytes);
      expect(pages).toHaveLength(THEIRS[who].length);
      for (const name of EVERYONE) {
        expect(file.text.includes(name), `${name} in the marks file`).toBe(THEIRS[who].includes(name));
        expect(
          pages.some((page) => page.includes(name)),
          `${name} in the report cards`,
        ).toBe(THEIRS[who].includes(name));
      }
    });
  });
}

test.describe("saving", () => {
  const present = (...names: string[]) => names.map((name) => ({ studentId: pupils[name], status: "PRESENT" }));
  const save = (who: string, ...names: string[]) =>
    api(roll(), as(who, { method: "POST", body: { date: today, records: present(...names) } }));
  const marked = async () =>
    named((await db.attendanceRecord.findMany({ where: { tenantId: a.id }, select: { studentId: true } })).map((row) => row.studentId));

  test("a roll naming a pupil of another campus is refused whole, like one naming a stranger; their own is saved", async () => {
    const refused = await save("northTeacher", "Nora", "Sade");
    expect(refused.status, refused.text).toBe(400);
    const stranger = await api(
      roll(),
      as("northTeacher", { method: "POST", body: { date: today, records: [{ studentId: "no-one", status: "PRESENT" }] } }),
    );
    expect([stranger.status, stranger.json.error.code, stranger.json.error.message]).toEqual([
      400,
      refused.json.error.code,
      refused.json.error.message,
    ]);
    expect(await marked()).toEqual([]);

    expect((await save("northTeacher", "Nora", "Wale")).status).toBe(200);
    expect(await marked()).toEqual(["Nora", "Wale"]);
    expect((await save("southTeacher", "Sade")).status).toBe(200);
    expect((await save("wideTeacher", ...EVERYONE)).status).toBe(200);
    expect((await save("admin", ...EVERYONE)).status).toBe(200);
    expect(await marked()).toEqual(EVERYONE);
  });

  test("marks for a pupil of another campus are refused, as they were, and their own are saved", async () => {
    const record = (who: string, name: string) =>
      api(
        `${school()}/academics/results`,
        as(who, { method: "POST", body: { periodId, subjectId, results: [{ studentId: pupils[name], score: 61 }] } }),
      );
    expect((await record("northTeacher", "Sade")).status).toBe(404);
    expect((await record("northTeacher", "Nora")).status).toBeLessThan(300);
    expect(await db.result.findMany({ where: { tenantId: a.id }, select: { studentId: true } })).toEqual([{ studentId: pupils.Nora }]);
  });
});
