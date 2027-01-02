import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import {
  Role,
  addMembership,
  codeFor,
  createTenant,
  createUser,
  db,
  enableMfa,
  removeCreatedTenants,
  rewindMfa,
  seedInstance,
  type TestMfa,
  type TestTenant,
  type TestUser,
} from "../support/db";
import { api, cookieHeader, loginAs, sessionCookie } from "../support/http";

// Task 0109: what a school asks of its teachers and its administrators about two-step verification, over HTTP. Requests carry an empty body on purpose: somebody who is let
// through is answered about the body or the record, somebody held back is answered about two-step verification.

const SAAS = { baseUrl: SAAS_URL };
const HELD = [403, "TWO_STEP_REQUIRED"];

let school: TestTenant;
let other: TestTenant;
let admin: TestUser;
let adminWithMfa: TestUser;
let adminMfa: TestMfa;
let campusAdmin: TestUser;
let teacher: TestUser;

const path = (rest: string, at: TestTenant = school) => `/api/v1/schools/${at.code}${rest}`;
const answer = (res: { status: number; json: { error?: { code?: string } } }) => [res.status, res.json?.error?.code];

/// Signed in before they have two-step verification: the session stays good when it is set up afterwards.
async function cookieFor(user: TestUser) {
  const res = await loginAs(user, SAAS);
  expect(res.status).toBe(200);
  return cookieHeader(res.token!);
}

async function cookieForMfa(user: TestUser, secret: Buffer) {
  await rewindMfa(user.id);
  const first = await api("/api/v1/auth/login", { ...SAAS, method: "POST", body: { email: user.email, password: user.password } });
  const second = await api("/api/v1/auth/login/mfa", {
    ...SAAS,
    method: "POST",
    body: { challenge: first.json.data.challenge, code: codeFor(secret) },
  });
  expect(second.status).toBe(200);
  return cookieHeader(sessionCookie(second)!.value);
}

const teachersAsked = (on: boolean) => db.schoolSettings.update({ where: { tenantId: school.id }, data: { mfaRequiredForTeaching: on } });

const setAdminSwitch = async (cookie: string, on: boolean, user: TestUser, mfa: TestMfa) => {
  await rewindMfa(user.id);
  return api(path("/settings"), {
    ...SAAS,
    method: "PATCH",
    cookie,
    body: { changes: { mfaRequiredForAdmins: on }, stepUp: { type: "totp", value: codeFor(mfa.secret) } },
  });
};

const RECORD_ROUTES: [string, string][] = [
  ["POST", "/academics/arms/none/attendance"],
  ["POST", "/academics/results"],
  ["POST", "/academics/results/import"],
  ["POST", "/academics/results/transition"],
  ["PATCH", "/forms/none/responses/none/marking"],
  ["PATCH", "/lms/assignments/none/submissions/none/grade"],
  ["PUT", "/programs/none/assessments/none/scores"],
  ["PUT", "/programs/none/attendance"],
];

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Two Step Academy" });
  other = await createTenant({ name: "Easy Going School" });

  admin = await createUser();
  await addMembership(admin.id, school.id, Role.ADMIN);
  await addMembership(admin.id, other.id, Role.ADMIN);
  adminWithMfa = await createUser();
  await addMembership(adminWithMfa.id, school.id, Role.ADMIN);
  adminMfa = await enableMfa(adminWithMfa.id);
  campusAdmin = await createUser();
  await addMembership(campusAdmin.id, school.id, Role.CAMPUS_ADMIN, school.campuses[0].id);
  teacher = await createUser();
  await addMembership(teacher.id, school.id, Role.TEACHING_STAFF, school.campuses[0].id);
});

test.afterAll(async () => {
  await removeCreatedTenants();
});

