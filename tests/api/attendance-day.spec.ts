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

// Task 0089 over real HTTP. Each campus here runs a session of its own and the school has none, so a roll must be taken from the session of the
// class's campus; and a guardian is told about one day's absence once.

const SAAS = { baseUrl: SAAS_URL };
let a: TestTenant;
let counter = 0;
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${++counter}`;
const users: Record<string, TestUser> = {};
const cookie: Record<string, string> = {};
const as = (who: string, extra: object = {}) => ({ ...SAAS, cookie: cookie[who], ...extra });
const today = new Date().toISOString().slice(0, 10);

type Side = { campusId: string; sessionId: string; armId: string; pupilId: string };
let north: Side;
let south: Side;

async function member(who: string, role: Role, campusId: string | null = null) {
  const user = await createUser({ name: who });
  await addMembership(user.id, a.id, role, campusId);
  users[who] = user;
  return user;
}

/// A pupil of the arm with a primary guardian who has a phone and an email address.
async function pupil(side: Omit<Side, "pupilId">) {
  const record = await db.studentRecord.create({
    data: {
      tenantId: a.id,
      campusId: side.campusId,
      firstName: uniq("Pupil"),
      lastName: "Roll",
      dateOfBirth: new Date("2013-03-03"),
      admissionNo: uniq("AD/"),
    },
  });
  await db.studentEnrollment.create({
    data: { tenantId: a.id, studentId: record.id, sessionId: side.sessionId, classArmId: side.armId },
  });
  const guardian = await db.guardianRecord.create({
    data: { tenantId: a.id, firstName: uniq("Guard"), lastName: "Roll", phone: "+2348030000000", email: `${uniq("g")}@test.example` },
  });
  await db.guardianLink.create({
    data: { tenantId: a.id, guardianId: guardian.id, studentId: record.id, relationship: "GUARDIAN", isPrimary: true },
  });
  return record.id;
}

async function campusSide(campusId: string, name: string): Promise<Side> {
  const session = await db.academicSession.create({
    data: {
      tenantId: a.id,
      campusId,
      label: `${name} year`,
      startDate: new Date("2020-01-01"),
      endDate: new Date("2099-12-31"),
      status: "ACTIVE",
    },
  });
  const group = await db.classGroup.create({ data: { tenantId: a.id, campusId, name: `${name} JSS 1`, sortOrder: 1 } });
  const arm = await db.classArm.create({ data: { tenantId: a.id, classGroupId: group.id, name: "A" } });
  const side = { campusId, sessionId: session.id, armId: arm.id };
  return { ...side, pupilId: await pupil(side) };
}

const roll = (armId: string) => `/api/v1/schools/${a.code}/academics/arms/${armId}/attendance`;
const take = (who: string, side: Side, records: { studentId: string; status: string; remarks?: string }[]) =>
  api(roll(side.armId), as(who, { method: "POST", body: { date: today, records } }));
const absent = (studentId: string, remarks?: string) => [{ studentId, status: "ABSENT", ...(remarks ? { remarks } : {}) }];
/// The messages made about one pupil.
const messages = (studentId: string) =>
  db.notificationDispatch.count({ where: { tenantId: a.id, metadata: { path: ["studentId"], equals: studentId } } });

test.beforeAll(async () => {
  await seedInstance();
  a = await createTenant({ name: "Two Calendars School", campuses: ["North", "South"] });
  north = await campusSide(a.campuses[0].id, "North");
  south = await campusSide(a.campuses[1].id, "South");
  await member("admin", Role.ADMIN);
  const subject = await db.subject.create({ data: { tenantId: a.id, name: "Civics", code: "CIVDAY" } });
  for (const [who, side] of [
    ["northTeacher", north],
    ["southTeacher", south],
  ] as const) {
    const user = await member(who, Role.TEACHING_STAFF, side.campusId);
    const staff = await db.staffRecord.create({
      data: { tenantId: a.id, campusId: side.campusId, userId: user.id, category: "TEACHING", firstName: who, lastName: "Roll" },
    });
    await db.staffSubjectAssignment.create({
      data: { tenantId: a.id, staffRecordId: staff.id, subjectId: subject.id, classArmId: side.armId },
    });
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

test.describe("campuses with their own sessions", () => {
  test("each class's roll comes from its own campus's session", async () => {
    for (const side of [north, south]) {
      const res = await api(`${roll(side.armId)}?date=${today}`, as("admin"));
      expect(res.status, res.text).toBe(200);
      expect(res.json.data.sessionId).toBe(side.sessionId);
      expect((res.json.data.students as { studentId: string }[]).map((row) => row.studentId)).toEqual([side.pupilId]);
    }
  });

  test("a teacher takes the roll and reads the history of the pupils of their own class only", async () => {
    expect((await take("southTeacher", south, [{ studentId: south.pupilId, status: "PRESENT" }])).status).toBe(200);
    const history = (studentId: string) => api(`/api/v1/schools/${a.code}/people/students/${studentId}/attendance`, as("northTeacher"));
    expect((await history(north.pupilId)).status).toBe(200);
    expect((await history(south.pupilId)).status).toBe(404);
  });
});

test.describe("the message about an absence", () => {
  test("is made once for a pupil and a day, however often the roll is saved", async () => {
    const id = await pupil(north);
    expect((await take("admin", north, absent(id))).status).toBe(200);
    expect(await messages(id)).toBe(2);
    expect((await take("admin", north, absent(id, "Phoned in later"))).status).toBe(200);
    expect((await take("admin", north, [{ studentId: id, status: "PRESENT" }])).status).toBe(200);
    expect((await take("admin", north, absent(id))).status).toBe(200);
    expect(await messages(id)).toBe(2);
  });

  test("is made once when the same roll arrives twice at the same moment", async () => {
    const id = await pupil(north);
    const both = await Promise.all([take("admin", north, absent(id)), take("admin", north, absent(id))]);
    expect(both.map((res) => res.status)).toEqual([200, 200]);
    expect(await messages(id)).toBe(2);
  });

  test("is not made for a pupil who is suspended that day", async () => {
    const id = await pupil(north);
    await db.standingEvent.create({
      data: {
        tenantId: a.id,
        subject: "STUDENT",
        studentId: id,
        action: "SUSPENDED",
        reason: "A test suspension",
        startsOn: new Date(`${today}T00:00:00Z`),
        decidedByUserId: users.admin.id,
      },
    });
    expect((await take("admin", north, absent(id))).status).toBe(200);
    expect(await messages(id)).toBe(0);
  });
});
