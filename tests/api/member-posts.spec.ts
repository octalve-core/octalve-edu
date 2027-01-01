import "../support/env";
import { Permission, Role } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { addMembership, addPost, createTenant, createUser, db, removeCreatedTenants, seedInstance, type TestTenant, type TestUser } from "../support/db"; // prettier-ignore
import { SAAS_URL } from "../support/env";
import { api, cookieHeader, loginAs } from "../support/http";

// Giving, changing and ending the role a person has at a further campus, over real HTTP (task 0103, ADR 0019): who may, what is refused and in which words, and what the lists tell whom. The
// rules themselves, and what a change of the main role does, are in integration/member-posts.spec.ts.

const SAAS = { baseUrl: SAAS_URL };
let school: TestTenant;
let other: TestTenant;
let north: string;
let south: string;
let east: string;
let person: TestUser; // teaches at North
const users: Record<string, TestUser> = {};
const cookies: Record<string, string> = {};

async function signedIn(who: string, role: Role, campusId: string | null = null, tenant = school) {
  const user = await createUser({ name: who });
  await addMembership(user.id, tenant.id, role, campusId);
  const res = await loginAs(user, SAAS);
  expect(res.status, `sign-in of ${who}`).toBe(200);
  users[who] = user;
  cookies[who] = cookieHeader(res.token!);
}
const ask = (who: string | null, path: string, extra: object = {}, address = school.code) =>
  api(`/api/v1/schools/${address}${path}`, { ...SAAS, ...(who ? { cookie: cookies[who] } : {}), ...extra });
const patch = (who: string | null, body: unknown, userId = person.id) => ask(who, `/members/${userId}/posts`, { method: "PATCH", body });
const end = (who: string, campusId: string, userId = person.id, address = school.code) =>
  ask(who, `/members/${userId}/posts/${campusId}`, { method: "DELETE" }, address);
const teachAt = (campusId: string) => ({ campusId, role: "TEACHING_STAFF" });
const held = () => db.staffPost.count({ where: { tenantId: school.id, userId: person.id } });

test.beforeAll(async () => {
  await seedInstance();
  school = await createTenant({ name: "Many Places School", campuses: ["Northgate", "Southgate", "Eastgate"] });
  other = await createTenant({ name: "Another School", campuses: ["Theirs"] });
  [north, south, east] = school.campuses.map((campus) => campus.id);
  await signedIn("admin", Role.ADMIN);
  await signedIn("runsNorth", Role.CAMPUS_ADMIN, north);
  await signedIn("runsSouth", Role.CAMPUS_ADMIN, south);
  await signedIn("teacher", Role.TEACHING_STAFF, north);
  await signedIn("outsider", Role.ADMIN, null, other);
});
test.beforeEach(async () => {
  person = await createUser({ name: "Tola Ade" });
  await addMembership(person.id, school.id, Role.TEACHING_STAFF, north);
});
test.afterAll(async () => {
  await removeCreatedTenants();
});

test("a school administrator gives, changes and ends a role, and its address opens and closes with it", async () => {
  const { token } = await loginAs(person, SAAS);
  cookies.person = cookieHeader(token!);
  const atSouth = () => ask("person", "", {}, `${school.code}~${south}`);
  expect((await atSouth()).status).toBe(403);

  const given = await patch("admin", { posts: [{ ...teachAt(south), permissions: ["CAN_MANAGE_FINANCE"] }, teachAt(east)] });
  expect(given.status).toBe(200);
  expect(given.json.data).toEqual({
    changed: 2,
    approvesNothingAt: [],
    lessonsLeft: [],
    posts: [
      { campusId: east, campusName: "Eastgate", role: "TEACHING_STAFF", permissions: [] },
      { campusId: south, campusName: "Southgate", role: "TEACHING_STAFF", permissions: ["CAN_MANAGE_FINANCE"] },
    ],
  });
  expect((await atSouth()).json.data).toMatchObject({ role: "TEACHING_STAFF", campusId: south });

  expect((await patch("admin", { posts: [teachAt(east)] })).json.data.changed).toBe(0);
  expect((await end("admin", south)).json.data).toEqual({ ended: true, lessons: 0 });
  expect((await atSouth()).status).toBe(403);
  const again = await end("admin", south);
  expect([again.status, again.json.error.code]).toEqual([404, "NOT_FOUND"]);
  expect(await held()).toBe(1); // the one at East stands
});

test("nobody but the school's administrator gives a role", async () => {
  expect((await patch(null, { posts: [teachAt(south)] })).status).toBe(401);
  for (const who of ["runsNorth", "runsSouth", "teacher", "outsider"]) {
    const res = await patch(who, { posts: [teachAt(south)] });
    expect([who, res.status, res.json.error.message]).toEqual([who, 403, "You don't have access to this school."]);
  }
  for (const id of [users.outsider.id, "cm0000000000000000000000", "not%20an%20id"]) {
    const res = await patch("admin", { posts: [teachAt(south)] }, id);
    expect([res.status, res.json.error]).toEqual([404, { code: "NOT_FOUND", message: "No such member." }]);
  }
  expect((await patch("admin", { posts: [teachAt(south)] }, users.admin.id)).json.error.code).toBe("SELF");
  expect(await held()).toBe(0);
});

