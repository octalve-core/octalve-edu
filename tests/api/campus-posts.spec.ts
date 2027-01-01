import "../support/env";
import { Permission, Role } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { SAAS_URL } from "../support/env";
import {
  addMembership,
  addPost,
  createTenant,
  createUser,
  db,
  deactivateMembership,
  reactivateMembership,
  removeCreatedTenants,
  seedInstance,
  type TestTenant,
  type TestUser,
} from "../support/db";
import { api, cookieHeader, loginAs } from "../support/http";

// A person holds a role at each of several campuses and acts at one of them at a time (ADR 0019), over real HTTP. What each role may do is the subject of the campus specs, which the project
// `api-by-post` runs a second time through posts; here it is the address itself, and what must stay the school's whichever campus it names.

const SAAS = { baseUrl: SAAS_URL };
const NO_ACCESS = { data: null, meta: {}, error: { code: "FORBIDDEN", message: "You don't have access to this school." } };

let school: TestTenant;
let other: TestTenant;
let person: TestUser; // teaches at North, runs South
let bursar: TestUser; // works at North, keeps the books at South
let admin: TestUser;
let north: string;
let south: string;
let east: string;
const cookies: Record<string, string> = {};

async function cookieFor(user: TestUser) {
  const res = await loginAs(user, SAAS);
  expect(res.status, `sign-in of ${user.email}`).toBe(200);
  return cookieHeader(res.token!);
}
const at = (campusId: string | null) => (campusId === null ? school.code : `${school.code}~${campusId}`);
const ask = (address: string, path: string, who: string, extra: object = {}) =>
  api(`/api/v1/schools/${address}${path}`, { ...SAAS, cookie: cookies[who], ...extra });

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Three Campus School", campuses: ["North", "South", "East"] });
  other = await createTenant({ name: "Another School", campuses: ["Its Campus"] });
  [north, south, east] = school.campuses.map((campus) => campus.id);

  person = await createUser({ name: "Works Twice" });
  await addMembership(person.id, school.id, Role.TEACHING_STAFF, north);
  await addPost(person.id, school.id, Role.CAMPUS_ADMIN, south);
  bursar = await createUser({ name: "Keeps Books" });
  await addMembership(bursar.id, school.id, Role.NON_TEACHING_STAFF, north);
  await addPost(bursar.id, school.id, Role.NON_TEACHING_STAFF, south, [Permission.CAN_MANAGE_FINANCE]);
  admin = await createUser({ name: "Runs All" });
  await addMembership(admin.id, school.id, Role.ADMIN);

  cookies.person = await cookieFor(person);
  cookies.bursar = await cookieFor(bursar);
  cookies.admin = await cookieFor(admin);
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test.describe("the address says which role answers", () => {
  test("the school's code is the main role, the code with a campus is the post there; the school itself is the same", async () => {
    const main = await ask(at(null), "", "person");
    expect(main.status).toBe(200);
    expect(main.json.data).toMatchObject({ school: { code: school.code, name: school.name }, role: "TEACHING_STAFF", campusId: north });

    const post = await ask(at(south), "", "person");
    expect(post.status).toBe(200);
    expect(post.json.data).toMatchObject({ school: { code: school.code, name: school.name }, role: "CAMPUS_ADMIN", campusId: south });

    // A program that rewrites the sign as its code reaches the same role.
    const encoded = await ask(`${school.code}%7E${south}`, "", "person");
    expect(encoded.status).toBe(200);
    expect(encoded.json.data).toMatchObject({ role: "CAMPUS_ADMIN", campusId: south });
  });

  test("each role opens what it may open, and lends nothing to the other", async () => {
    // The members of a campus are its administrator's to see: the post may, the teacher's main role may not.
    expect((await ask(at(south), "/members", "person")).status).toBe(200);
    expect((await ask(at(null), "/members", "person")).status).toBe(403);
    // A permission belongs to the role it was given with: an empty fee is wrong at the post, and not theirs to write in the main role.
    expect((await ask(at(south), "/finance/fee-structures", "bursar", { body: {} })).status).toBe(400);
    expect((await ask(at(null), "/finance/fee-structures", "bursar", { body: {} })).status).toBe(403);
  });

  test("a campus where the person holds no post answers like a school they do not belong to, to the byte", async () => {
    const stranger = await ask(other.code, "", "person");
    expect([stranger.status, stranger.json]).toEqual([403, NO_ACCESS]);
    const addresses = {
      "the campus of the main role": at(north),
      "a campus of the school without a post": at(east),
      "another school's campus": at(other.campuses[0].id),
      "a campus that does not exist": at("cm0000000000000000000000"),
      "no campus after the sign": `${school.code}~`,
      "two campuses": `${at(south)}~${north}`,
      "the campus before the school": `${south}~${school.code}`,
    };
    for (const [what, address] of Object.entries(addresses)) {
      const refused = await ask(address, "", "person");
      expect([refused.status, refused.json], what).toEqual([403, NO_ACCESS]);
    }
    // The school's administrator has the whole school under its code, and holds no post.
    expect((await ask(at(south), "", "admin")).json).toEqual(NO_ACCESS);
  });

  test("ending the post closes its address at the next request, and leaves the main role", async () => {
    const user = await createUser({ name: "Leaves East" });
    await addMembership(user.id, school.id, Role.TEACHING_STAFF, north);
    const post = await addPost(user.id, school.id, Role.TEACHING_STAFF, east);
    cookies.leaver = await cookieFor(user);
    expect((await ask(at(east), "", "leaver")).status).toBe(200);

    // Deactivating the person closes both; bringing them back opens both.
    await deactivateMembership(user.id, school.id);
    expect((await ask(at(east), "", "leaver")).json).toEqual(NO_ACCESS);
    expect((await ask(at(null), "", "leaver")).json).toEqual(NO_ACCESS);
    await reactivateMembership(user.id, school.id);
    expect((await ask(at(east), "", "leaver")).status).toBe(200);

    await db.staffPost.delete({ where: { id: post.id } });
    expect((await ask(at(east), "", "leaver")).json).toEqual(NO_ACCESS);
    expect((await ask(at(null), "", "leaver")).status).toBe(200);
  });
});

