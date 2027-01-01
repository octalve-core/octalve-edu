import "../support/env";
import { test, expect } from "@playwright/test";
import { PWNED_STUB_URL, SAAS_SETUP_TOKEN, SAAS_URL, UNSAFE_RLS_URL } from "../support/env";
import { createUser, db, resetDatabase, seedInstance, uniqueEmail, uniqueIp } from "../support/db";
import { api, cookieHeader, loginAs } from "../support/http";

// The first account of an installation for several schools (task 0096), over real HTTP: /setup makes its first platform administrator, once, on an empty database, and only while the server holds a
// SETUP_TOKEN. Two servers in that mode are under test: one with a token (SAAS_URL) and one without (UNSAFE_RLS_URL). A Solo install's set-up is tests/api/setup.spec.ts.

test.describe.configure({ mode: "serial" });
test.beforeEach(async () => {
  await resetDatabase();
});
test.afterAll(async () => {
  await resetDatabase();
  await seedInstance(); // leave the database usable for whatever runs next
});

const SETUP = "/api/v1/setup";
const SAAS = { baseUrl: SAAS_URL };
const NO_TOKEN = { baseUrl: UNSAFE_RLS_URL };
const PASSWORD = "correct-horse-battery-9";
const person = () => ({ name: "Amina Yusuf", email: uniqueEmail("platform"), password: PASSWORD });
const post = (body: Record<string, unknown>, opts: { token?: string; ip?: string; origin?: string | null } = {}) => {
  const { token = SAAS_SETUP_TOKEN, ...rest } = opts;
  return api(SETUP, { ...SAAS, ...rest, body, headers: { "x-setup-token": token } });
};
const goesTo = async (path: string, opts = SAAS) => {
  const res = await api(path, opts);
  const location = res.headers.get("location");
  return location ? new URL(location, opts.baseUrl).pathname : res.status;
};
const nothingMade = async () => {
  expect(await db.user.count()).toBe(0);
  expect(await db.tenant.count()).toBe(0);
  expect(await db.platformAuditLog.count()).toBe(0);
  expect(await db.systemSettings.count({ where: { setupComplete: true } })).toBe(0);
};

test("a server without a token offers no set-up, however empty: the page and the route are a 404, and nothing leads there", async () => {
  expect(await goesTo("/setup", NO_TOKEN)).toBe(404);
  const read = await api(SETUP, NO_TOKEN);
  expect([read.status, read.json.error.code]).toEqual([404, "NOT_FOUND"]);
  for (const token of ["", SAAS_SETUP_TOKEN]) {
    const res = await api(SETUP, { ...NO_TOKEN, body: { ...person(), setupToken: token }, headers: { "x-setup-token": token } });
    expect([res.status, res.json.error.code]).toEqual([404, "NOT_FOUND"]);
  }
  expect(await goesTo("/login", NO_TOKEN)).toBe(200);
  expect(await goesTo("/", NO_TOKEN)).toBe(200);
  await nothingMade();
});

test("an empty server with a token leads to the set-up, which asks for the token and for no school", async () => {
  for (const path of ["/", "/login"]) expect(await goesTo(path), path).toBe("/setup");
  expect((await api(SETUP, SAAS)).json.data).toEqual({ setupComplete: false, requiresToken: true });
  const page = await api("/setup", SAAS);
  expect(page.status).toBe(200);
  expect(page.text).toContain("creates the platform administrator");
  expect(page.text).toContain("Deployment setup token");
  expect(page.text).not.toContain("School name");
});

test("it makes one account, a platform administrator who belongs to no school, and that person can sign in and is led to the platform pages", async () => {
  const res = await post({ ...person(), email: "Amina@Platform.TEST" });
  expect(res.status, res.text).toBe(201);
  expect(res.json.data).toMatchObject({ admin: { name: "Amina Yusuf", email: "amina@platform.test" }, twoStepReady: true });
  expect(res.json.data).not.toHaveProperty("tenant");
  expect(res.text).not.toContain(PASSWORD);

  const [user, ...others] = await db.user.findMany();
  expect(others).toEqual([]);
  expect(user).toMatchObject({ id: res.json.data.admin.id, email: "amina@platform.test", name: "Amina Yusuf", isPlatformAdmin: true });
  expect(user.passwordHash).toMatch(/^\$2[aby]\$12\$/);
  expect(await db.tenant.count()).toBe(0);
  expect(await db.tenantMembership.count()).toBe(0);

  const log = await db.platformAuditLog.findMany();
  expect(log).toHaveLength(1);
  expect(log[0]).toMatchObject({ actorUserId: user.id, action: "PLATFORM_ADMIN_GRANTED", reason: "First set-up (/setup)" });
  for (const secret of [PASSWORD, SAAS_SETUP_TOKEN, user.passwordHash!]) expect(JSON.stringify(log)).not.toContain(secret);

  const login = await loginAs({ email: "amina@platform.test", password: PASSWORD }, SAAS);
  expect(login.status).toBe(200);
  const cookie = cookieHeader(login.token!);
  const home = await api("/dashboard", { ...SAAS, cookie });
  expect(new URL(home.headers.get("location")!, SAAS_URL).pathname).toBe("/platform");
  const platform = await api("/platform", { ...SAAS, cookie });
  expect(platform.status).toBe(200);
  expect(platform.text).toContain("Turn on two-step verification first");
});

