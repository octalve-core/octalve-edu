import "../support/env";
import { test, expect } from "@playwright/test";
import { AnnouncementStatus, GuardianLinkStatus, Permission, Role } from "@prisma/client";
import { SAAS_URL } from "../support/env";
import { createTenant, createUser, db, removeCreatedTenants, seedInstance, type TestTenant, type TestUser } from "../support/db";
import { api, cookieHeader, loginAs } from "../support/http";

// Whom a member may address a notice to, over real HTTP (task 0097, the maintainer's decision of 2026-12-24): a teacher the classes they teach, other staff who may publish their campus, a campus
// administrator their campus, the administrator the whole school. Who may READ a notice is announcements-audience.spec.ts.
//
// The school has two campuses, North and South, and these classes: JSS 1 A (`wide`, the whole school's, with pupils of both campuses and one of none), and at one campus each `north`, `other` (also
// North), `gone` (North, archived) and `south`.

const SAAS = { baseUrl: SAAS_URL };
const YOUR_CLASSES = "Choose one of the classes you teach.";
const YOUR_CAMPUS = "You can address a notice to your own campus only.";
const NO_SUCH_CLASS = "Specified class arm does not exist.";
const OTHER_CAMPUS = "That class is at another campus than the one chosen.";

let a: TestTenant;
let sessionId: string;
let subjectId: string;
let counter = 0;
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${++counter}`;
const campus: Record<string, string> = {};
const arm: Record<string, string> = { unknown: "no-such-class" };
const users: Record<string, TestUser> = {};
const cookie: Record<string, string> = {};

const base = () => `/api/v1/schools/${a.code}/announcements`;
const as = (who: string, extra: object = {}) => ({ ...SAAS, cookie: cookie[who], ...extra });
const patch = (who: string, id: string, body: object) => api(`${base()}/${id}`, as(who, { method: "PATCH", body }));

async function member(who: string, role: Role, campusId: string | null = null, permissions: Permission[] = []) {
  const user = await createUser({ name: who });
  await db.tenantMembership.create({ data: { userId: user.id, tenantId: a.id, role, campusId, permissions } });
  users[who] = user;
  return user;
}

async function teacher(who: string, campusId: string | null, teaches: string[], permissions: Permission[] = []) {
  const user = await member(who, Role.TEACHING_STAFF, campusId, permissions);
  const staff = await db.staffRecord.create({
    data: { tenantId: a.id, campusId, userId: user.id, category: "TEACHING", firstName: who, lastName: "Reach" },
  });
  for (const key of teaches)
    await db.staffSubjectAssignment.create({ data: { tenantId: a.id, staffRecordId: staff.id, subjectId, classArmId: arm[key] } });
}

/// A pupil of a class, who signs in with a membership of no campus: what reaches them comes from the record.
async function pupil(who: string, armKey: string, campusId: string | null) {
  const user = await member(who, Role.STUDENT);
  const record = await db.studentRecord.create({
    data: {
      tenantId: a.id,
      campusId,
      userId: user.id,
      firstName: who,
      lastName: "Reach",
      dateOfBirth: new Date("2013-03-03"),
      admissionNo: uniq("RE/"),
    },
  });
  await db.studentEnrollment.create({ data: { tenantId: a.id, sessionId, classArmId: arm[armKey], studentId: record.id } });
  return record.id;
}

test.beforeAll(async () => {
  await seedInstance();
  a = await createTenant({ name: "Notice Reach School", campuses: ["North", "South"] });
  [campus.north, campus.south] = a.campuses.map((c) => c.id);
  sessionId = (
    await db.academicSession.create({
      data: { tenantId: a.id, label: "2048", startDate: new Date("2048-09-01"), endDate: new Date("2049-07-01"), status: "ACTIVE" },
    })
  ).id;
  subjectId = (await db.subject.create({ data: { tenantId: a.id, name: "Mathematics", code: "MTHREA" } })).id;
  const group = async (name: string, campusId: string | null, sortOrder: number) =>
    (await db.classGroup.create({ data: { tenantId: a.id, campusId, name, sortOrder } })).id;
  const mkArm = async (key: string, classGroupId: string, name: string, archivedAt: Date | null = null) =>
    (arm[key] = (await db.classArm.create({ data: { tenantId: a.id, classGroupId, name, archivedAt } })).id);
  await mkArm("wide", await group("JSS 1", null, 1), "A");
  const northGroup = await group("North JSS 2", campus.north, 2);
  await mkArm("north", northGroup, "N");
  await mkArm("other", northGroup, "O");
  await mkArm("gone", northGroup, "G", new Date());
  await mkArm("south", await group("South JSS 2", campus.south, 3), "S");

  await member("admin", Role.ADMIN);
  await member("northAdmin", Role.CAMPUS_ADMIN, campus.north);
  await member("southAdmin", Role.CAMPUS_ADMIN, campus.south);
  await teacher("northTeacher", campus.north, ["wide", "north", "south", "gone"]); // `south` is assigned to them, but is at a campus they do not belong to
  await teacher("wideTeacher", null, ["wide", "south"]);
  await teacher("idleTeacher", campus.north, []);
  await teacher("teacherPublisher", campus.north, [], [Permission.CAN_PUBLISH_CONTENT]);
  await member("publisher", Role.NON_TEACHING_STAFF, campus.north, [Permission.CAN_PUBLISH_CONTENT]);
  await member("headPublisher", Role.NON_TEACHING_STAFF, null, [Permission.CAN_PUBLISH_CONTENT]);
  await member("clerk", Role.NON_TEACHING_STAFF, campus.north, [Permission.CAN_MANAGE_FINANCE]);

  await pupil("northPupil", "wide", campus.north);
  await pupil("southPupil", "wide", campus.south);
  const ofNone = await pupil("pupilOfNone", "wide", null);
  const parent = await member("parentOfNone", Role.PARENT);
  const guardian = await db.guardianRecord.create({ data: { tenantId: a.id, userId: parent.id, firstName: "Parent", lastName: "Reach" } });
  await db.guardianLink.create({
    data: {
      tenantId: a.id,
      guardianId: guardian.id,
      studentId: ofNone,
      relationship: "GUARDIAN",
      isPrimary: true,
      status: GuardianLinkStatus.APPROVED,
    },
  });

  for (const [who, user] of Object.entries(users)) {
    const res = await loginAs(user, SAAS);
    expect(res.status, who).toBe(200);
    cookie[who] = cookieHeader(res.token!);
  }
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

/// Campuses and classes by their names above; a key left out is not sent, null is sent as null.
type Audience = { campus?: string | null; arm?: string | null };
const wire = ({ campus: c, arm: r }: Audience) => ({
  ...(c === undefined ? {} : { campusId: c && campus[c] }),
  ...(r === undefined ? {} : { classArmId: r && arm[r] }),
});
const write = (who: string, audience: Audience, extra: object = {}) =>
  api(base(), as(who, { method: "POST", body: { title: uniq("Reach "), body: "A notice.", ...wire(audience), ...extra } }));
const nameOf = (names: Record<string, string>, id: string | null) =>
  id === null ? null : Object.keys(names).find((key) => names[key] === id);
const stored = async (id: string) => {
  const row = await db.announcement.findUniqueOrThrow({ where: { id } });
  return { campus: nameOf(campus, row.campusId), arm: nameOf(arm, row.classArmId) };
};

test.describe("writing a notice", () => {
  // who, what they send, and either the campus it is stored with or the message of the refusal
  const cases: [string, Audience, { at: string | null } | { refused: string }][] = [
    ["northTeacher", { arm: "north" }, { at: "north" }],
    ["northTeacher", { arm: "wide" }, { at: "north" }], // a class of the whole school: their own campus's pupils in it
    ["northTeacher", { arm: "wide", campus: null }, { at: "north" }],
    ["northTeacher", { arm: "wide", campus: "north" }, { at: "north" }],
    ["northTeacher", { arm: "wide", campus: "south" }, { refused: OTHER_CAMPUS }],
    ["northTeacher", {}, { refused: YOUR_CLASSES }],
    ["northTeacher", { arm: null, campus: null }, { refused: YOUR_CLASSES }],
    ["northTeacher", { campus: "north" }, { refused: YOUR_CLASSES }],
    ["northTeacher", { arm: "other" }, { refused: YOUR_CLASSES }],
    ["northTeacher", { arm: "south" }, { refused: YOUR_CLASSES }],
    ["northTeacher", { arm: "unknown" }, { refused: YOUR_CLASSES }],
    ["northTeacher", { arm: "gone" }, { refused: NO_SUCH_CLASS }],
    ["wideTeacher", { arm: "wide" }, { at: null }],
    ["wideTeacher", { arm: "wide", campus: "north" }, { at: "north" }],
    ["wideTeacher", { arm: "south" }, { at: "south" }],
    ["wideTeacher", { arm: "south", campus: "north" }, { refused: OTHER_CAMPUS }],
    ["wideTeacher", {}, { refused: YOUR_CLASSES }],
    ["idleTeacher", {}, { refused: YOUR_CLASSES }],
    ["idleTeacher", { arm: "north" }, { refused: YOUR_CLASSES }],
    ["publisher", {}, { at: "north" }],
    ["publisher", { campus: "north" }, { at: "north" }],
    ["publisher", { arm: "north" }, { at: "north" }],
    ["publisher", { arm: "wide" }, { at: "north" }],
    ["publisher", { campus: null }, { refused: YOUR_CAMPUS }],
    ["publisher", { campus: "south" }, { refused: YOUR_CAMPUS }],
    ["publisher", { arm: "south" }, { refused: NO_SUCH_CLASS }],
    ["publisher", { arm: "unknown" }, { refused: NO_SUCH_CLASS }],
    ["teacherPublisher", {}, { at: "north" }],
    ["teacherPublisher", { arm: "other" }, { at: "north" }],
    ["teacherPublisher", { campus: null }, { refused: YOUR_CAMPUS }],
    ["headPublisher", {}, { at: null }],
    ["headPublisher", { campus: "south" }, { at: "south" }],
    ["headPublisher", { arm: "south" }, { at: null }],
    ["northAdmin", {}, { at: "north" }],
    ["northAdmin", { arm: "other" }, { at: "north" }],
    ["admin", {}, { at: null }],
    ["admin", { campus: "south", arm: "south" }, { at: "south" }],
    ["admin", { arm: "wide" }, { at: null }],
  ];
  const said = (audience: Audience) => JSON.stringify(audience).replaceAll('"', "");
  for (const [who, audience, outcome] of cases) {
    const ending = "at" in outcome ? `is stored for ${outcome.at ?? "the whole school"}` : `is refused: ${outcome.refused}`;
    test(`${who} with ${said(audience)}: it ${ending}`, async () => {
      const count = () => db.announcement.count({ where: { tenantId: a.id } });
      const before = await count();
      const res = await write(who, audience);
      if ("at" in outcome) {
        expect(res.status, res.text).toBe(201);
        expect(await stored(res.json.data.id)).toEqual({ campus: outcome.at, arm: audience.arm ?? null });
      } else {
        expect([res.status, res.json.error.code, res.json.error.message]).toEqual([400, "INVALID_AUDIENCE", outcome.refused]);
        expect(await count()).toBe(before);
      }
    });
  }

  test("a clerk who may not publish, a pupil and a parent write none", async () => {
    for (const who of ["clerk", "northPupil", "parentOfNone"]) expect((await write(who, { arm: "wide" })).status, who).toBe(403);
  });
});

test.describe("who gets a teacher's notice to a class of the whole school", () => {
  const readers = ["northPupil", "southPupil", "pupilOfNone", "parentOfNone", "northAdmin", "southAdmin", "publisher"];
  const reads = async (id: string) => {
    const got: string[] = [];
    for (const who of readers) if ((await api(`${base()}/${id}`, as(who))).status === 200) got.push(who);
    return got;
  };

  test("a teacher bound to a campus: that campus's pupils of the class and those of no campus, whom the teacher's roll names, and its administrator, who manages it", async () => {
    const id = (await write("northTeacher", { arm: "wide" })).json.data.id as string;
    expect(await reads(id)).toEqual(["northPupil", "pupilOfNone", "parentOfNone", "northAdmin"]);
    const listed = await api(`${base()}?pageSize=100`, as("pupilOfNone"));
    expect((listed.json.data.items as { id: string }[]).map((item) => item.id)).toContain(id); // the list and the single read agree
    expect((await patch("southAdmin", id, { title: "Not theirs" })).status).toBe(404);
    expect((await patch("northAdmin", id, { status: AnnouncementStatus.ARCHIVED })).status).toBe(200);
  });

  test("a teacher bound to none: every pupil of the class", async () => {
    const id = (await write("wideTeacher", { arm: "wide" })).json.data.id as string;
    expect(await reads(id)).toEqual(["northPupil", "southPupil", "pupilOfNone", "parentOfNone"]);
  });
});

test.describe("changing a notice", () => {
  /// A notice of the teacher's from before this rule: to the whole school, unless `data` says otherwise.
  const older = async (who: string, data: Record<string, unknown> = {}) =>
    (
      await db.announcement.create({
        data: {
          tenantId: a.id,
          title: uniq("Older "),
          body: "From before.",
          authorUserId: users[who].id,
          publishedAt: new Date("2026-01-10T00:00:00.000Z"),
          ...data,
        },
      })
    ).id;
  const refused = async (who: string, id: string, body: object, message: string) => {
    const before = await db.announcement.findUniqueOrThrow({ where: { id } });
    const res = await patch(who, id, body);
    expect([res.status, res.json.error?.message], JSON.stringify(body)).toEqual([400, message]);
    expect(await db.announcement.findUniqueOrThrow({ where: { id } })).toEqual(before);
  };
  const accepted = async (who: string, id: string, body: object) => {
    const res = await patch(who, id, body);
    expect(res.status, `${JSON.stringify(body)}: ${res.text}`).toBe(200);
  };

  test("an older notice to the whole school keeps its audience while its words are put right, also when the same audience is sent again", async () => {
    const id = await older("northTeacher", { targetRoles: [Role.PARENT, Role.STUDENT] });
    await accepted("northTeacher", id, { title: "Put right", body: "Better words.", isPinned: true });
    await accepted("northTeacher", id, { title: "Again", campusId: null, classArmId: null, targetRoles: [Role.STUDENT, Role.PARENT] });
    expect(await stored(id)).toEqual({ campus: null, arm: null });
  });

  test("its audience cannot be changed to anything but a class they teach", async () => {
    const id = await older("northTeacher");
    await refused("northTeacher", id, { targetRoles: [Role.PARENT] }, YOUR_CLASSES);
    await refused("northTeacher", id, { campusId: campus.north }, YOUR_CLASSES);
    await refused("northTeacher", id, { classArmId: arm.other }, YOUR_CLASSES);
    await accepted("northTeacher", id, { classArmId: arm.wide });
    expect(await stored(id)).toEqual({ campus: "north", arm: "wide" });
    await refused("northTeacher", id, { classArmId: null }, YOUR_CLASSES); // and not back to the whole school
  });

  test("moved to another class, it takes that class's campus", async () => {
    const id = (await write("wideTeacher", { arm: "south" })).json.data.id as string;
    expect(await stored(id)).toEqual({ campus: "south", arm: "south" });
    await accepted("wideTeacher", id, { classArmId: arm.wide });
    expect(await stored(id)).toEqual({ campus: null, arm: "wide" });
  });

  test("one that is not out cannot be sent out to more than they reach: a draft, an archived one, one that is over", async () => {
    const past = new Date("2026-02-01T23:59:59.999Z");
    const cases: [string, Record<string, unknown>, object][] = [
      ["a draft", { status: AnnouncementStatus.DRAFT }, { status: AnnouncementStatus.PUBLISHED }],
      ["an archived one", { status: AnnouncementStatus.ARCHIVED }, { status: AnnouncementStatus.PUBLISHED }],
      ["one that is over", { expiresAt: past }, { expiresAt: "2099-01-01" }],
      ["one that is over, made endless", { expiresAt: past }, { expiresAt: null }],
    ];
    for (const [label, data, change] of cases) {
      await test.step(label, async () => {
        const id = await older("northTeacher", data);
        await accepted("northTeacher", id, { title: "Still being written" });
        await refused("northTeacher", id, change, YOUR_CLASSES);
        await accepted("northTeacher", id, { ...change, classArmId: arm.north });
        expect(await stored(id)).toEqual({ campus: "north", arm: "north" });
      });
    }
  });

  test("one that is out can be taken in and removed, whatever its audience", async () => {
    const id = await older("northTeacher");
    await accepted("northTeacher", id, { status: AnnouncementStatus.ARCHIVED });
    expect((await api(`${base()}/${id}`, as("northTeacher", { method: "DELETE" }))).status).toBe(200);
  });

  test("staff who may publish are held to their campus in the same way", async () => {
    const id = await older("publisher");
    await accepted("publisher", id, { title: "Put right" });
    await refused("publisher", id, { targetRoles: [Role.PARENT] }, YOUR_CAMPUS);
    await refused("publisher", id, { classArmId: arm.south }, NO_SUCH_CLASS);
    await accepted("publisher", id, { campusId: campus.north, targetRoles: [Role.PARENT] });
    expect(await stored(id)).toEqual({ campus: "north", arm: null });
    await refused("publisher", id, { campusId: null }, YOUR_CAMPUS);
  });

  test("the administrator changes any notice to any audience", async () => {
    const id = (await write("northTeacher", { arm: "wide" })).json.data.id as string;
    await accepted("admin", id, { campusId: null, classArmId: null, targetRoles: [] });
    expect(await stored(id)).toEqual({ campus: null, arm: null });
  });
});