test("the numbers of invoices and receipts written at a post carry the school's code, and no campus", async () => {
  const session = await db.academicSession.create({
    data: {
      tenantId: school.id,
      label: "2026/2027",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-20"),
      status: "ACTIVE",
    },
  });
  const period = await db.academicPeriod.create({
    data: {
      tenantId: school.id,
      sessionId: session.id,
      kind: "TERM",
      ordinal: 1,
      label: "First Term",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
      isCurrent: true,
    },
  });
  const group = await db.classGroup.create({ data: { tenantId: school.id, campusId: south, name: "Primary 1", sortOrder: 1 } });
  const arm = await db.classArm.create({ data: { tenantId: school.id, classGroupId: group.id, name: "A" } });
  const pupil = await db.studentRecord.create({
    data: {
      tenantId: school.id,
      campusId: south,
      firstName: "Ada",
      lastName: "South",
      dateOfBirth: new Date("2015-02-02"),
      admissionNo: "POST/001",
    },
  });
  await db.studentEnrollment.create({
    data: { tenantId: school.id, sessionId: session.id, classArmId: arm.id, studentId: pupil.id, status: "ACTIVE" },
  });
  await db.feeStructure.create({ data: { tenantId: school.id, periodId: period.id, name: "Tuition", amount: 5000 } });

  const made = await ask(at(south), "/finance/invoices", "bursar", { body: { periodId: period.id } });
  expect([made.status, made.json.data?.created]).toEqual([201, 1]);
  const invoice = await db.invoice.findFirstOrThrow({ where: { tenantId: school.id, studentId: pupil.id } });
  const code = school.code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const year = new Date().getFullYear();
  expect(invoice.invoiceNo).toMatch(new RegExp(`^INV-${code}-\\d{4}-\\d{4}$`));

  const paid = await ask(at(south), `/finance/invoices/${invoice.id}/manual-payment`, "bursar", {
    body: { amount: 1000, channel: "cash" },
  });
  expect(paid.status).toBe(201);
  expect(paid.json.data.receiptNo).toBe(`RCP-${code}-${year}-0001`);
});