test("the token is asked before anything else is done: without the right one nothing is written, and the password goes nowhere", async () => {
  const asked = async () => (await (await fetch(`${PWNED_STUB_URL}/__requests`)).json()) as unknown[];
  await fetch(`${PWNED_STUB_URL}/__requests`, { method: "DELETE" });
  const leaked = { ...person(), password: "password1234!" };
  for (const token of ["", "wrong", SAAS_SETUP_TOKEN.toUpperCase(), SAAS_SETUP_TOKEN.slice(0, -1), `${SAAS_SETUP_TOKEN}0`]) {
    const res = await post(leaked, { token, ip: uniqueIp() });
    expect([res.status, res.json.error.code], token).toEqual([401, "BAD_SETUP_TOKEN"]);
  }
  expect(await asked()).toEqual([]);
  await nothingMade();

  // The same password with the right token: now it is looked up, and refused for what it is.
  const res = await post(leaked);
  expect([res.status, res.json.error.code]).toEqual([400, "VALIDATION"]);
  expect(await asked()).toHaveLength(1);
  await nothingMade();
});

test("the token may come in the body, as the form sends it; a school named beside it makes none", async () => {
  const res = await api(SETUP, { ...SAAS, body: { ...person(), setupToken: SAAS_SETUP_TOKEN, schoolName: "Bright Future Academy" } });
  expect(res.status, res.text).toBe(201);
  expect(await db.tenant.count()).toBe(0);
});

test("five wrong tokens from one address are the last it may try for a while, the right one included", async () => {
  const ip = uniqueIp();
  for (let i = 0; i < 5; i++) expect((await post(person(), { token: `guess-${i}`, ip })).status).toBe(401);
  expect((await post(person(), { ip })).status).toBe(429);
  await nothingMade();
  expect((await post(person(), { ip: uniqueIp() })).status).toBe(201); // another address is not held up
});

for (const [label, wrong, message] of [
  ["a blank name", { name: "  " }, /name/i],
  ["an address that is none", { email: "amina" }, /email/i],
  ["a password that is too short", { password: "abc123" }, /at least 8/i],
] as const) {
  test(`${label} is refused, and nothing is written`, async () => {
    const res = await post({ ...person(), ...wrong });
    expect([res.status, res.json.error.code]).toEqual([400, "VALIDATION"]);
    expect(res.json.error.message).toMatch(message);
    await nothingMade();
  });
}

test("a request from another site is refused, with the right token too", async () => {
  for (const origin of [null, "https://elsewhere.example"]) {
    const res = await post(person(), { origin });
    expect([res.status, res.json.error.code]).toEqual([403, "CSRF"]);
  }
  await nothingMade();
});

test.describe("it runs once", () => {
  test("done, it is closed: a second attempt is refused, and the page leads to the sign-in", async () => {
    expect((await post(person())).status).toBe(201);
    const again = await post(person());
    expect([again.status, again.json.error.code]).toEqual([409, "ALREADY_COMPLETE"]);
    expect((await api(SETUP, SAAS)).json.data.setupComplete).toBe(true);
    expect(await goesTo("/setup")).toBe("/login");
    expect(await goesTo("/login")).toBe(200);
    expect(await db.user.count()).toBe(1);
    expect(await db.platformAuditLog.count()).toBe(1);
  });

  test("of two attempts at the same moment one succeeds", async () => {
    const results = await Promise.all([post(person()), post(person())]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await db.user.count({ where: { isPlatformAdmin: true } })).toBe(1);
    expect(await db.user.count()).toBe(1);
    expect(await db.platformAuditLog.count()).toBe(1);
  });

  test("an installation that has any account is past it, however that account was made", async () => {
    const someone = await createUser();
    await db.systemSettings.deleteMany({}); // nothing says that a set-up was done
    const res = await post(person());
    expect([res.status, res.json.error.code]).toEqual([409, "ALREADY_COMPLETE"]);
    expect((await api(SETUP, SAAS)).json.data.setupComplete).toBe(true);
    expect(await goesTo("/setup")).toBe("/login");
    expect(await goesTo("/")).toBe(200);
    expect((await db.user.findMany()).map((user) => [user.id, user.isPlatformAdmin])).toEqual([[someone.id, false]]);
  });
});
