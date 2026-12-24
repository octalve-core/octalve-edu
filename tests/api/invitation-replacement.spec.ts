import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import { Role, createTenant, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { api } from "../support/http";
import { member, type Person } from "../support/qbank-world";

// A new invitation revokes the open one for the same address, so it is held to the rule for revoking it: a campus administrator replaces only an invitation of
// their own campus, below their own level.

let school: TestTenant;
let admin: Person;
let campusAdmin: Person;
let north = "";
let south = "";

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Replacement School", campuses: ["North", "South"] });
  [north, south] = school.campuses.map((campus) => campus.id);
  admin = await member(school, Role.ADMIN, null, "Admin");
  campusAdmin = await member(school, Role.CAMPUS_ADMIN, north, "North Admin");
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

const invite = (who: Person, email: string, role: Role, campusId?: string) =>
  api(`/api/v1/schools/${school.code}/invitations`, {
    baseUrl: SAAS_URL,
    cookie: who.cookie,
    method: "POST",
    body: { email, role, ...(campusId ? { campusId } : {}) },
  });
const open = (email: string) =>
  db.invitation.findMany({ where: { tenantId: school.id, email, revokedAt: null }, select: { role: true, campusId: true } });

test("an invitation a campus administrator could not revoke is not replaced by theirs", async () => {
  const cases = [
    { email: "head@replacement.test", role: Role.ADMIN, campusId: undefined },
    { email: "south@replacement.test", role: Role.TEACHING_STAFF, campusId: south },
  ];
  for (const { email, role, campusId } of cases) {
    expect((await invite(admin, email, role, campusId)).status).toBe(201);
    const refused = await invite(campusAdmin, email, Role.TEACHING_STAFF);
    expect(refused.status, refused.text).toBe(409);
    expect(refused.json.error.code).toBe("OPEN_INVITATION");
    expect(await open(email)).toEqual([{ role, campusId: campusId ?? null }]);
  }
});

test("a campus administrator replaces their own campus's invitation", async () => {
  const email = "north@replacement.test";
  expect((await invite(admin, email, Role.TEACHING_STAFF, north)).status).toBe(201);
  const replaced = await invite(campusAdmin, email, Role.NON_TEACHING_STAFF);
  expect(replaced.status, replaced.text).toBe(201);
  expect(await open(email)).toEqual([{ role: Role.NON_TEACHING_STAFF, campusId: north }]);
});

test("a lapsed invitation is replaced, whoever sent it", async () => {
  const email = "lapsed@replacement.test";
  expect((await invite(admin, email, Role.TEACHING_STAFF, south)).status).toBe(201);
  await db.invitation.updateMany({ where: { tenantId: school.id, email }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  const replaced = await invite(campusAdmin, email, Role.TEACHING_STAFF);
  expect(replaced.status, replaced.text).toBe(201);
  expect(await open(email)).toEqual([{ role: Role.TEACHING_STAFF, campusId: north }]);
});
