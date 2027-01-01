import "../support/env";
import { Permission, Role } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { addMembership, addPost, createTenant, createUser, db, grantApprovalScope, removeCreatedTenants, seedInstance, type TestTenant, type TestUser } from "../support/db"; // prettier-ignore
import { SAAS_URL } from "../support/env";
import { api, cookieHeader, loginAs } from "../support/http";

// The lists of a campus's people count who holds a role there (task 0104, ADR 0019), over real HTTP. Tola keeps a staff record at South and teaches there, and teaches at North by a further role.
// Sol works at South only. Each test starts with that.

const SAAS = { baseUrl: SAAS_URL };
let school: TestTenant;
let north: string;
let south: string;
let west: string;
let subject: string;
const arms = { north: "", south: "", west: "" };
const users: Record<string, TestUser> = {};
const cookies: Record<string, string> = {};

let surname: string;
let counter = 0;
let tola: TestUser;
let record: string; // Tola's staff record, kept at South
let solRecord: string;

const at = (address: string, path: string) => `/api/v1/schools/${address}${path}`;
const ask = (who: string, path: string, extra: object = {}) => api(at(school.code, path), { ...SAAS, cookie: cookies[who], ...extra });
const send = (who: string, path: string, body?: object, method = "POST") => ask(who, path, { method, ...(body ? { body } : {}) });
const proof = (who = "admin") => ({ type: "password", value: users[who].password });
const address = (campusId: string) => `${school.code}~${campusId}`;

async function signIn(who: string) {
  cookies[who] = cookieHeader((await loginAs(users[who], SAAS)).token!);
}

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Lists School", campuses: ["North", "South", "West"] });
  [north, south, west] = school.campuses.map((campus) => campus.id);
  for (const [who, role, campusId] of [
    ["admin", Role.ADMIN, null],
    ["runsNorth", Role.CAMPUS_ADMIN, north],
    ["runsSouth", Role.CAMPUS_ADMIN, south],
  ] as const) {
    users[who] = await createUser({ name: who });
    await addMembership(users[who].id, school.id, role, campusId);
    await signIn(who);
  }
  const day = (from: number) => new Date(Date.now() + from * 86_400_000); // the roll needs a session that holds today
  await db.academicSession.create({
    data: { tenantId: school.id, label: "Now", startDate: day(-100), endDate: day(200), status: "ACTIVE" },
  });
  subject = (await db.subject.create({ data: { tenantId: school.id, name: "Mathematics", code: "MTH" } })).id;
  for (const [key, campusId] of [
    ["north", north],
    ["south", south],
    ["west", west],
  ] as const) {
    const group = await db.classGroup.create({ data: { tenantId: school.id, campusId, name: "Year 7" } });
    arms[key] = (await db.classArm.create({ data: { tenantId: school.id, classGroupId: group.id, name: "A" } })).id;
    await db.subjectOffering.create({ data: { tenantId: school.id, classGroupId: group.id, subjectId: subject } });
  }
});

test.beforeEach(async () => {
  counter += 1;
  surname = `Both${counter}${Date.now().toString(36)}`;
  tola = await createUser({ name: `Tola ${surname}` });
  users.tola = tola;
  await addMembership(tola.id, school.id, Role.TEACHING_STAFF, south);
  await addPost(tola.id, school.id, Role.TEACHING_STAFF, north);
  const staff = { tenantId: school.id, campusId: south, category: "TEACHING" as const, lastName: surname };
  record = (
    await db.staffRecord.create({
      data: {
        ...staff,
        userId: tola.id,
        firstName: "Tola",
        email: tola.email,
        dateOfBirth: new Date("1990-01-02"),
        address: "12 Quiet Lane",
        nextOfKinName: "Bisi Quiet",
      },
    })
  ).id;
  solRecord = (await db.staffRecord.create({ data: { ...staff, firstName: "Sol" } })).id;
});

test.afterAll(async () => {
  await removeCreatedTenants();
});

type Row = { id: string; firstName: string; campusId: string | null; campuses: { id: string }[] };
const listed = async (who: string, query = "") => (await ask(who, `/people/staff?q=${surname}${query}`)).json.data.staff as Row[];
const names = async (who: string, query = "") => (await listed(who, query)).map((row) => row.firstName).sort();

