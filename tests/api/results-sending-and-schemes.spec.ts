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

// Task 0091 over real HTTP: whose drafts a person may send for review, what a save of one figure leaves of the parts, and a scheme that marks
// depend on (not archived from under them; an archived one can be brought back).

const SAAS = { baseUrl: SAAS_URL };
let counter = 0;
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${++counter}`;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const users: Record<string, TestUser> = {};
const cookie: Record<string, string> = {};
const as = (who: string, extra: object = {}) => ({ ...SAAS, cookie: cookie[who], ...extra });
const schools: TestTenant[] = [];

async function member(who: string, school: TestTenant, role: Role) {
  const user = await createUser({ name: who });
  await addMembership(user.id, school.id, role);
  users[who] = user;
  const res = await loginAs(user, SAAS);
  expect(res.status).toBe(200);
  cookie[who] = cookieHeader(res.token!);
  return user;
}

/// A school with a running term, one class of two pupils and Mathematics offered to it.
async function classroom(name: string) {
  const school = await createTenant({ name });
  schools.push(school);
  const tenantId = school.id;
  const session = await db.academicSession.create({
    data: { tenantId, label: "2050/2051", startDate: day("2050-09-01"), endDate: day("2051-07-20"), status: "ACTIVE" },
  });
  const period = await db.academicPeriod.create({
    data: {
      tenantId,
      sessionId: session.id,
      kind: "TERM",
      ordinal: 1,
      label: "First Term",
      startDate: day("2050-09-01"),
      endDate: day("2050-12-15"),
      isCurrent: true,
    },
  });
  const group = await db.classGroup.create({ data: { tenantId, name: "Form 2", sortOrder: 1 } });
  const arm = await db.classArm.create({ data: { tenantId, classGroupId: group.id, name: "A" } });
  const subject = await db.subject.create({ data: { tenantId, name: "Mathematics" } });
  await db.subjectOffering.create({ data: { tenantId, classGroupId: group.id, subjectId: subject.id } });
  const pupils: string[] = [];
  for (const firstName of ["Ada", "Bayo"]) {
    const pupil = await db.studentRecord.create({
      data: { tenantId, firstName, lastName: "Marks", dateOfBirth: day("2038-01-01"), admissionNo: uniq("MK/") },
    });
    await db.studentEnrollment.create({ data: { tenantId, studentId: pupil.id, sessionId: session.id, classArmId: arm.id } });
    pupils.push(pupil.id);
  }
  const results = `/api/v1/schools/${school.code}/academics/results`;
  const save = (who: string, entry: Record<string, unknown>) =>
    api(results, as(who, { method: "POST", body: { periodId: period.id, subjectId: subject.id, results: [entry] } }));
  type Row = { studentId: string; result: { id: string; submittable: boolean; enteredBy: string | null } | null };
  const sheet = async (who: string) => {
    const query = new URLSearchParams({ periodId: period.id, classArmId: arm.id, subjectId: subject.id });
    const res = await api(`${results}/sheet?${query}`, as(who));
    expect(res.status, res.text).toBe(200);
    const rows = res.json.data.rows as Row[];
    return pupils.map((id) => rows.find((row) => row.studentId === id)!.result);
  };
  const send = (who: string, resultIds: string[]) =>
    api(`${results}/transition`, as(who, { method: "POST", body: { resultIds, toStatus: "SUBMITTED" } }));
  return { school, group, arm, subject, period, pupils, save, sheet, send };
}
type Classroom = Awaited<ReturnType<typeof classroom>>;

let sending: Classroom;
let schemed: Classroom;

test.beforeAll(async () => {
  await seedInstance();
  sending = await classroom("Sending Marks School");
  schemed = await classroom("Schemes In Use School");
  await member("admin", sending.school, Role.ADMIN);
  await member("schemeAdmin", schemed.school, Role.ADMIN);
  await member("schemeTeacher", schemed.school, Role.TEACHING_STAFF);
  for (const who of ["tola", "bisi"]) {
    const user = await member(who, sending.school, Role.TEACHING_STAFF);
    const staff = await db.staffRecord.create({
      data: {
        tenantId: sending.school.id,
        userId: user.id,
        category: "TEACHING",
        firstName: who === "tola" ? "Tola" : "Bisi",
        lastName: "Marker",
      },
    });
    await db.staffSubjectAssignment.create({
      data: { tenantId: sending.school.id, staffRecordId: staff.id, subjectId: sending.subject.id, classArmId: sending.arm.id },
    });
  }
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test.describe("sending marks for review", () => {
  test("each person is told which drafts they may send, and who entered the others", async () => {
    const [ada, bayo] = sending.pupils;
    expect((await sending.save("tola", { studentId: ada, score: 55 })).status).toBe(200);
    expect((await sending.save("bisi", { studentId: bayo, score: 61 })).status).toBe(200);

    const [own, colleagues] = await sending.sheet("tola");
    expect(own).toMatchObject({ submittable: true, enteredBy: null });
    expect(colleagues).toMatchObject({ submittable: false, enteredBy: "Bisi Marker" });
    expect(await sending.sheet("admin")).toEqual([
      expect.objectContaining({ submittable: true, enteredBy: "Tola Marker" }),
      expect.objectContaining({ submittable: true, enteredBy: "Bisi Marker" }),
    ]);

    // The sheet says what the status change does: a batch with a colleague's mark moves nothing.
    expect((await sending.send("tola", [own!.id, colleagues!.id])).status).toBe(403);
    expect(await db.result.count({ where: { id: { in: [own!.id, colleagues!.id] }, status: "DRAFT" } })).toBe(2);
    expect((await sending.send("tola", [own!.id])).status).toBe(200);
    expect((await sending.sheet("tola"))[0]).toMatchObject({ submittable: false, enteredBy: null });
  });

  test("a mark that was sent back says why on the sheet, until it is sent again", async () => {
    const ada = sending.pupils[0];
    await sending.save("tola", { studentId: ada, score: 55 }); // refused when the test before has already sent it
    const mark = await db.result.findFirstOrThrow({ where: { tenantId: sending.school.id, studentId: ada } });
    await db.result.update({ where: { id: mark.id }, data: { status: "SUBMITTED" } });
    const shown = async () => (await sending.sheet("tola"))[0] as unknown as { returnedBecause: string | null };

    const back = await api(
      `/api/v1/schools/${sending.school.code}/academics/results/transition`,
      as("admin", { method: "POST", body: { resultIds: [mark.id], toStatus: "DRAFT", reason: "The exam score is missing" } }),
    );
    expect(back.status, back.text).toBe(200);
    expect(await shown()).toMatchObject({ returnedBecause: "The exam score is missing" });
    expect((await sending.send("tola", [mark.id])).status).toBe(200);
    expect(await shown()).toMatchObject({ returnedBecause: null });
  });

  test("a mark saved again as one figure keeps no parts of the earlier save", async () => {
    const bayo = sending.pupils[1];
    const parts = [
      { name: "CA", score: 30, maxScore: 40 },
      { name: "Exam", score: 45, maxScore: 60 },
    ];
    expect((await sending.save("bisi", { studentId: bayo, maxScore: 100, components: parts })).status).toBe(200);
    const where = { tenantId: sending.school.id, studentId: bayo };
    expect((await db.result.findFirstOrThrow({ where })).componentScores).toEqual(parts);
    expect((await sending.save("bisi", { studentId: bayo, score: 55 })).status).toBe(200);
    const after = await db.result.findFirstOrThrow({ where });
    expect(Number(after.score)).toBe(55);
    expect(after.componentScores).toBeNull();
  });
});

test.describe("a scheme that marks depend on", () => {
  const schemes = (path = "") => `/api/v1/schools/${schemed.school.code}/academics/assessment-schemes${path}`;
  const make = async (extra: object = {}) => {
    const res = await api(
      schemes(),
      as("schemeAdmin", {
        method: "POST",
        body: { name: uniq("Scheme "), examMax: 60, components: [{ name: "CA 1", maxScore: 40 }], ...extra },
      }),
    );
    expect(res.status, res.text).toBe(201);
    return res.json.data.assessmentScheme.id as string;
  };
  const post = (who: string, path: string) => api(schemes(path), as(who, { method: "POST" }));
  const archivedAt = async (id: string) => (await db.assessmentScheme.findUniqueOrThrow({ where: { id } })).archivedAt;

  test("it is not archived while a class has marks built from it", async () => {
    const id = await make();
    const saved = await schemed.save("schemeAdmin", {
      studentId: schemed.pupils[0],
      components: [
        { name: "CA 1", score: 30, maxScore: 40 },
        { name: "Exam", score: 45, maxScore: 60 },
      ],
    });
    expect(saved.status, saved.text).toBe(200);
    const res = await post("schemeAdmin", `/${id}/archive`);
    expect(res.status, res.text).toBe(409);
    expect(res.json.error.code).toBe("SCHEME_IN_USE");
    expect(res.json.error.message).toContain("This scheme is in use: Form 2 has 1 mark in 2050/2051, and would be left with no scheme.");
    expect(await archivedAt(id)).toBeNull();
    expect(await db.auditLog.count({ where: { tenantId: schemed.school.id, action: "ASSESSMENT_SCHEME_ARCHIVED" } })).toBe(0);
  });

  test("an archived one can be brought back, once, unless another has taken its place", async () => {
    const group = await db.classGroup.create({ data: { tenantId: schemed.school.id, name: "Form 3", sortOrder: 2 } });
    const id = await make({ classGroupId: group.id });
    expect((await post("schemeAdmin", `/${id}/archive`)).status).toBe(200);
    expect((await post("schemeTeacher", `/${id}/restore`)).status).toBe(403);
    expect((await post("schemeAdmin", "/no-such-scheme/restore")).status).toBe(404);

    const back = await post("schemeAdmin", `/${id}/restore`);
    expect(back.status, back.text).toBe(200);
    expect(back.json.data.changed).toBe(true);
    expect(await archivedAt(id)).toBeNull();
    expect((await post("schemeAdmin", `/${id}/restore`)).json.data.changed).toBe(false);
    expect(await db.auditLog.count({ where: { tenantId: schemed.school.id, action: "ASSESSMENT_SCHEME_RESTORED" } })).toBe(1);

    expect((await post("schemeAdmin", `/${id}/archive`)).status).toBe(200);
    await make({ classGroupId: group.id });
    const refused = await post("schemeAdmin", `/${id}/restore`);
    expect(refused.status).toBe(409);
    expect(refused.json.error.code).toBe("SCOPE_TAKEN");
    expect(await archivedAt(id)).not.toBeNull();
  });
});
