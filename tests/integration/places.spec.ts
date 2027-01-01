import "../support/env";
import { test, expect } from "@playwright/test";
import { Permission } from "@prisma/client";
import {
  Role,
  addMembership,
  addPost,
  createTenant,
  createUser,
  db,
  deactivateMembership,
  reactivateMembership,
  removeCreatedTenants,
  type TestTenant,
} from "../support/db";
import { isPlatformAdmin, placesOf } from "@/lib/auth/places";
import { forUser } from "@/lib/tenant/for-tenant";

// Where a person works (lib/auth/places.ts, ADR 0019), for the sidebar's switcher and the front door: read as `app_user`, under row-level security. The names of the campuses belong to the
// schools, so they are read inside each school, and only for somebody with more than one place in it.

let a: TestTenant;
let b: TestTenant;
const campus = (school: TestTenant, name: string) => school.campuses.find((one) => one.name === name)!.id;

test.beforeAll(async () => {
  a = await createTenant({ name: "Greenfield Academy", campuses: ["North", "South", "East"] });
  b = await createTenant({ name: "Hillcrest School", campuses: ["Main", "Annex"] });
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test("somebody with one role in a school has one place there, and no campus is named", async () => {
  const user = await createUser();
  await addMembership(user.id, a.id, Role.TEACHING_STAFF, campus(a, "South"), [Permission.CAN_MANAGE_FINANCE]);
  expect(await placesOf(user.id)).toEqual([
    {
      address: a.code,
      code: a.code,
      name: "Greenfield Academy",
      campus: null,
      role: "TEACHING_STAFF",
      permissions: ["CAN_MANAGE_FINANCE"],
    },
  ]);
});

test("the main role first, then the other campuses by name, each with its own role, permissions and address; schools in the order they were joined", async () => {
  const user = await createUser();
  await addMembership(user.id, b.id, Role.PARENT);
  await addMembership(user.id, a.id, Role.TEACHING_STAFF, campus(a, "North"));
  await addPost(user.id, a.id, Role.CAMPUS_ADMIN, campus(a, "South"));
  await addPost(user.id, a.id, Role.NON_TEACHING_STAFF, campus(a, "East"), [Permission.CAN_APPROVE_RESULTS]);

  const at = { code: a.code, name: "Greenfield Academy" };
  expect(await placesOf(user.id)).toEqual([
    { address: b.code, code: b.code, name: "Hillcrest School", campus: null, role: "PARENT", permissions: [] },
    { ...at, address: a.code, campus: "North", role: "TEACHING_STAFF", permissions: [] },
    { ...at, address: `${a.code}~${campus(a, "East")}`, campus: "East", role: "NON_TEACHING_STAFF", permissions: ["CAN_APPROVE_RESULTS"] },
    { ...at, address: `${a.code}~${campus(a, "South")}`, campus: "South", role: "CAMPUS_ADMIN", permissions: [] },
  ]);
});

test("a main role that belongs to no campus is told by the school's name; the further campus by its own", async () => {
  const user = await createUser();
  await addMembership(user.id, a.id, Role.TEACHING_STAFF);
  await addPost(user.id, a.id, Role.CAMPUS_ADMIN, campus(a, "South"));
  expect((await placesOf(user.id)).map((place) => [place.address, place.campus])).toEqual([
    [a.code, null],
    [`${a.code}~${campus(a, "South")}`, "South"],
  ]);
});

test("roles at campuses of two schools: each school's names are read in that school", async () => {
  const user = await createUser();
  await addMembership(user.id, a.id, Role.TEACHING_STAFF, campus(a, "North"));
  await addPost(user.id, a.id, Role.TEACHING_STAFF, campus(a, "East"));
  await addMembership(user.id, b.id, Role.TEACHING_STAFF, campus(b, "Main"));
  await addPost(user.id, b.id, Role.CAMPUS_ADMIN, campus(b, "Annex"));
  expect((await placesOf(user.id)).map((place) => `${place.name}, ${place.campus}`)).toEqual([
    "Greenfield Academy, North",
    "Greenfield Academy, East",
    "Hillcrest School, Main",
    "Hillcrest School, Annex",
  ]);
});

test("a role that has ended, a deactivated membership and a suspended school leave the list at once", async () => {
  const user = await createUser();
  await addMembership(user.id, a.id, Role.TEACHING_STAFF, campus(a, "North"));
  await addPost(user.id, a.id, Role.CAMPUS_ADMIN, campus(a, "South"));
  const addresses = async () => (await placesOf(user.id)).map((place) => place.address);
  const both = [a.code, `${a.code}~${campus(a, "South")}`];
  expect(await addresses()).toEqual(both);

  await deactivateMembership(user.id, a.id);
  expect(await addresses()).toEqual([]);
  await reactivateMembership(user.id, a.id);
  expect(await addresses()).toEqual(both);

  await db.tenant.update({ where: { id: a.id }, data: { suspendedAt: new Date() } });
  try {
    expect(await addresses()).toEqual([]);
  } finally {
    await db.tenant.update({ where: { id: a.id }, data: { suspendedAt: null } });
  }

  await db.staffPost.deleteMany({ where: { userId: user.id } });
  // one place again: no campus is named
  expect((await placesOf(user.id)).map((place) => [place.address, place.campus])).toEqual([[a.code, null]]);
});

test("before any school is known a person reads their own roles, nobody else's, and no campus", async () => {
  const [one, other] = [await createUser(), await createUser()];
  for (const user of [one, other]) {
    await addMembership(user.id, a.id, Role.TEACHING_STAFF, campus(a, "North"));
    await addPost(user.id, a.id, Role.TEACHING_STAFF, campus(a, "South"));
  }
  const read = await forUser(one.id).transaction(async (tx) => ({
    posts: (await tx.staffPost.findMany({ select: { userId: true } })).map((post) => post.userId),
    campuses: await tx.campus.count(),
  }));
  expect(read).toEqual({ posts: [one.id], campuses: 0 });
});

test("the platform link is shown to platform administrators only", async () => {
  expect(await isPlatformAdmin((await createUser()).id)).toBe(false);
  expect(await isPlatformAdmin((await createUser({ platformAdmin: true })).id)).toBe(true);
  expect(await isPlatformAdmin("nobody")).toBe(false);
});