test("a campus finds who works there, and is told no more of the other campus than that there is one", async () => {
  expect(await names("admin")).toEqual(["Sol", "Tola"]);
  expect(await names("runsNorth")).toEqual(["Tola"]);
  expect(await names("runsSouth")).toEqual(["Sol", "Tola"]);
  expect(await names("admin", `&campusId=${north}`)).toEqual(["Tola"]);
  expect(await names("admin", `&campusId=${west}`)).toEqual([]);
  expect(await names("runsNorth", `&campusId=${south}`)).toEqual([]);

  const whole = (await listed("admin")).find((row) => row.firstName === "Tola");
  expect(whole).toMatchObject({ campusId: south, elsewhere: true, anywhere: false, dateOfBirth: "1990-01-02", can: { change: true, manage: true, assign: true } }); // prettier-ignore
  expect(whole!.campuses.map((campus) => campus.id)).toEqual([north, south]);

  const answer = await ask("runsNorth", `/people/staff/${record}`);
  expect(answer.status).toBe(200);
  expect(answer.json.data.staff).toMatchObject({
    campusId: null,
    campusName: null,
    campuses: [{ id: north, name: "North" }],
    elsewhere: true,
    anywhere: false,
    can: { change: false, manage: false, assign: true },
    dateOfBirth: null,
    age: null,
    address: null,
    nextOfKinName: null,
    account: { state: "linked", role: "TEACHING_STAFF" },
  });
  expect(answer.text).not.toContain(south);
  expect(answer.text).not.toContain("South");
  expect((await ask("runsNorth", `/people/staff/${solRecord}`)).status).toBe(404);

  const kept = (await listed("runsSouth")).find((row) => row.firstName === "Tola");
  expect(kept).toMatchObject({ campusId: south, dateOfBirth: "1990-01-02", can: { change: true, manage: false, assign: true } });
});

test("each campus gives and takes its own classes, to somebody who works there, and the roll opens at that address alone", async () => {
  const give = (who: string, arm: string) => send(who, `/people/staff/${record}/assignments`, { subjectId: subject, classArmId: arm });
  expect((await give("runsNorth", arms.north)).status).toBe(201);
  expect((await give("runsNorth", arms.south)).status).toBe(400);
  const elsewhere = await give("admin", arms.west);
  expect([elsewhere.status, elsewhere.json.error.details[0].message]).toEqual([400, "Choose a class at a campus where they work."]);
  expect((await give("runsSouth", arms.south)).status).toBe(201);

  const classes = async (who: string) =>
    ((await ask(who, `/people/staff/${record}`)).json.data.assignments as { id: string; campusName: string }[]).sort((x, y) =>
      x.campusName.localeCompare(y.campusName),
    );
  expect((await classes("runsNorth")).map((row) => row.campusName)).toEqual(["North"]);
  expect((await classes("runsSouth")).map((row) => row.campusName)).toEqual(["South"]);
  const all = await classes("admin");
  expect(all.map((row) => row.campusName)).toEqual(["North", "South"]);
  expect((await send("runsNorth", `/people/staff/${record}/assignments/${all[1].id}/remove`)).status).toBe(404);

  await signIn("tola");
  const roll = async (from: string, arm: string) => (await api(at(from, `/academics/arms/${arm}/attendance`), { ...SAAS, cookie: cookies.tola })).status; // prettier-ignore
  expect(await roll(address(north), arms.north)).toBe(200);
  expect(await roll(school.code, arms.north)).toBe(404);
  expect(await roll(school.code, arms.south)).toBe(200);
  expect(await roll(address(north), arms.south)).toBe(404);
});

