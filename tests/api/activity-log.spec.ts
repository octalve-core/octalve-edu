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

// Task 0109: a school's administrators read their own school's audit log, over HTTP.

const SAAS = { baseUrl: SAAS_URL };

let school: TestTenant;
let other: TestTenant;
let admin: TestUser;
let bola: TestUser;
let stranger: TestUser;

// Signing in writes its own row, so each person signs in once, before the log is emptied and filled with the rows of these tests.
const cookies = new Map<string, string>();
async function cookieFor(user: TestUser) {
  const kept = cookies.get(user.id);
  if (kept) return kept;
  const res = await loginAs(user, SAAS);
  expect(res.status).toBe(200);
  cookies.set(user.id, cookieHeader(res.token!));
  return cookies.get(user.id)!;
}

const read = async (user: TestUser, query = "", at: TestTenant = school) =>
  api(`/api/v1/schools/${at.code}/activity${query}`, { ...SAAS, cookie: await cookieFor(user) });

const row = (tenantId: string, actorUserId: string, action: string, createdAt: string, extra: Record<string, unknown> = {}) =>
  db.auditLog.create({
    data: { tenantId, actorUserId, action, targetType: "Thing", targetId: "thing-1", createdAt: new Date(createdAt), ...extra },
  });

const actionsOf = (res: { json: { data: { items: { action: string }[] } } }) => res.json.data.items.map((i) => i.action);

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Ledger Academy" });
  other = await createTenant({ name: "Elsewhere School" });
  await db.schoolSettings.update({ where: { tenantId: school.id }, data: { timeZone: "Pacific/Auckland" } });
  admin = await createUser({ name: "Ada Admin" });
  await addMembership(admin.id, school.id, Role.ADMIN);
  bola = await createUser({ name: "Bola Bursar" });
  await addMembership(bola.id, school.id, Role.NON_TEACHING_STAFF);
  stranger = await createUser({ name: "Sade Stranger" });
  await addMembership(stranger.id, other.id, Role.ADMIN);

  await cookieFor(admin);
  await db.auditLog.deleteMany({ where: { tenantId: { in: [school.id, other.id] } } });
  // 13:00 UTC on 1 March is already 2 March in Auckland.
  await row(school.id, admin.id, "TEST_FIRST", "2030-03-01T13:00:00Z", { beforeValue: { token: "do-not-show", kept: 1 } });
  await row(school.id, bola.id, "TEST_SECOND", "2030-03-03T01:00:00Z", { reason: "A correction" });
  await row(school.id, "system.paystack", "TEST_THIRD", "2030-03-04T01:00:00Z");
  await row(other.id, stranger.id, "TEST_ELSEWHERE", "2030-03-02T01:00:00Z");
});

test.afterAll(async () => {
  await removeCreatedTenants();
});

test("newest first, this school only, names without e-mail addresses, secrets hidden", async () => {
  const res = await read(admin);
  expect(res.status).toBe(200);
  expect(actionsOf(res)).toEqual(["TEST_THIRD", "TEST_SECOND", "TEST_FIRST"]);
  expect(res.json.data.items.map((i: { actor: string }) => i.actor)).toEqual(["Online payment (Paystack)", "Bola Bursar", "Ada Admin"]);
  expect(res.json.data.items[2].before).toEqual({ token: "hidden", kept: 1 });
  expect(res.json.data.actions.map((a: { action: string }) => a.action)).toEqual(["TEST_FIRST", "TEST_SECOND", "TEST_THIRD"]);
  expect(res.text).not.toContain(admin.email);
  expect(res.text).not.toContain(bola.email);
  expect(res.text).not.toContain("do-not-show");
});

test("filtered by kind, by person and by the school's own day", async () => {
  expect(actionsOf(await read(admin, "?action=TEST_SECOND"))).toEqual(["TEST_SECOND"]);
  expect(actionsOf(await read(admin, "?actor=bola"))).toEqual(["TEST_SECOND"]);
  expect(actionsOf(await read(admin, "?actor=paystack"))).toEqual(["TEST_THIRD"]);
  // somebody who is only in another school's log is nobody here
  expect(actionsOf(await read(admin, "?actor=Sade"))).toEqual([]);
  expect(actionsOf(await read(admin, "?from=2030-03-02&to=2030-03-02"))).toEqual(["TEST_FIRST"]);
  expect((await read(admin, "?from=2030-02-30")).status).toBe(400);
});

test("pages by cursor", async () => {
  const first = await read(admin, "?limit=2");
  expect(actionsOf(first)).toEqual(["TEST_THIRD", "TEST_SECOND"]);
  const next = first.json.meta.nextCursor;
  expect(next).toBeTruthy();
  const second = await read(admin, `?limit=2&after=${next}`);
  expect(actionsOf(second)).toEqual(["TEST_FIRST"]);
  expect(second.json.meta.nextCursor).toBeNull();
  expect(second.json.data.actions).toBeUndefined();
});

test("for the whole school's administrators and nobody else", async () => {
  expect((await api(`/api/v1/schools/${school.code}/activity`, SAAS)).status).toBe(401);
  for (const role of [Role.CAMPUS_ADMIN, Role.TEACHING_STAFF, Role.NON_TEACHING_STAFF, Role.PARENT, Role.STUDENT]) {
    const person = await createUser();
    await addMembership(person.id, school.id, role, role === Role.CAMPUS_ADMIN ? school.campuses[0].id : null);
    expect((await read(person)).status, role).toBe(403);
  }
  expect((await read(stranger)).status).toBe(403);
});
