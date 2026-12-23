import "../support/env";
import { test, expect } from "@playwright/test";
import { AnnouncementStatus, EnrollmentStatus, GuardianLinkStatus, Role, StandingState } from "@prisma/client";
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

// Whose notices reach a member, over real HTTP (task 0092). The campuses and classes come from the school's own records (a pupil's record and
// enrolment, a guardian's approved links, a teacher's assignments), not only from the membership, which an invitation may leave without a campus.

const SAAS = { baseUrl: SAAS_URL };
let a: TestTenant;
let north: string;
let south: string;
let sessionId: string;
let counter = 0;
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${++counter}`;
const arm: Record<string, string> = {};
const users: Record<string, TestUser> = {};
const cookie: Record<string, string> = {};
const notice: Record<string, string> = {};

const base = () => `/api/v1/schools/${a.code}/announcements`;
const as = (who: string, extra: object = {}) => ({ ...SAAS, cookie: cookie[who], ...extra });

async function member(who: string, role: Role, campusId: string | null = null) {
  const user = await createUser({ name: who });
  await addMembership(user.id, a.id, role, campusId);
  users[who] = user;
  return user;
}

async function pupil(armKey: string, extra: { userId?: string; standing?: StandingState } = {}) {
  const record = await db.studentRecord.create({
    data: {
      tenantId: a.id,
      firstName: uniq("Pupil"),
      lastName: "Audience",
      dateOfBirth: new Date("2013-03-03"),
      admissionNo: uniq("AU/"),
      ...extra,
    },
  });
  await db.studentEnrollment.create({
    data: { tenantId: a.id, sessionId, classArmId: arm[armKey], studentId: record.id, status: EnrollmentStatus.ACTIVE },
  });
  return record;
}

async function parentOf(who: string, children: { studentId: string; status?: GuardianLinkStatus }[]) {
  const user = await member(who, Role.PARENT);
  const guardian = await db.guardianRecord.create({
    data: { tenantId: a.id, userId: user.id, firstName: who, lastName: "Audience" },
  });
  for (const child of children) {
    await db.guardianLink.create({
      data: {
        tenantId: a.id,
        guardianId: guardian.id,
        studentId: child.studentId,
        relationship: "GUARDIAN",
        isPrimary: false,
        status: child.status ?? GuardianLinkStatus.APPROVED,
      },
    });
  }
}

async function teacher(who: string) {
  const user = await member(who, Role.TEACHING_STAFF);
  return db.staffRecord.create({
    data: { tenantId: a.id, userId: user.id, category: "TEACHING", firstName: who, lastName: "Audience" },
  });
}

/// A notice written straight to the database (the administrator is its author unless `data` says otherwise).
async function seedNotice(key: string, data: Record<string, unknown> = {}) {
  const row = await db.announcement.create({
    data: {
      tenantId: a.id,
      title: key,
      body: `The notice called ${key}.`,
      authorUserId: users.admin.id,
      publishedAt: new Date("2020-01-10T00:00:00.000Z"),
      ...data,
    },
  });
  notice[key] = row.id;
  return row;
}

/// The keys of the seeded notices the member is shown, sorted.
async function shown(who: string): Promise<string[]> {
  const res = await api(`${base()}?pageSize=100`, as(who));
  expect(res.status).toBe(200);
  const ids = new Set((res.json.data.items as { id: string }[]).map((item) => item.id));
  return Object.keys(notice)
    .filter((key) => ids.has(notice[key]))
    .sort();
}

const sorted = (...keys: string[]) => keys.sort();

test.beforeAll(async () => {
  await seedInstance();
  a = await createTenant({ name: "Notice Audience School", campuses: ["North", "South"] });
  [north, south] = [a.campuses[0].id, a.campuses[1].id];
  sessionId = (
    await db.academicSession.create({
      data: { tenantId: a.id, label: "2047", startDate: new Date("2047-09-01"), endDate: new Date("2048-07-01"), status: "ACTIVE" },
    })
  ).id;
  const northGroup = await db.classGroup.create({ data: { tenantId: a.id, campusId: north, name: "North JSS 1", sortOrder: 1 } });
  const southGroup = await db.classGroup.create({ data: { tenantId: a.id, campusId: south, name: "South JSS 1", sortOrder: 2 } });
  const mkArm = async (key: string, classGroupId: string, name: string) =>
    (arm[key] = (await db.classArm.create({ data: { tenantId: a.id, classGroupId, name } })).id);
  await mkArm("a", northGroup.id, "A");
  await mkArm("b", southGroup.id, "B");
  await mkArm("c", northGroup.id, "C");

  await member("admin", Role.ADMIN);
  await member("campusAdmin", Role.CAMPUS_ADMIN, north);

  const student = await member("student", Role.STUDENT);
  await pupil("a", { userId: student.id });
  const leaver = await member("leaver", Role.STUDENT);
  const left = await pupil("a", { userId: leaver.id });
  await db.studentEnrollment.updateMany({ where: { studentId: left.id }, data: { status: EnrollmentStatus.WITHDRAWN } });

  const [childA, childB] = [await pupil("a"), await pupil("b")];
  await parentOf("parent", [{ studentId: childA.id }, { studentId: childB.id }]);
  const expelled = await pupil("b", { standing: StandingState.EXPELLED });
  await parentOf("parentOfOne", [
    { studentId: childA.id },
    { studentId: childB.id, status: GuardianLinkStatus.PENDING },
    { studentId: expelled.id },
  ]);

  const subject = await db.subject.create({ data: { tenantId: a.id, name: "Mathematics", code: "MTHAUD" } });
  const assigned = await teacher("assigned");
  await db.staffSubjectAssignment.create({
    data: { tenantId: a.id, staffRecordId: assigned.id, subjectId: subject.id, classArmId: arm.a },
  });
  const timetabled = await teacher("timetabled");
  await db.timetableSlot.create({
    data: {
      tenantId: a.id,
      staffRecordId: timetabled.id,
      subjectId: subject.id,
      classArmId: arm.a,
      dayOfWeek: 1,
      startTime: "08:00",
      endTime: "08:45",
    },
  });
  await teacher("unassigned");

  await seedNotice("whole");
  await seedNotice("north", { campusId: north });
  await seedNotice("south", { campusId: south });
  await seedNotice("armA", { classArmId: arm.a });
  await seedNotice("northArmA", { campusId: north, classArmId: arm.a });
  await seedNotice("armB", { classArmId: arm.b });
  await seedNotice("armC", { classArmId: arm.c });
  await seedNotice("pupilsOfA", { classArmId: arm.a, targetRoles: [Role.STUDENT] });
  await seedNotice("parentsOfA", { classArmId: arm.a, targetRoles: [Role.PARENT] });
  await seedNotice("draft", { status: AnnouncementStatus.DRAFT });
  await seedNotice("expired", { expiresAt: new Date("2020-02-01T00:00:00.000Z") });

  for (const [who, user] of Object.entries(users)) {
    const res = await loginAs(user, SAAS);
    expect(res.status, who).toBe(200);
    cookie[who] = cookieHeader(res.token!);
  }
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test.describe("who is shown what", () => {
  test("a pupil with no campus of their own gets the notices of the class they are enrolled in and of its campus", async () => {
    expect(await shown("student")).toEqual(sorted("whole", "north", "armA", "northArmA", "pupilsOfA"));
  });

  test("a withdrawn enrolment no longer brings the class or its campus", async () => {
    expect(await shown("leaver")).toEqual(["whole"]);
  });

  test("a parent gets the notices of each child's class and campus, but not those addressed to pupils", async () => {
    expect(await shown("parent")).toEqual(sorted("whole", "north", "south", "armA", "northArmA", "armB", "parentsOfA"));
  });

  test("a child whose link is not approved, or who was expelled, brings nothing", async () => {
    expect(await shown("parentOfOne")).toEqual(sorted("whole", "north", "armA", "northArmA", "parentsOfA"));
  });

  test("a teacher gets the classes they are assigned to teach or are timetabled for; one with neither does not", async () => {
    const theirs = sorted("whole", "north", "armA", "northArmA");
    expect(await shown("assigned")).toEqual(theirs);
    expect(await shown("timetabled")).toEqual(theirs);
    expect(await shown("unassigned")).toEqual(["whole"]);
  });

  test("an administrator is shown every notice", async () => {
    expect(await shown("admin")).toEqual(Object.keys(notice).sort());
  });

  test("one notice by its id: inside the audience it opens; outside it, or a draft or expired one, reads like an unknown id", async () => {
    expect((await api(`${base()}/${notice.armA}`, as("student"))).status).toBe(200);
    const unknown = await api(`${base()}/no-such-notice`, as("student"));
    expect(unknown.status).toBe(404);
    for (const [who, key] of [
      ["student", "armB"],
      ["student", "south"],
      ["student", "draft"],
      ["student", "expired"],
      ["student", "parentsOfA"],
      ["leaver", "armA"],
      ["unassigned", "armA"],
    ]) {
      const res = await api(`${base()}/${notice[key]}`, as(who));
      expect(res.status, `${who} ${key}`).toBe(404);
      expect(res.json.error, `${who} ${key}`).toEqual(unknown.json.error);
    }
  });
});

test.describe("changing a notice", () => {
  test("a teacher who is not its author: one they cannot read is not found, one they can read is forbidden", async () => {
    const unknown = await api(`${base()}/no-such-notice`, as("assigned", { method: "PATCH", body: { title: "x" } }));
    expect(unknown.status).toBe(404);
    for (const key of ["draft", "armB"]) {
      const patched = await api(`${base()}/${notice[key]}`, as("assigned", { method: "PATCH", body: { title: "Taken over" } }));
      expect(patched.status, key).toBe(404);
      expect(patched.json.error, key).toEqual(unknown.json.error);
      expect((await api(`${base()}/${notice[key]}`, as("assigned", { method: "DELETE" }))).status, key).toBe(404);
      expect((await db.announcement.findUniqueOrThrow({ where: { id: notice[key] } })).title).toBe(key);
    }
    expect((await api(`${base()}/${notice.whole}`, as("assigned", { method: "PATCH", body: { title: "Taken over" } }))).status).toBe(403);
    expect((await api(`${base()}/${notice.whole}`, as("assigned", { method: "DELETE" }))).status).toBe(403);
  });

  test("a campus administrator: a school-wide notice they can read is forbidden, one they cannot is not found", async () => {
    const patch = (id: string) => api(`${base()}/${id}`, as("campusAdmin", { method: "PATCH", body: { title: "Renamed" } }));
    expect((await patch(notice.whole)).status).toBe(403);
    const unknown = await patch("no-such-notice");
    for (const key of ["draft", "pupilsOfA", "armA", "south"]) {
      const res = await patch(notice[key]);
      expect(res.status, key).toBe(404);
      expect(res.json.error, key).toEqual(unknown.json.error);
    }
  });
});

test.describe("dates", () => {
  const write = (body: Record<string, unknown>) =>
    api(base(), as("admin", { method: "POST", body: { title: uniq("Dated "), body: "A dated notice.", ...body } }));
  const change = (id: string, body: object) => api(`${base()}/${id}`, as("admin", { method: "PATCH", body }));

  test("an expiry day counts whole: a notice that expires today is still shown today", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await write({ expiresAt: today });
    expect(res.status).toBe(201);
    expect(res.json.data.expiresAt).toBe(`${today}T23:59:59.999Z`);
    const list = await api(`${base()}?pageSize=100`, as("student"));
    expect((list.json.data.items as { id: string }[]).map((item) => item.id)).toContain(res.json.data.id);
  });

  test("a day that does not exist, or an expiry before the publication, is refused when writing and when changing", async () => {
    const made = await write({ publishedAt: "2030-01-10", expiresAt: "2030-01-10" });
    expect(made.status).toBe(201);
    const early = await write({ publishedAt: "2030-01-10", expiresAt: "2030-01-09" });
    expect(early.status).toBe(400);
    expect(early.json.error.message).toBe("The expiry cannot be before the publication.");
    const impossible = await write({ expiresAt: "2030-02-30" });
    expect(impossible.status).toBe(400);
    expect(impossible.json.error.details[0]).toMatchObject({ path: "body.expiresAt", message: "Use a real date, written YYYY-MM-DD." });

    const id = made.json.data.id as string;
    expect((await change(id, { expiresAt: "2030-01-09" })).status).toBe(400);
    expect((await change(id, { publishedAt: "2030-01-11" })).status).toBe(400);
    expect((await db.announcement.findUniqueOrThrow({ where: { id } })).expiresAt?.toISOString()).toBe("2030-01-10T23:59:59.999Z");
    const cleared = await change(id, { expiresAt: null });
    expect(cleared.status).toBe(200);
    expect(cleared.json.data.expiresAt).toBeNull();
  });
});

test.describe("a campus and a class", () => {
  const write = (body: Record<string, unknown>) =>
    api(base(), as("admin", { method: "POST", body: { title: uniq("Placed "), body: "A placed notice.", ...body } }));
  const change = (id: string, body: object) => api(`${base()}/${id}`, as("admin", { method: "PATCH", body }));

  test("a notice cannot name a campus and a class of another campus, when writing or changing it", async () => {
    const crossed = await write({ campusId: south, classArmId: arm.a });
    expect(crossed.status).toBe(400);
    expect(crossed.json.error.message).toBe("That class is at another campus than the one chosen.");

    const made = await write({ campusId: north, classArmId: arm.a, status: AnnouncementStatus.DRAFT });
    expect(made.status).toBe(201);
    const id = made.json.data.id as string;
    expect((await change(id, { classArmId: arm.b })).status).toBe(400);
    expect((await change(id, { campusId: south })).status).toBe(400);
    expect((await db.announcement.findUniqueOrThrow({ where: { id } })).classArmId).toBe(arm.a);
    expect((await change(id, { campusId: south, classArmId: arm.b })).status).toBe(200);
    await db.announcement.delete({ where: { id } });
  });
});
