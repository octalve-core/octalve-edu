import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import { Role, AnnouncementStatus } from "@prisma/client";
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

let a: TestTenant;
let b: TestTenant;
let adminA: TestUser;
let teacherA: TestUser;
let studentA: TestUser;
let adminB: TestUser;
let classOfA: string; // the class teacherA teaches

const cookie: Record<string, string> = {};

async function cookieFor(user: TestUser) {
  const res = await loginAs(user, { baseUrl: SAAS_URL });
  expect(res.status).toBe(200);
  return cookieHeader(res.token!);
}

test.beforeAll(async () => {
  await seedInstance();
  a = await createTenant({ name: "Alpha Broadcast Academy", campuses: ["North Campus", "South Campus"] });
  b = await createTenant({ name: "Beta Broadcast School" });

  adminA = await createUser();
  teacherA = await createUser();
  studentA = await createUser();
  adminB = await createUser();

  await addMembership(adminA.id, a.id, Role.ADMIN);
  await addMembership(teacherA.id, a.id, Role.TEACHING_STAFF);
  await addMembership(studentA.id, a.id, Role.STUDENT);
  await addMembership(adminB.id, b.id, Role.ADMIN);

  const group = await db.classGroup.create({ data: { tenantId: a.id, name: "JSS 1", sortOrder: 1 } });
  classOfA = (await db.classArm.create({ data: { tenantId: a.id, classGroupId: group.id, name: "A" } })).id;
  const subject = await db.subject.create({ data: { tenantId: a.id, name: "Civics", code: "CIVNOT" } });
  const staff = await db.staffRecord.create({
    data: { tenantId: a.id, userId: teacherA.id, category: "TEACHING", firstName: "Ada", lastName: "Teacher" },
  });
  await db.staffSubjectAssignment.create({
    data: { tenantId: a.id, staffRecordId: staff.id, subjectId: subject.id, classArmId: classOfA },
  });

  cookie.adminA = await cookieFor(adminA);
  cookie.teacherA = await cookieFor(teacherA);
  cookie.studentA = await cookieFor(studentA);
  cookie.adminB = await cookieFor(adminB);
});

test.afterAll(async () => {
  await removeCreatedTenants();
});

