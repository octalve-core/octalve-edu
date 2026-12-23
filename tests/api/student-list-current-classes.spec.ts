import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import { Role, createTenant, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { api } from "../support/http";
import { classArm, member, pupil, type Person, type Pupil } from "../support/qbank-world";

// The student list with ?current=true: each student's class now, every campus on its own calendar. One campus here runs its own session; the other follows the school's.

let school: TestTenant;
let admin: Person;
let ada: Pupil;
let bola: Pupil;
let chidi: Pupil;
let northArm: string;
let schoolSession: string;

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Two Calendar School", campuses: ["North", "South"] });
  const [north, south] = school.campuses.map((campus) => campus.id);
  admin = await member(school, Role.ADMIN, null, "Ada Admin");
  const session = (label: string, campusId: string | null) =>
    db.academicSession.create({
      data: { tenantId: school.id, label, campusId, startDate: day("2046-09-01"), endDate: day("2047-07-01"), status: "ACTIVE" },
    });
  schoolSession = (await session("2046 school", null)).id;
  const northSession = (await session("2046 north", north)).id;
  northArm = (await classArm(school, north, "North class")).armId;
  const southArm = (await classArm(school, south, "South class")).armId;
  const wideArm = (await classArm(school, null, "Old class")).armId;
  ada = await pupil(school, north, null, "Ada");
  bola = await pupil(school, south, null, "Bola");
  chidi = await pupil(school, south, null, "Chidi");
  const place = (studentId: string, sessionId: string, classArmId: string) =>
    db.studentEnrollment.create({ data: { tenantId: school.id, studentId, sessionId, classArmId, status: "ACTIVE" } });
  await place(ada.student.id, northSession, northArm);
  // left in the school's calendar from before their campus had its own: not where they are now
  await place(ada.student.id, schoolSession, wideArm);
  await place(bola.student.id, schoolSession, southArm);
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

async function listed(query: string) {
  const res = await api(`/api/v1/schools/${school.code}/people/students?${query}`, { cookie: admin.cookie, baseUrl: SAAS_URL });
  expect(res.status).toBe(200);
  const students = res.json.data.students as { id: string; enrolment: { classGroupName: string } | null }[];
  const nameOf = (id: string) => ({ [ada.student.id]: "Ada", [bola.student.id]: "Bola", [chidi.student.id]: "Chidi" })[id];
  return Object.fromEntries(students.map((student) => [nameOf(student.id), student.enrolment?.classGroupName ?? null]));
}

test("each student carries the class they are in now, on their own campus's calendar", async () => {
  expect(await listed("current=true")).toEqual({ Ada: "North class", Bola: "South class", Chidi: null });
});

test("the class and not-in-a-class filters go by the same places", async () => {
  expect(await listed(`current=true&classArmId=${northArm}`)).toEqual({ Ada: "North class" });
  expect(await listed("current=true&notEnrolled=true")).toEqual({ Chidi: null });
});

test("a list asked about one session still answers for that session", async () => {
  expect(await listed(`sessionId=${schoolSession}`)).toEqual({ Ada: "Old class", Bola: "South class", Chidi: null });
});