test("a request that cannot be is refused beside the campus it is about, and nothing of it is written", async () => {
  const refused = async (posts: unknown, extra: object = {}) => {
    const res = await patch("admin", { posts, ...extra });
    return [res.status, res.json.error?.code, res.json.error?.details?.[0]?.path];
  };
  expect(await refused([])).toEqual([400, "VALIDATION", "body.posts"]);
  expect(await refused([teachAt(south), teachAt(south)])).toEqual([400, "VALIDATION", "body.posts"]);
  expect(await refused([{ campusId: south, role: "ADMIN" }])).toEqual([400, "VALIDATION", "body.posts.0.role"]);
  expect((await refused([{ ...teachAt(south), userId: users.admin.id }]))[0]).toBe(400);
  expect((await refused([teachAt(south)], { tenantId: other.id }))[0]).toBe(400);
  expect(await refused([teachAt(south), teachAt(other.campuses[0].id)])).toEqual([400, "VALIDATION", "body.posts.1.campusId"]);
  expect(await refused([teachAt(south), teachAt(north)])).toEqual([409, "MAIN_CAMPUS", "body.posts.1.campusId"]);
  expect(await held()).toBe(0);
});

test("making somebody a campus administrator needs the password of who asks, once for all the campuses", async () => {
  const posts = [
    { campusId: south, role: "CAMPUS_ADMIN" },
    { campusId: east, role: "CAMPUS_ADMIN" },
  ];
  const without = await patch("admin", { posts });
  expect([without.status, without.json.error.code, without.json.error.details[0].path]).toEqual([400, "PROOF_NEEDED", "body.stepUp.value"]);
  const wrong = await patch("admin", { posts, stepUp: { type: "password", value: "not the password" } });
  expect([wrong.status, wrong.json.error.code]).toEqual([403, "WRONG_PASSWORD"]);
  expect(await held()).toBe(0);
  const right = await patch("admin", { posts, stepUp: { type: "password", value: users.admin.password } });
  expect([right.status, right.json.data.changed]).toEqual([200, 2]);
  // what they hold already needs no proof again
  expect((await patch("admin", { posts: [posts[0], teachAt(east)] })).json.data.changed).toBe(1);
});

test("a campus administrator ends a role at their own campus, below their own level, and is told of no other", async () => {
  await addPost(person.id, school.id, Role.TEACHING_STAFF, south);
  await addPost(person.id, school.id, Role.TEACHING_STAFF, east);
  const leads = await createUser({ name: "Leads South" });
  await addMembership(leads.id, school.id, Role.TEACHING_STAFF, north);
  await addPost(leads.id, school.id, Role.CAMPUS_ADMIN, south);

  const elsewhere = await end("runsSouth", east);
  expect([elsewhere.status, elsewhere.json.error.message]).toEqual([404, "No such member."]);
  expect((await end("runsSouth", north)).status).toBe(404);
  expect((await end("runsSouth", south, leads.id)).status).toBe(403);
  expect((await end("teacher", south)).status).toBe(403);
  expect((await end("runsSouth", south)).json.data).toEqual({ ended: true, lessons: 0 });
  expect((await end("runsSouth", south)).status).toBe(404);
  expect(await held()).toBe(1);
});

test("the list: an administrator sees every role, a campus administrator the one held at their campus and only that there is another", async () => {
  await addPost(person.id, school.id, Role.NON_TEACHING_STAFF, south, [Permission.CAN_PUBLISH_CONTENT]);
  const find = async (who: string, query = "") => {
    const res = await ask(who, `/members?limit=50${query}`);
    expect(res.status).toBe(200);
    return { row: (res.json.data.members as { userId: string }[]).find((row) => row.userId === person.id), text: JSON.stringify(res.json) };
  };
  expect((await find("admin")).row).toMatchObject({
    role: "TEACHING_STAFF",
    campusId: north,
    here: "main",
    elsewhere: true,
    posts: [{ campusId: south, campusName: "Southgate", role: "NON_TEACHING_STAFF", permissions: ["CAN_PUBLISH_CONTENT"] }],
  });

  const atSouth = await find("runsSouth");
  expect(atSouth.row).toMatchObject({ role: "NON_TEACHING_STAFF", campusId: south, permissions: ["CAN_PUBLISH_CONTENT"], here: "post", elsewhere: true, posts: [] }); // prettier-ignore
  const atNorth = await find("runsNorth");
  expect(atNorth.row).toMatchObject({ role: "TEACHING_STAFF", campusId: north, permissions: [], here: "main", elsewhere: true, posts: [] });
  for (const [text, hidden] of [
    [atSouth.text, [north, east, "Northgate", "Eastgate"]],
    [atNorth.text, [south, east, "Southgate", "Eastgate"]],
  ] as const)
    // prettier-ignore
    for (const word of hidden) expect(text).not.toContain(word);

  // the campus and the role asked for are those of one and the same role
  expect((await find("admin", `&campusId=${south}&role=NON_TEACHING_STAFF`)).row).toBeDefined();
  expect((await find("admin", `&campusId=${south}&role=TEACHING_STAFF`)).row).toBeUndefined();
  expect((await find("admin", `&campusId=${east}`)).row).toBeUndefined();
  expect((await find("runsSouth", "&role=TEACHING_STAFF")).row).toBeUndefined();
});

test("a campus administrator does not stop somebody who works at another campus too", async () => {
  await addPost(person.id, school.id, Role.TEACHING_STAFF, south);
  for (const who of ["runsNorth", "runsSouth"]) {
    const res = await ask(who, `/members/${person.id}/deactivate`, { method: "POST", body: {} });
    expect([who, res.status, res.json.error.code]).toEqual([who, 403, "WORKS_ELSEWHERE"]);
  }
  const moved = await ask("admin", `/members/${person.id}`, { method: "PATCH", body: { campusId: south } });
  expect([moved.status, moved.json.error.code, moved.json.error.details[0].path]).toEqual([409, "POST_AT_CAMPUS", "body.campusId"]);
  expect((await ask("admin", `/members/${person.id}/deactivate`, { method: "POST", body: {} })).status).toBe(200);
});