test.describe("teaching staff, when the school asks", () => {
  test.beforeAll(() => teachersAsked(true));

  for (const [method, rest] of RECORD_ROUTES) {
    test(`${method} ${rest} waits for two-step verification`, async () => {
      const cookie = await cookieFor(teacher);
      const res = await api(path(rest), { ...SAAS, method, cookie, body: {} });
      expect(answer(res)).toEqual(HELD);
    });
  }

  test("reading is not held back, and a school that does not ask holds nobody", async () => {
    const cookie = await cookieFor(teacher);
    expect((await api(path("/academics/results"), { ...SAAS, cookie })).json?.error?.code).not.toBe("TWO_STEP_REQUIRED");
    await teachersAsked(false);
    const res = await api(path("/academics/results"), { ...SAAS, method: "POST", cookie, body: {} });
    expect(res.status).toBe(400);
    await teachersAsked(true);
  });

  test("a teacher who has set it up is not held back", async () => {
    const enrolled = await createUser();
    await addMembership(enrolled.id, school.id, Role.TEACHING_STAFF, school.campuses[0].id);
    const mfa = await enableMfa(enrolled.id);
    const cookie = await cookieForMfa(enrolled, mfa.secret);
    const res = await api(path("/academics/results"), { ...SAAS, method: "POST", cookie, body: {} });
    expect(res.status).toBe(400);
  });
});

test.describe.serial("administrators, once the school turns it on", () => {
  test("off to start with: an administrator without it has the school", async () => {
    const cookie = await cookieFor(admin);
    const res = await api(path("/settings"), { ...SAAS, cookie });
    expect(res.status).toBe(200);
    expect(res.json.data.settings.mfaRequiredForAdmins).toBe(false);
  });

  test("only somebody who has it can turn it on", async () => {
    const cookie = await cookieFor(admin);
    const res = await api(path("/settings"), {
      ...SAAS,
      method: "PATCH",
      cookie,
      body: { changes: { mfaRequiredForAdmins: true }, stepUp: { type: "password", value: admin.password } },
    });
    expect(answer(res)).toEqual([409, "ENROL_FIRST"]);
    const row = await db.schoolSettings.findUniqueOrThrow({ where: { tenantId: school.id } });
    expect(row.mfaRequiredForAdmins).toBe(false);
  });

  test("on: administrators and campus administrators without it have Account and nothing of the school", async () => {
    const held = await cookieFor(admin);
    const campus = await cookieFor(campusAdmin);
    const on = await setAdminSwitch(await cookieForMfa(adminWithMfa, adminMfa.secret), true, adminWithMfa, adminMfa);
    expect(on.status).toBe(200);

    expect(answer(await api(path("/settings"), { ...SAAS, cookie: held }))).toEqual(HELD);
    expect(answer(await api(path("/people/students"), { ...SAAS, cookie: campus }))).toEqual(HELD);

    const page = await api(`/schools/${school.code}`, { ...SAAS, cookie: held });
    // Next answers a redirect from a page either as a 307 or, once it has begun to send, inside the body.
    expect(`${page.headers.get("location") ?? ""} ${page.text}`).toContain("/account?setup=two-step");

    expect((await api("/api/v1/auth/me", { ...SAAS, cookie: held })).status).toBe(200);
    expect((await api("/account?setup=two-step", { ...SAAS, cookie: held })).status).toBe(200);
  });

  test("the same person's other school, and the teachers, are as before", async () => {
    const held = await cookieFor(admin);
    expect((await api(path("/settings", other), { ...SAAS, cookie: held })).status).toBe(200);
    const res = await api(path("/academics/results"), { ...SAAS, cookie: await cookieFor(teacher) });
    expect(res.json?.error?.code).not.toBe("TWO_STEP_REQUIRED");
  });

  test("setting it up opens the school again, in the same session", async () => {
    const later = await createUser();
    await addMembership(later.id, school.id, Role.ADMIN);
    const cookie = await cookieFor(later);
    expect(answer(await api(path("/settings"), { ...SAAS, cookie }))).toEqual(HELD);
    await enableMfa(later.id);
    expect((await api(path("/settings"), { ...SAAS, cookie })).status).toBe(200);
  });

  test("turning it off is a weakening, and both changes are in the history", async () => {
    const cookie = await cookieForMfa(adminWithMfa, adminMfa.secret);
    const off = await setAdminSwitch(cookie, false, adminWithMfa, adminMfa);
    expect(off.status).toBe(200);
    expect(off.json.data.deltas[0].isWeakeningSecurity).toBe(true);
    const history = await db.settingsChangeAudit.findMany({
      where: { tenantId: school.id, field: "mfaRequiredForAdmins" },
      orderBy: { createdAt: "asc" },
    });
    expect(history.map((h) => h.toValue)).toEqual(["true", "false"]);
  });
});
