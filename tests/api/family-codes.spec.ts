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
import { api, cookieHeader, loginAs, parseSetCookie } from "../support/http";

// Access codes for families without an account (task 0108, ADR 0020), over real HTTP: who may make one, what it opens, what it never opens, and every way it stops.

const SAAS = { baseUrl: SAAS_URL };
let school: TestTenant;
let other: TestTenant;
let north: string;
let south: string;
let periodId: string;
let sessionId: string;
let armId: string;
const people: Record<string, TestUser> = {};
const cookie: Record<string, string> = {};
let counter = 0;
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${++counter}`;

const base = (code = school.code) => `/api/v1/schools/${code}`;
const as = (who: string, extra: object = {}) => ({ ...SAAS, cookie: cookie[who], ...extra });
const post = (url: string, who: string, body?: object) => api(url, as(who, { method: "POST", ...(body ? { body } : {}) }));

type Pupil = { id: string; admissionNo: string };
async function pupil(campusId: string = north, enrol = false): Promise<Pupil> {
  const row = await db.studentRecord.create({
    data: {
      tenantId: school.id,
      campusId,
      firstName: uniq("Pupil"),
      lastName: "Code",
      dateOfBirth: new Date("2014-02-02"),
      admissionNo: uniq("FC/"),
    },
  });
  if (enrol)
    await db.studentEnrollment.create({
      data: { tenantId: school.id, studentId: row.id, sessionId, classArmId: armId, status: "ACTIVE" },
    });
  return { id: row.id, admissionNo: row.admissionNo };
}
async function guardian(...children: Pupil[]) {
  const row = await db.guardianRecord.create({
    data: { tenantId: school.id, firstName: uniq("Guardian"), lastName: "Code", phone: "08030001111" },
  });
  for (const child of children) {
    const isPrimary = (await db.guardianLink.count({ where: { studentId: child.id, isPrimary: true } })) === 0; // one primary for each pupil
    await db.guardianLink.create({
      data: { tenantId: school.id, studentId: child.id, guardianId: row.id, relationship: "MOTHER", isPrimary },
    });
  }
  return row.id;
}

const codeUrl = (kind: "students" | "guardians", id: string) => `${base()}/people/${kind}/${id}/access-code`;
async function make(kind: "students" | "guardians", id: string, who = "admin") {
  const res = await post(codeUrl(kind, id), who);
  expect(res.status, res.text).toBe(201);
  return res.json.data.code as string;
}
const enter = (admissionNo: string, code: string, extra: { school?: string; ip?: string } = {}) =>
  api("/api/v1/auth/family", {
    ...SAAS,
    method: "POST",
    body: { school: extra.school ?? school.code, admissionNo, code },
    ...(extra.ip ? { ip: extra.ip } : {}),
  });
const sessionOf = (res: Awaited<ReturnType<typeof enter>>) => cookieHeader(res.setCookies.map(parseSetCookie).find((c) => c.value)?.value);
async function signedIn(admissionNo: string, code: string) {
  const res = await enter(admissionNo, code);
  expect(res.status, res.text).toBe(200);
  return sessionOf(res);
}
const whoAmI = (session: string) => api("/api/v1/auth/me", { ...SAAS, cookie: session });
const childrenOf = async (session: string) => {
  const res = await api(`${base()}/portal/practice/children`, { ...SAAS, cookie: session });
  expect(res.status, res.text).toBe(200);
  return (res.json.data.children as { id: string }[]).map((c) => c.id).sort();
};
const switches = (guardians: boolean, students: boolean) =>
  db.schoolSettings.update({
    where: { tenantId: school.id },
    data: { accessCodesForGuardians: guardians, accessCodesForStudents: students },
  });
const currentTerm = (id: string) =>
  db.$transaction([
    db.academicPeriod.updateMany({ where: { tenantId: school.id }, data: { isCurrent: false } }),
    db.academicPeriod.update({ where: { id }, data: { isCurrent: true } }),
  ]);

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Code School", campuses: ["North", "South"] });
  other = await createTenant({ name: "Other Code School" });
  [north, south] = school.campuses.map((c) => c.id);
  for (const who of ["admin", "campusNorth", "teacher", "realParent", "adminOther"]) people[who] = await createUser({ name: who });
  await addMembership(people.admin.id, school.id, Role.ADMIN);
  await addMembership(people.campusNorth.id, school.id, Role.CAMPUS_ADMIN, north);
  await addMembership(people.teacher.id, school.id, Role.TEACHING_STAFF, north);
  await addMembership(people.realParent.id, school.id, Role.PARENT);
  await addMembership(people.adminOther.id, other.id, Role.ADMIN);
  for (const who of Object.keys(people)) cookie[who] = cookieHeader((await loginAs(people[who], SAAS)).token!);

  sessionId = (
    await db.academicSession.create({
      data: { tenantId: school.id, label: "2046", startDate: new Date("2046-09-01"), endDate: new Date("2047-07-01"), status: "ACTIVE" },
    })
  ).id;
  periodId = (
    await db.academicPeriod.create({
      data: {
        tenantId: school.id,
        sessionId,
        kind: "TERM",
        ordinal: 1,
        label: "First term",
        startDate: new Date("2046-09-02"),
        endDate: new Date("2046-12-20"),
        isCurrent: true,
      },
    })
  ).id;
  const group = await db.classGroup.create({ data: { tenantId: school.id, campusId: north, name: "Primary 1", sortOrder: 1 } });
  armId = (await db.classArm.create({ data: { tenantId: school.id, classGroupId: group.id, name: "A" } })).id;
});
test.beforeEach(async () => {
  await switches(true, true);
  await currentTerm(periodId);
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test("one code opens all of a guardian's children, kept only as a hash, on an account with no e-mail or password", async () => {
  const [ada, bo] = [await pupil(), await pupil()];
  const id = await guardian(ada, bo);
  const res = await post(codeUrl("guardians", id), "admin");
  expect(res.status, res.text).toBe(201);
  const code = res.json.data.code as string;
  expect(code).toMatch(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
  expect(code).toMatch(/[A-Z]/);
  expect(code).toMatch(/[2-9]/);
  expect(res.json.data.pupils.map((p: { admissionNo: string }) => p.admissionNo).sort()).toEqual([ada.admissionNo, bo.admissionNo].sort());

  const stored = await db.accessCode.findFirstOrThrow({ where: { guardianId: id }, include: { user: true } });
  expect(stored.codeHash).not.toContain(code.replace("-", ""));
  expect(stored.user).toMatchObject({ email: null, passwordHash: null, accessCodeOnly: true });
  expect((await db.guardianRecord.findUniqueOrThrow({ where: { id } })).userId).toBe(stored.userId);

  // either child's admission number, any capitals, with or without the dash
  const first = await signedIn(ada.admissionNo.toLowerCase(), code.toLowerCase().replace("-", " "));
  const second = await signedIn(bo.admissionNo, code);
  expect(await childrenOf(first)).toEqual([ada.id, bo.id].sort());
  expect((await whoAmI(second)).json.data.memberships).toHaveLength(1);

  const session = await db.session.findFirstOrThrow({ where: { userId: stored.userId }, orderBy: { createdAt: "desc" } });
  const hours = (session.absoluteExpires.getTime() - session.createdAt.getTime()) / 3_600_000;
  expect(hours).toBeLessThanOrEqual(12.01);
  expect(session.familyAccessCodeId).toBe(stored.id);
});

test("a code session is that school as a parent and nothing else", async () => {
  const ada = await pupil();
  const session = await signedIn(ada.admissionNo, await make("guardians", await guardian(ada)));
  const call = (url: string, method = "GET", body?: object) => api(url, { ...SAAS, cookie: session, method, ...(body ? { body } : {}) });

  for (const [url, method, body] of [
    ["/api/v1/auth/change-password", "POST", { currentPassword: "x", newPassword: "a much longer password 42" }],
    ["/api/v1/auth/email-change/request", "POST", { newEmail: "someone@example.test" }],
    ["/api/v1/auth/mfa/enroll", "POST", {}],
    ["/api/v1/auth/sessions", "GET", undefined],
    ["/api/v1/account/profile", "PATCH", { name: "Somebody Else" }],
  ] as const) {
    const res = await call(url, method, body);
    expect([res.status, url], res.text).toEqual([403, url]);
  }
  for (const url of [
    `${base()}/members`,
    `${base()}/people/students`,
    `${base(other.code)}/portal/practice/children`,
    codeUrl("students", ada.id),
  ]) {
    expect((await call(url)).status, url).toBe(403);
  }
  expect((await call(codeUrl("students", ada.id), "POST")).status).toBe(403);
  // the child's invoice is read, and paying it by card takes an account
  const invoice = await db.invoice.create({
    data: { tenantId: school.id, studentId: ada.id, periodId, invoiceNo: uniq("INV-"), totalAmount: 1000, lineItems: [] },
  });
  expect((await call(`${base()}/finance/invoices/${invoice.id}`)).status).toBe(200);
  expect((await call(`${base()}/finance/invoices/${invoice.id}/pay`, "POST", {})).status).toBe(403);
  expect((await call(`${base()}~${north}/portal/practice/children`)).status).toBe(403);
});

test("a wrong school, admission number or code is one answer, and guessing is stopped", async () => {
  const ada = await pupil();
  const code = await make("guardians", await guardian(ada));
  const answers = [
    await enter(ada.admissionNo, "AAAA-2222"),
    await enter("no-such-number", code),
    await enter(ada.admissionNo, code, { school: other.code }),
    await enter(ada.admissionNo, code, { school: "no-such-school" }),
  ];
  for (const res of answers) {
    expect(res.status).toBe(401);
    expect(res.json.error).toMatchObject({ code: "INVALID_CREDENTIALS" });
    expect(res.setCookies.map(parseSetCookie).filter((c) => c.value)).toEqual([]);
  }
  const ip = "203.0.113.77";
  const bo = await pupil();
  const statuses = [];
  for (let i = 0; i < 12; i++) statuses.push((await enter(bo.admissionNo, "AAAA-2222", { ip })).status);
  expect(statuses.filter((s) => s === 401)).toHaveLength(10);
  expect(statuses.slice(-2)).toEqual([429, 429]);
});

test("a new code, a stopped code and an ended term each close the sessions of the old one", async () => {
  const ada = await pupil();
  const id = await guardian(ada);
  const old = await make("guardians", id);
  const held = await signedIn(ada.admissionNo, old);

  const fresh = await make("guardians", id);
  expect((await whoAmI(held)).status).toBe(401);
  expect((await enter(ada.admissionNo, old)).status).toBe(401);
  const again = await signedIn(ada.admissionNo, fresh);

  const next = await db.academicPeriod.create({
    data: {
      tenantId: school.id,
      sessionId,
      kind: "TERM",
      ordinal: 2,
      label: "Second term",
      startDate: new Date("2047-01-05"),
      endDate: new Date("2047-03-20"),
    },
  });
  await currentTerm(next.id);
  expect((await whoAmI(again)).status).toBe(401);
  const ended = await enter(ada.admissionNo, fresh);
  expect([ended.status, ended.json.error.code]).toEqual([401, "CODE_ENDED"]);

  await currentTerm(periodId);
  expect((await whoAmI(again)).status).toBe(200);
  const stopped = await api(codeUrl("guardians", id), as("admin", { method: "DELETE" }));
  expect(stopped.status, stopped.text).toBe(200);
  expect((await whoAmI(again)).status).toBe(401);
  expect((await enter(ada.admissionNo, fresh)).status).toBe(401);
});

test("turning codes off, unlinking the child, archiving and expelling each stop it", async () => {
  const [ada, bo] = [await pupil(), await pupil()];
  const id = await guardian(ada, bo);
  const code = await make("guardians", id);
  const held = await signedIn(ada.admissionNo, code);

  await switches(false, true);
  expect((await whoAmI(held)).status).toBe(401);
  expect((await enter(ada.admissionNo, code)).status).toBe(401);
  await switches(true, true);

  await db.guardianLink.updateMany({
    where: { guardianId: id, studentId: bo.id },
    data: { status: "REVOKED", isPrimary: false, revokedAt: new Date() },
  });
  expect(await childrenOf(held)).toEqual([ada.id]);
  expect((await enter(bo.admissionNo, code)).status).toBe(401);

  await db.guardianRecord.update({ where: { id }, data: { archivedAt: new Date() } });
  expect((await whoAmI(held)).status).toBe(401);
  expect((await enter(ada.admissionNo, code)).status).toBe(401);

  const cy = await pupil();
  const own = await make("students", cy.id);
  const pupilSession = await signedIn(cy.admissionNo, own);
  expect((await whoAmI(pupilSession)).json.data.memberships[0]).toMatchObject({ role: "STUDENT" });
  await db.studentRecord.update({ where: { id: cy.id }, data: { standing: "EXPELLED" } });
  expect((await whoAmI(pupilSession)).status).toBe(401);
  expect((await enter(cy.admissionNo, own)).status).toBe(401);
});

test("who may make one: the school's administrator, and a campus administrator only for a family wholly at their campus", async () => {
  const [mine, theirs] = [await pupil(north), await pupil(south)];
  const local = await guardian(mine);
  const mixed = await guardian(mine, theirs);
  const away = await guardian(theirs);
  expect((await post(codeUrl("guardians", local), "teacher")).status).toBe(403);
  expect((await post(codeUrl("guardians", local), "adminOther")).status).toBe(403);
  await make("guardians", local, "campusNorth");
  await make("students", mine.id, "campusNorth");
  const refused = await post(codeUrl("guardians", mixed), "campusNorth");
  expect([refused.status, refused.json.error.code]).toEqual([403, "OTHER_CAMPUSES"]);
  expect((await post(codeUrl("guardians", away), "campusNorth")).status).toBe(404);
  expect((await post(codeUrl("students", theirs.id), "campusNorth")).status).toBe(404);
});

test("none is made where codes are off, there is no current term, or the person has a real account", async () => {
  const ada = await pupil();
  const id = await guardian(ada);
  await switches(false, false);
  expect((await post(codeUrl("guardians", id), "admin")).json.error.code).toBe("CODES_OFF");
  await switches(true, true);
  await db.academicPeriod.updateMany({ where: { tenantId: school.id }, data: { isCurrent: false } });
  expect((await post(codeUrl("guardians", id), "admin")).json.error.code).toBe("NO_CURRENT_TERM");
  await currentTerm(periodId);
  await db.guardianRecord.update({ where: { id }, data: { userId: people.realParent.id } });
  try {
    const res = await post(codeUrl("guardians", id), "admin");
    expect([res.status, res.json.error.code]).toEqual([409, "HAS_ACCOUNT"]);
    expect(await db.accessCode.count({ where: { guardianId: id } })).toBe(0);
  } finally {
    await db.guardianRecord.update({ where: { id }, data: { userId: null } });
  }
});

test("linking a real account replaces the code: it stops, and the code account leaves the school", async () => {
  const ada = await pupil();
  const id = await guardian(ada);
  const code = await make("guardians", id);
  const held = await signedIn(ada.admissionNo, code);
  const codeUser = (await db.guardianRecord.findUniqueOrThrow({ where: { id } })).userId!;

  // the Users page never lists a code account
  const members = (await api(`${base()}/members?limit=100`, as("admin"))).json.data.members as { userId: string }[];
  expect(members.map((m) => m.userId)).not.toContain(codeUser);

  const user = await createUser({ name: "Real Guardian" });
  await addMembership(user.id, school.id, Role.PARENT);
  const linked = await post(`${base()}/people/guardians/${id}/link-account`, "admin", { userId: user.id });
  expect(linked.status, linked.text).toBeLessThan(300);
  expect((await whoAmI(held)).status).toBe(401);
  expect((await enter(ada.admissionNo, code)).status).toBe(401);
  const gone = await db.tenantMembership.findUniqueOrThrow({ where: { userId_tenantId: { userId: codeUser, tenantId: school.id } } });
  expect(gone.deactivatedAt).not.toBeNull();
  expect((await post(codeUrl("guardians", id), "admin")).json.error.code).toBe("HAS_ACCOUNT");
});

test("a class's slips give each guardian one code, and keep the ones already held", async () => {
  await db.studentEnrollment.deleteMany({ where: { classArmId: armId } });
  const [ada, bo, cy] = [await pupil(north, true), await pupil(north, true), await pupil(north, true)];
  await guardian(ada, bo);
  const url = `${base()}/academics/arms/${armId}/access-slips`;
  const first = await post(url, "campusNorth", { for: "guardian" });
  expect(first.status, first.text).toBe(201);
  const slips = first.json.data as { code: string | null; note: string | null; pupils: { admissionNo: string }[]; name: string }[];
  expect(slips).toHaveLength(2);
  const family = slips.find((s) => s.code)!;
  expect(family.pupils.map((p) => p.admissionNo).sort()).toEqual([ada.admissionNo, bo.admissionNo].sort());
  expect(slips.find((s) => !s.code)!.note).toContain("No guardian");
  await signedIn(bo.admissionNo, family.code!);

  const second = await post(url, "admin", { for: "guardian" });
  expect(second.json.data.find((s: { note: string | null }) => s.note?.includes("Already has a code"))).toBeTruthy();
  await signedIn(ada.admissionNo, family.code!);

  const own = await post(url, "admin", { for: "student" });
  expect(own.json.data.filter((s: { code: string | null }) => s.code)).toHaveLength(3);
  await signedIn(
    cy.admissionNo,
    own.json.data.find((s: { pupils: { admissionNo: string }[] }) => s.pupils[0].admissionNo === cy.admissionNo).code,
  );
  expect((await post(url, "teacher", { for: "guardian" })).status).toBe(403);
});
