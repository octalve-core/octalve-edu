import "../support/env";
import { test, expect } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import { Role, addMembership, createTenant, createUser, db, removeCreatedTenants, seedInstance, type TestTenant } from "../support/db";
import { api, cookieHeader, loginAs } from "../support/http";
import { hashInvitationToken, newInvitationToken } from "@/lib/invitations/token";

// A suspended member of staff is given no way in (tasks 0028 and 0086): their record is not invited, no sign-in is linked to it, and an invitation sent while they were in good
// standing is not accepted until the suspension is lifted. Over real HTTP.

const SAAS = { baseUrl: SAAS_URL };
let school: TestTenant;
let admin: string;
let counter = 0;
const uniq = (prefix: string) => `${prefix}${Date.now().toString(36)}${++counter}`;
const nextMonth = () => new Date(Date.now() + 30 * 86_400_000);
const staffUrl = (id: string) => `/api/v1/schools/${school.code}/people/staff/${id}`;
const post = (url: string, body: object) => api(url, { ...SAAS, cookie: admin, method: "POST", body });

const staffRecord = (suspended: boolean) =>
  db.staffRecord.create({
    data: {
      tenantId: school.id,
      category: "TEACHING",
      firstName: "Sam",
      lastName: uniq("Held"),
      email: `${uniq("staff")}@example.test`,
      standing: suspended ? "SUSPENDED" : "ACTIVE",
      standingUntil: suspended ? nextMonth() : null,
    },
  });

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Staff Sign-in School" });
  const user = await createUser({ name: "Sign-in Admin" });
  await addMembership(user.id, school.id, Role.ADMIN);
  const res = await loginAs(user, SAAS);
  expect(res.status).toBe(200);
  admin = cookieHeader(res.token!);
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test("a suspended member of staff's record is not invited, and no sign-in is linked to it", async () => {
  const record = await staffRecord(true);
  const invite = await post(`${staffUrl(record.id)}/invite`, {});
  expect(invite.status, invite.text).toBe(409);
  expect(invite.json.error.code).toBe("SUSPENDED");
  expect(await db.invitation.count({ where: { tenantId: school.id, staffRecordId: record.id } })).toBe(0);

  const member = await createUser({ name: "Spare Member" });
  await addMembership(member.id, school.id, Role.TEACHING_STAFF);
  const link = await post(`${staffUrl(record.id)}/link-account`, { userId: member.id });
  expect(link.status, link.text).toBe(409);
  expect(link.json.error.code).toBe("SUSPENDED");
  expect((await db.staffRecord.findUniqueOrThrow({ where: { id: record.id } })).userId).toBeNull();
});

test("an invitation sent before the suspension is not accepted, and works again once it is lifted", async () => {
  const record = await staffRecord(false);
  const token = newInvitationToken();
  const invitation = await db.invitation.create({
    data: {
      tenantId: school.id,
      email: record.email!,
      role: Role.TEACHING_STAFF,
      staffRecordId: record.id,
      tokenHash: hashInvitationToken(token),
      expiresAt: nextMonth(),
    },
  });
  await db.staffRecord.update({ where: { id: record.id }, data: { standing: "SUSPENDED", standingUntil: nextMonth() } });
  const body = { token, name: "Sam Held", password: uniq("Fresh-passphrase-") };
  const accept = () => api("/api/v1/invitations/accept", { ...SAAS, body });

  const held = await accept();
  expect(held.status, held.text).toBe(409);
  expect(held.json.error.code).toBe("SUSPENDED");
  expect(await db.user.count({ where: { email: record.email! } })).toBe(0);
  expect((await db.invitation.findUniqueOrThrow({ where: { id: invitation.id } })).acceptedAt).toBeNull();

  await db.staffRecord.update({ where: { id: record.id }, data: { standing: "ACTIVE", standingUntil: null } });
  const accepted = await accept();
  expect(accepted.status, accepted.text).toBe(200);
  expect((await db.staffRecord.findUniqueOrThrow({ where: { id: record.id } })).userId).not.toBeNull();
});