test.describe("Announcements API & Audience Isolation", () => {
  let broadcastNoticeId: string;
  let staffOnlyNoticeId: string;
  let classNoticeId: string;

  test("admin can create a school-wide broadcast notice", async () => {
    const res = await api(`/api/v1/schools/${a.code}/announcements`, {
      method: "POST",
      body: {
        title: "End of Term Assembly",
        body: "All students and staff are invited to the main auditorium on Friday.",
        targetRoles: [], // School-wide
        status: AnnouncementStatus.PUBLISHED,
        isPinned: true,
      },
      cookie: cookie.adminA,
      baseUrl: SAAS_URL,
    });

    expect(res.status).toBe(201);
    expect(res.json.data).toMatchObject({
      title: "End of Term Assembly",
      isPinned: true,
      status: "PUBLISHED",
      targetRoles: [],
    });
    broadcastNoticeId = res.json.data.id;
  });

  test("admin can create a targeted announcement for staff", async () => {
    const res = await api(`/api/v1/schools/${a.code}/announcements`, {
      method: "POST",
      body: {
        title: "Staff Meeting 3PM",
        body: "Mandatory curriculum sync in the staff common room.",
        targetRoles: [Role.TEACHING_STAFF, Role.NON_TEACHING_STAFF],
        status: AnnouncementStatus.PUBLISHED,
        isPinned: false,
      },
      cookie: cookie.adminA,
      baseUrl: SAAS_URL,
    });

    expect(res.status).toBe(201);
    staffOnlyNoticeId = res.json.data.id;
  });

  // Whom a teacher may address, case by case, is tests/api/announcements-reach.spec.ts.
  test("teacher can create an announcement for the class they teach, which it names in full", async () => {
    const res = await api(`/api/v1/schools/${a.code}/announcements`, {
      method: "POST",
      body: {
        title: "Bring your atlas",
        body: "We start the map work on Monday.",
        targetRoles: [Role.STUDENT, Role.PARENT],
        classArmId: classOfA,
        status: AnnouncementStatus.PUBLISHED,
      },
      cookie: cookie.teacherA,
      baseUrl: SAAS_URL,
    });

    expect(res.status).toBe(201);
    expect(res.json.data).toMatchObject({ classArmId: classOfA, classArmName: "JSS 1 A", campusId: null });
    classNoticeId = res.json.data.id;
  });

  test("student cannot create announcements (403)", async () => {
    const res = await api(`/api/v1/schools/${a.code}/announcements`, {
      method: "POST",
      body: {
        title: "Student Notice",
        body: "Unauthorized announcement attempt.",
      },
      cookie: cookie.studentA,
      baseUrl: SAAS_URL,
    });

    expect(res.status).toBe(403);
  });

  test("audience filtering: student sees school-wide notice but NOT staff-only notice", async () => {
    const res = await api(`/api/v1/schools/${a.code}/announcements`, {
      method: "GET",
      cookie: cookie.studentA,
      baseUrl: SAAS_URL,
    });

    expect(res.status).toBe(200);
    const ids = res.json.data.items.map((item: { id: string }) => item.id);

    expect(ids).toContain(broadcastNoticeId);
    expect(ids).not.toContain(staffOnlyNoticeId); // Filtered out by role
  });

  test("audience filtering: teacher sees both school-wide and staff-only notices", async () => {
    const res = await api(`/api/v1/schools/${a.code}/announcements`, {
      method: "GET",
      cookie: cookie.teacherA,
      baseUrl: SAAS_URL,
    });

    expect(res.status).toBe(200);
    const ids = res.json.data.items.map((item: { id: string }) => item.id);

    expect(ids).toContain(broadcastNoticeId);
    expect(ids).toContain(staffOnlyNoticeId);
  });

  test("author can update own announcement", async () => {
    const rename = (id: string) =>
      api(`/api/v1/schools/${a.code}/announcements/${id}`, {
        method: "PATCH",
        body: { title: "Bring your atlas and a ruler" },
        cookie: cookie.teacherA,
        baseUrl: SAAS_URL,
      });

    const res = await rename(classNoticeId);
    expect(res.status).toBe(200);
    expect(res.json.data.title).toBe("Bring your atlas and a ruler");
    expect((await rename(staffOnlyNoticeId)).status).toBe(403); // one they read but did not write
  });

  test("an edit may send the whole notice again, a campus and a class it does not have included, and may take them away", async () => {
    const save = (id: string, body: Record<string, unknown>) =>
      api(`/api/v1/schools/${a.code}/announcements/${id}`, { method: "PATCH", body, cookie: cookie.adminA, baseUrl: SAAS_URL });
    const whole = { title: "Term dates", body: "See the calendar.", targetRoles: [], campusId: null, classArmId: null };
    const made = await api(`/api/v1/schools/${a.code}/announcements`, {
      method: "POST",
      body: whole,
      cookie: cookie.adminA,
      baseUrl: SAAS_URL,
    });
    const id = made.json.data.id as string;
    const campusId = (await db.campus.create({ data: { tenantId: a.id, name: "Annex" } })).id;

    for (const [change, now] of [
      [{ title: "Term dates, put right" }, { title: "Term dates, put right", campusId: null, classArmId: null }],
      [{ campusId }, { campusId, classArmId: null }],
      [{ classArmId: classOfA }, { campusId: null, classArmId: classOfA }], // `whole` says no campus again
      [{}, { campusId: null, classArmId: null }],
    ] as const) {
      const res = await save(id, { ...whole, ...change });
      expect(res.status, `${JSON.stringify(change)}: ${res.text}`).toBe(200);
      expect(res.json.data).toMatchObject(now);
      expect(await db.announcement.findUniqueOrThrow({ where: { id } })).toMatchObject({ tenantId: a.id, ...now });
    }
  });

  test("cross-tenant isolation: Tenant B admin cannot read, edit or delete Tenant A notice", async () => {
    const getRes = await api(`/api/v1/schools/${b.code}/announcements/${broadcastNoticeId}`, {
      method: "GET",
      cookie: cookie.adminB,
      baseUrl: SAAS_URL,
    });
    expect(getRes.status).toBe(404);

    const patchRes = await api(`/api/v1/schools/${b.code}/announcements/${broadcastNoticeId}`, {
      method: "PATCH",
      body: { title: "Hostile rename" },
      cookie: cookie.adminB,
      baseUrl: SAAS_URL,
    });
    expect(patchRes.status).toBe(404);

    const delRes = await api(`/api/v1/schools/${b.code}/announcements/${broadcastNoticeId}`, {
      method: "DELETE",
      cookie: cookie.adminB,
      baseUrl: SAAS_URL,
    });
    expect(delRes.status).toBe(404);
  });

  test("admin can delete notice in their school", async () => {
    const delRes = await api(`/api/v1/schools/${a.code}/announcements/${broadcastNoticeId}`, {
      method: "DELETE",
      cookie: cookie.adminA,
      baseUrl: SAAS_URL,
    });
    expect(delRes.status).toBe(200);
  });
});