test("what reaches every campus of a person is the school administrator's; the record is the campus's that keeps it", async () => {
  for (const [method, path, body] of [
    ["PATCH", "", { phone: "08031112222" }],
    ["POST", "/archive", undefined],
    ["POST", "/restore", undefined],
    ["GET", "/linkable-accounts", undefined],
    ["POST", "/link-account", { userId: tola.id }],
    ["POST", "/unlink-account", undefined],
    ["POST", "/invite", undefined],
    ["GET", "/standing", undefined],
    ["POST", "/standing", { action: "suspend", reason: "A good enough reason" }],
  ] as const) {
    const res = await send("runsNorth", `/people/staff/${record}${path}`, body, method);
    expect([path, method, res.status, res.json.error?.code]).toEqual([path, method, 403, "WORKS_ELSEWHERE"]);
  }
  const byMember = await send("runsNorth", `/members/${tola.id}/standing`, { action: "suspend", reason: "A good enough reason" });
  expect([byMember.status, byMember.json.error.code]).toEqual([403, "WORKS_ELSEWHERE"]);

  expect((await send("runsSouth", `/people/staff/${record}`, { phone: "08031112222" }, "PATCH")).status).toBe(200);
  for (const [path, body] of [
    ["/archive", undefined],
    ["/unlink-account", undefined],
    ["/standing", { action: "suspend", reason: "A good enough reason" }],
  ] as const) {
    const res = await send("runsSouth", `/people/staff/${record}${path}`, body);
    expect([path, res.status, res.json.error.code]).toEqual([path, 403, "WORKS_ELSEWHERE"]);
  }
  expect((await send("admin", `/people/staff/${record}/archive`)).status).toBe(200);
});

test("a lesson goes to somebody who works at the class's campus, and one that is there stays", async () => {
  const slot = (classArmId: string, dayOfWeek: number) => ({ classArmId, subjectId: subject, staffRecordId: record, dayOfWeek, startTime: "08:00", endTime: "09:00" }); // prettier-ignore
  const strange = await send("admin", "/timetable", slot(arms.west, 1));
  expect([strange.status, strange.json.error.code]).toEqual([409, "TEACHER_ELSEWHERE"]);
  expect((await send("runsNorth", "/timetable", slot(arms.north, 2))).status).toBe(201);
  expect((await send("admin", "/timetable", slot(arms.south, 3))).status).toBe(201);

  const lessons = () => db.timetableSlot.count({ where: { tenantId: school.id, staffRecordId: record } });
  const batch = await send("admin", "/timetable/batch", { slots: [slot(arms.north, 4), slot(arms.west, 5)] });
  expect([batch.status, batch.json.error.code]).toEqual([409, "TEACHER_ELSEWHERE"]);
  expect(await lessons()).toBe(2);

  await db.timetableSlot.create({ data: { tenantId: school.id, ...slot(arms.west, 6) } });
  const again = await send("admin", "/timetable/batch", { classArmId: arms.west, replaceExisting: true, slots: [slot(arms.west, 7)] });
  expect(again.status, again.text).toBeLessThan(300);
  await db.timetableSlot.deleteMany({ where: { tenantId: school.id } });
});

test("approvers and question reviewers are found by the campus of any of their roles", async () => {
  await db.staffPost.updateMany({
    where: { tenantId: school.id, userId: tola.id },
    data: { permissions: [Permission.CAN_APPROVE_RESULTS] },
  });
  const approvers = (await ask("admin", "/settings/approvers")).json.data.approvers as { userId: string; places: object[] }[];
  expect(approvers.find((row) => row.userId === tola.id)?.places).toEqual([
    { role: "TEACHING_STAFF", campusId: north, campusName: "North" },
  ]);

  const group = async (arm: string) => (await db.classArm.findUniqueOrThrow({ where: { id: arm } })).classGroupId;
  const scopes = async (arm: string) =>
    send(
      "admin",
      `/settings/approvers/${tola.id}/scopes`,
      { scopes: [{ kind: "CLASS", classGroupId: await group(arm) }], stepUp: proof() },
      "PUT",
    );
  const foreign = await scopes(arms.south);
  expect([foreign.status >= 400, foreign.json.error.code]).toEqual([true, "CAMPUS_MISMATCH"]);
  expect((await scopes(arms.north)).status).toBe(200);

  const review = (userId: string) =>
    send("runsNorth", "/question-bank/reviewers", { campusId: north, userId, scope: "GENERAL", stepUp: proof("runsNorth") });
  expect((await review(tola.id)).status).toBe(201);
  const sol = await createUser({ name: "Sol South" });
  await addMembership(sol.id, school.id, Role.TEACHING_STAFF, south);
  expect((await review(sol.id)).status).toBe(400);
});

