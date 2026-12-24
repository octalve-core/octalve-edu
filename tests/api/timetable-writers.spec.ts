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

// Who writes the timetable (task 0086): an administrator, never a teacher, because a slot gives its teacher the class's roll and results; and a campus administrator names only staff of their own
// campus or of none.

const SAAS = { baseUrl: SAAS_URL };
let school: TestTenant;
let users: Record<"admin" | "campusAdmin" | "teacher", TestUser>;
const cookie: Record<string, string> = {};
let arm: string;
let subject: string;
let northStaff: string;
let southStaff: string;

const url = (rest = "") => `/api/v1/schools/${school.code}/timetable${rest}`;
const as = (who: string, extra: object = {}) => ({ ...SAAS, cookie: cookie[who], ...extra });
const slot = (staffRecordId: string, over: object = {}) => ({
  classArmId: arm,
  subjectId: subject,
  staffRecordId,
  dayOfWeek: 1,
  startTime: "08:00",
  endTime: "09:00",
  ...over,
});
const slots = () => db.timetableSlot.findMany({ where: { tenantId: school.id }, orderBy: { createdAt: "asc" } });

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Timetable Writers School", campuses: ["North", "South"] });
  const [north, south] = school.campuses.map((c) => c.id);
  const [admin, campusAdmin, teacher] = await Promise.all(["Ada Admin", "Cam Campus", "Tola Teacher"].map((name) => createUser({ name })));
  users = { admin, campusAdmin, teacher };
  await addMembership(admin.id, school.id, Role.ADMIN);
  await addMembership(campusAdmin.id, school.id, Role.CAMPUS_ADMIN, north);
  await addMembership(teacher.id, school.id, Role.TEACHING_STAFF, north);
  for (const [who, user] of Object.entries(users)) cookie[who] = cookieHeader((await loginAs(user, SAAS)).token!);
  const group = await db.classGroup.create({ data: { tenantId: school.id, campusId: north, name: "Year 7" } });
  arm = (await db.classArm.create({ data: { tenantId: school.id, classGroupId: group.id, name: "A" } })).id;
  subject = (await db.subject.create({ data: { tenantId: school.id, name: "Mathematics", code: "MTH" } })).id;
  const staff = (campusId: string, firstName: string, userId?: string) =>
    db.staffRecord.create({ data: { tenantId: school.id, campusId, category: "TEACHING", firstName, lastName: "Staff", userId } });
  northStaff = (await staff(north, "Nia", teacher.id)).id;
  southStaff = (await staff(south, "Sol")).id;
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test("a teacher cannot add, change, remove or replace a lesson", async () => {
  const made = await api(url(), as("admin", { method: "POST", body: slot(northStaff) }));
  expect(made.status, made.text).toBe(201);
  const before = await slots();
  const id = made.json.data.id as string;
  const attempts = [
    api(url(), as("teacher", { method: "POST", body: slot(northStaff, { dayOfWeek: 2 }) })),
    api(url(`/${id}`), as("teacher", { method: "PATCH", body: { room: "Elsewhere" } })),
    api(url(`/${id}`), as("teacher", { method: "DELETE" })),
    api(url("/batch"), as("teacher", { method: "POST", body: { replaceExisting: true, slots: [slot(northStaff, { dayOfWeek: 3 })] } })),
  ];
  for (const res of await Promise.all(attempts)) expect(res.status, res.text).toBe(403);
  expect(await slots()).toEqual(before);
});

test("a campus administrator names staff of their own campus, not another campus's", async () => {
  const before = (await slots()).length;
  for (const res of [
    await api(url(), as("campusAdmin", { method: "POST", body: slot(southStaff, { dayOfWeek: 4 }) })),
    await api(url("/batch"), as("campusAdmin", { method: "POST", body: { slots: [slot(southStaff, { dayOfWeek: 4 })] } })),
  ]) {
    expect(res.status, res.text).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  }
  expect((await slots()).length).toBe(before);
  const own = await api(url(), as("campusAdmin", { method: "POST", body: slot(northStaff, { dayOfWeek: 5 }) }));
  expect(own.status, own.text).toBe(201);
});
