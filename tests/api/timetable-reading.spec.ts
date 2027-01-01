import "../support/env";
import { test, expect } from "@playwright/test";
import { byPost } from "../support/by-post";
import { SAAS_URL } from "../support/env";
import { Role, createTenant, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { api } from "../support/http";
import { classArm, guardianOf, member, pupil, type Person, type Pupil } from "../support/qbank-world";

// Who sees which lessons of a school's timetable. A school administrator sees them all; other staff those of their own campus and of the whole school, and their own lessons
// wherever they are; a pupil and a guardian those of the class the pupil is in now.

let school: TestTenant;
let admin: Person;
let campusAdmin: Person;
let teacher: Person;
let mine: Pupil;
let guardian: Person;
let pending: Person;
const lesson: Record<"north" | "south" | "southOwn" | "wide", string> = { north: "", south: "", southOwn: "", wide: "" };

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Timetable Reading School", campuses: ["North", "South"] });
  const [north, south] = school.campuses.map((campus) => campus.id);
  admin = await member(school, Role.ADMIN, null, "Ada Admin");
  campusAdmin = await member(school, Role.CAMPUS_ADMIN, north, "Ngozi Eze");
  teacher = await member(school, Role.TEACHING_STAFF, north, "Tolu Ade");
  mine = await pupil(school, north, "North class", "Ife");
  guardian = await guardianOf(school, [mine.student.id]);
  pending = await guardianOf(school, [mine.student.id], "PENDING", "Waiting");

  const subjectId = (await db.subject.create({ data: { tenantId: school.id, name: "Mathematics" } })).id;
  const staffOf = (firstName: string, userId: string | null) =>
    db.staffRecord.create({ data: { tenantId: school.id, category: "TEACHING", firstName, lastName: "Teacher", userId } });
  const own = await staffOf("Tolu", teacher.user.id);
  const other = await staffOf("Other", null);
  const arms = {
    north: (await classArm(school, north, "North class")).armId,
    south: (await classArm(school, south, "South class")).armId,
    southOwn: (await classArm(school, south, "South visit")).armId,
    wide: (await classArm(school, null, "Whole-school class")).armId,
  };
  for (const [index, key] of (["north", "south", "southOwn", "wide"] as const).entries()) {
    const slot = await db.timetableSlot.create({
      data: {
        tenantId: school.id,
        classArmId: arms[key],
        subjectId,
        staffRecordId: key === "southOwn" ? own.id : other.id,
        dayOfWeek: index + 1,
        startTime: "08:00",
        endTime: "09:00",
      },
    });
    lesson[key] = slot.id;
  }
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

async function seenBy(who: Person, query = "") {
  const res = await api(`/api/v1/schools/${school.code}/timetable${query}`, { cookie: who.cookie, baseUrl: SAAS_URL });
  expect(res.status).toBe(200);
  const ids = (res.json.data.slots as { id: string }[]).map((slot) => slot.id);
  return Object.entries(lesson)
    .filter(([, id]) => ids.includes(id))
    .map(([name]) => name);
}

test("a school administrator sees every lesson", async () => {
  expect(await seenBy(admin)).toEqual(["north", "south", "southOwn", "wide"]);
});

test("a campus administrator sees their campus's lessons and the whole school's", async () => {
  expect(await seenBy(campusAdmin)).toEqual(["north", "wide"]);
});

test("a teacher sees their campus's, the whole school's and their own lessons", async () => {
  // At a post, their own lessons at another campus belong to the role they hold there (ADR 0019).
  expect(await seenBy(teacher)).toEqual(byPost() ? ["north", "wide"] : ["north", "southOwn", "wide"]);
});

test("a pupil and their approved guardian see the pupil's class only", async () => {
  expect(await seenBy(mine)).toEqual(["north"]);
  expect(await seenBy(guardian)).toEqual(["north"]);
  expect(await seenBy(pending)).toEqual([]);
});

test("a filter does not widen what a reader sees", async () => {
  const south = await db.timetableSlot.findUniqueOrThrow({ where: { id: lesson.south }, select: { classArmId: true } });
  expect(await seenBy(mine, `?classArmId=${south.classArmId}`)).toEqual([]);
  expect(await seenBy(campusAdmin, `?classArmId=${south.classArmId}`)).toEqual([]);
});