test("a program of one campus takes somebody who works there, and the campus does not leave while they serve through it", async () => {
  const made = await send("admin", "/programs", {
    name: `Reading ${surname}`,
    kind: "ONGOING",
    campusIds: [north, west],
    levelLabels: ["Class"],
  });
  expect(made.status, made.text).toBe(201);
  const program = `/programs/${made.json.data.id}`;
  expect((await send("admin", `${program}/status`, { action: "activate" })).status).toBe(200);
  const group = (await send("admin", `${program}/groups`, { name: "One" })).json.data.id as string;

  const candidates = (await ask("admin", `${program}/admins`)).json.data.candidates as { userId: string; campusName: string | null }[];
  expect(candidates.find((row) => row.userId === tola.id)?.campusName).toBe("North");
  expect((await send("admin", `${program}/admins`, { userId: tola.id })).status).toBe(201);
  const serving = await send("admin", `${program}/campuses/${north}`, undefined, "DELETE");
  expect([serving.status, serving.json.error.code]).toEqual([409, "CAMPUS_IN_USE"]);

  const found = (await ask("admin", `${program}/people/candidates?kind=STAFF&q=${surname}`)).json.data as {
    id: string;
    campusId: string | null;
  }[];
  expect(found.find((row) => row.id === record)?.campusId).toBe(north);
  expect((await send("admin", `${program}/people`, { kind: "STAFF", staffRecordId: record, groupId: group })).status).toBe(201);
  const place = await db.programParticipant.findFirstOrThrow({ where: { tenantId: school.id, staffRecordId: record } });
  expect(place.campusId).toBe(north);
});

test("a message to one campus's staff reaches who works there, once", async () => {
  await db.notificationDispatch.deleteMany({ where: { tenantId: school.id } });
  const sent = await send("runsNorth", "/communication/broadcast", {
    channel: "EMAIL",
    audienceRole: "STAFF",
    subject: "Hello",
    body: "Hello.",
  });
  expect(sent.status, sent.text).toBe(201);
  const queued = await db.notificationDispatch.findMany({ where: { tenantId: school.id }, select: { recipientAddress: true } });
  expect(queued.map((row) => row.recipientAddress).filter((to) => to === tola.email)).toEqual([tola.email]);
});

test("a role that ends takes its campus's subjects, reviews and approvals with it, and says how many lessons still name the person", async () => {
  await db.staffPost.updateMany({
    where: { tenantId: school.id, userId: tola.id },
    data: { permissions: [Permission.CAN_APPROVE_RESULTS] },
  });
  for (const arm of [arms.north, arms.south])
    await db.staffSubjectAssignment.create({ data: { tenantId: school.id, staffRecordId: record, subjectId: subject, classArmId: arm } });
  await db.timetableSlot.create({
    data: {
      tenantId: school.id,
      classArmId: arms.north,
      subjectId: subject,
      staffRecordId: record,
      dayOfWeek: 1,
      startTime: "08:00",
      endTime: "09:00",
    },
  });
  await db.questionBankReviewer.create({
    data: { tenantId: school.id, userId: tola.id, campusId: north, scope: "GENERAL", assignedById: users.admin.id },
  });
  const northGroup = (await db.classArm.findUniqueOrThrow({ where: { id: arms.north } })).classGroupId;
  await grantApprovalScope(tola.id, school.id, { kind: "CLASS", classGroupId: northGroup });

  const ended = await send("admin", `/members/${tola.id}/posts/${north}`, undefined, "DELETE");
  expect(ended.json.data).toEqual({ ended: true, lessons: 1 });

  const held = await db.staffSubjectAssignment.findMany({ where: { tenantId: school.id, staffRecordId: record } });
  expect(held.map((row) => row.classArmId)).toEqual([arms.south]);
  expect(await db.questionBankReviewer.count({ where: { tenantId: school.id, userId: tola.id } })).toBe(0);
  expect(await db.resultApprovalScope.count({ where: { tenantId: school.id, userId: tola.id } })).toBe(0);
  expect(await db.timetableSlot.count({ where: { tenantId: school.id, staffRecordId: record } })).toBe(1);
  expect(await db.auditLog.count({ where: { tenantId: school.id, action: "STAFF_UNASSIGNED" } })).toBeGreaterThan(0);
  expect((await ask("runsNorth", `/people/staff/${record}`)).status).toBe(404);
  await db.timetableSlot.deleteMany({ where: { tenantId: school.id } });
});
