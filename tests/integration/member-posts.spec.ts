import "../support/env";
import { Permission, Role } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { addMembership, addPost, createTenant, createUser, db, deactivateMembership, removeCreatedTenants, seedInstance, type TestTenant, type TestUser } from "../support/db"; // prettier-ignore
import type { TenantAuthContext } from "@/lib/auth/with-auth";
import { acceptInvitation } from "@/lib/invitations/service";
import { hashInvitationToken, newInvitationToken } from "@/lib/invitations/token";
import { endPost, setPosts, type PostChange } from "@/lib/members/posts";
import { changeMember, deactivateMember, reactivateMember } from "@/lib/members/service";
import { archiveStaff, unlinkAccount } from "@/lib/people/staff";
import { forTenant, type Tx } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";

// Giving, changing and ending the role a person has at a further campus (task 0103, ADR 0019), and what a change of their main role does to it.

let school: TestTenant;
let other: TestTenant;
let boss: TestUser;
let person: TestUser; // teaches at North
const campus = (name: "North" | "South" | "East") => school.campuses.find((row) => row.name === name)!.id;

function acting(role: Role, campusId: string | null = null): TenantAuthContext["tenant"] {
  const id = trustedTenantId(school.id);
  return {
    tenantId: id,
    tenantCode: school.code,
    address: school.code,
    tenantName: school.name,
    schoolType: "K12",
    role,
    campusId,
    postCampusId: null,
    permissions: [],
    run: <T>(fn: (tx: Tx) => Promise<T>) => forTenant(id).transaction(fn),
  };
}
const give = (changes: PostChange[], proven = false, who = person.id) => setPosts(acting(Role.ADMIN), boss.id, who, changes, proven);
const held = async (userId = person.id) =>
  (await db.staffPost.findMany({ where: { tenantId: school.id, userId }, orderBy: { createdAt: "asc" } })).map((post) => [
    post.campusId,
    post.role,
    post.permissions,
  ]);
const log = async (userId = person.id) =>
  (await db.auditLog.findMany({ where: { tenantId: school.id, targetId: userId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] })).map(
    (row) => row.action,
  );
const scopes = (userId = person.id) => db.resultApprovalScope.count({ where: { tenantId: school.id, userId } });
const TEACH = Role.TEACHING_STAFF;

test.beforeEach(async () => {
  await seedInstance();
  school = await createTenant({ name: "Places School", campuses: ["North", "South", "East"] });
  other = await createTenant({ name: "Another School", campuses: ["Theirs"] });
  boss = await createUser({ name: "Runs All" });
  await addMembership(boss.id, school.id, Role.ADMIN);
  person = await createUser({ name: "Teaches North" });
  await addMembership(person.id, school.id, TEACH, campus("North"));
});
test.afterEach(async () => {
  await removeCreatedTenants();
});

test("a role is given, changed and ended, each with a row of the log; the same again writes nothing", async () => {
  const fees = [Permission.CAN_MANAGE_FINANCE];
  expect(await give([{ campusId: campus("South"), role: "NON_TEACHING_STAFF", permissions: fees }])).toMatchObject({
    ok: true,
    changed: 1,
  });
  expect(await held()).toEqual([[campus("South"), "NON_TEACHING_STAFF", fees]]);
  expect(await give([{ campusId: campus("South"), role: "NON_TEACHING_STAFF" }])).toMatchObject({ ok: true, changed: 0 });
  expect(await log()).toEqual(["MEMBER_POST_GIVEN"]);

  // between the two staff roles the permissions stay; a campus administrator holds none
  expect(await give([{ campusId: campus("South"), role: "TEACHING_STAFF" }])).toMatchObject({ ok: true, changed: 1 });
  expect(await held()).toEqual([[campus("South"), "TEACHING_STAFF", fees]]);
  expect(await give([{ campusId: campus("South"), role: "CAMPUS_ADMIN" }], true)).toMatchObject({ ok: true, changed: 1 });
  expect(await held()).toEqual([[campus("South"), "CAMPUS_ADMIN", []]]);

  expect(await give([{ campusId: campus("South"), role: null }])).toEqual({
    ok: true,
    posts: [],
    changed: 1,
    approvesNothingAt: [],
    lessonsLeft: [],
  });
  expect(await give([{ campusId: campus("South"), role: null }])).toEqual({
    ok: true,
    posts: [],
    changed: 0,
    approvesNothingAt: [],
    lessonsLeft: [],
  });
  expect(await log()).toEqual(["MEMBER_POST_GIVEN", "MEMBER_POST_CHANGED", "MEMBER_POST_CHANGED", "MEMBER_POST_ENDED"]);
});

test("what may not be is refused, and nothing of the request is written", async () => {
  const south: PostChange = { campusId: campus("South"), role: "TEACHING_STAFF" };
  const parent = await createUser();
  await addMembership(parent.id, school.id, Role.PARENT);
  const second = await createUser();
  await addMembership(second.id, school.id, Role.ADMIN);
  const stranger = await createUser();
  await addMembership(stranger.id, other.id, TEACH, other.campuses[0].id);

  expect(await give([south], false, boss.id)).toEqual({ ok: false, reason: "SELF" });
  expect(await give([south], false, stranger.id)).toEqual({ ok: false, reason: "NOT_FOUND" });
  expect(await give([south], false, second.id)).toEqual({ ok: false, reason: "HAS_EVERY_CAMPUS" });
  expect(await give([south], false, parent.id)).toEqual({ ok: false, reason: "NOT_STAFF" });
  expect(await give([south, { campusId: other.campuses[0].id, role: "TEACHING_STAFF" }])).toEqual({
    ok: false,
    reason: "INVALID_CAMPUS",
    index: 1,
  });
  expect(await give([south, { campusId: campus("North"), role: "TEACHING_STAFF" }])).toEqual({
    ok: false,
    reason: "MAIN_CAMPUS",
    index: 1,
  });
  expect(await give([south, { campusId: campus("East"), role: "CAMPUS_ADMIN" }])).toEqual({ ok: false, reason: "PROOF_NEEDED" });
  expect(await give([{ campusId: campus("East"), role: "CAMPUS_ADMIN", permissions: [Permission.CAN_MANAGE_FINANCE] }], true)).toEqual({
    ok: false,
    reason: "PERMISSIONS_NOT_APPLICABLE",
    index: 0,
  });
  expect(await setPosts(acting(Role.CAMPUS_ADMIN, campus("South")), boss.id, person.id, [south], true)).toEqual({
    ok: false,
    reason: "ADMIN_ONLY",
  });
  expect([await held(), await log()]).toEqual([[], []]);

  // Somebody deactivated is given nothing; a role of theirs can still be ended.
  await addPost(person.id, school.id, TEACH, campus("East"));
  await deactivateMembership(person.id, school.id);
  expect(await give([south])).toEqual({ ok: false, reason: "DEACTIVATED" });
  expect(await give([{ campusId: campus("East"), role: null }])).toMatchObject({ ok: true, changed: 1 });
});

test("where somebody approves results lasts as long as any of their roles holds the permission", async () => {
  const permissions = [Permission.CAN_APPROVE_RESULTS];
  await give([{ campusId: campus("South"), role: "TEACHING_STAFF", permissions }]);
  expect(await scopes()).toBe(1);
  expect(await changeMember(acting(Role.ADMIN), boss.id, person.id, { permissions })).toMatchObject({ ok: true });
  expect(await changeMember(acting(Role.ADMIN), boss.id, person.id, { permissions: [] })).toMatchObject({ ok: true });
  expect(await scopes(), "the role at South still holds it").toBe(1);
  expect(await endPost(acting(Role.ADMIN), boss.id, person.id, campus("South"))).toEqual({ ok: true, lessons: 0 });
  expect(await scopes()).toBe(0);
});

test("a campus administrator ends a role at their own campus, below their own level, and no other", async () => {
  const south = acting(Role.CAMPUS_ADMIN, campus("South"));
  const runs = await createUser();
  await addMembership(runs.id, school.id, Role.CAMPUS_ADMIN, campus("South"));
  await addPost(person.id, school.id, TEACH, campus("South"));
  await addPost(person.id, school.id, TEACH, campus("East"));
  const leads = await createUser();
  await addMembership(leads.id, school.id, TEACH, campus("North"));
  await addPost(leads.id, school.id, Role.CAMPUS_ADMIN, campus("South"));

  expect(await endPost(south, runs.id, person.id, campus("East"))).toEqual({ ok: false, reason: "NOT_FOUND" });
  expect(await endPost(south, runs.id, leads.id, campus("South"))).toEqual({ ok: false, reason: "ADMIN_ONLY" });
  expect(await endPost(south, runs.id, person.id, campus("South"))).toEqual({ ok: true, lessons: 0 });
  expect(await endPost(south, runs.id, person.id, campus("South"))).toEqual({ ok: false, reason: "NOT_FOUND" });
  expect(await endPost(acting(Role.ADMIN), boss.id, person.id, campus("South"))).toEqual({ ok: false, reason: "NO_SUCH_POST" });
  expect(await held()).toEqual([[campus("East"), TEACH, []]]);
});

test("somebody who works at another campus too is stopped by a school administrator only", async () => {
  await addPost(person.id, school.id, TEACH, campus("South"));
  const runs = await createUser();
  await addMembership(runs.id, school.id, Role.CAMPUS_ADMIN, campus("North"));
  for (const name of ["North", "South"] as const) {
    const here = acting(Role.CAMPUS_ADMIN, campus(name));
    expect(await deactivateMember(here, runs.id, person.id), name).toEqual({ ok: false, reason: "WORKS_ELSEWHERE" });
    expect(await reactivateMember(here, runs.id, person.id), name).toEqual({ ok: false, reason: "WORKS_ELSEWHERE" });
  }
  const change = (name: "North" | "South" | "East", role: Role) =>
    changeMember(acting(Role.CAMPUS_ADMIN, campus(name)), runs.id, person.id, { role });
  expect(await change("East", Role.NON_TEACHING_STAFF)).toEqual({ ok: false, reason: "NOT_FOUND" });
  expect(await change("South", Role.NON_TEACHING_STAFF)).toEqual({ ok: false, reason: "ADMIN_ONLY" });
  expect(await change("North", Role.PARENT)).toEqual({ ok: false, reason: "WORKS_ELSEWHERE" });
  expect(await change("North", Role.NON_TEACHING_STAFF)).toMatchObject({ ok: true, changed: true });
  expect(await deactivateMember(acting(Role.ADMIN), boss.id, person.id)).toMatchObject({ ok: true, changed: true });
});

test("the main role: another campus of theirs cannot become the main one, and leaving the staff ends their further roles", async () => {
  await addPost(person.id, school.id, TEACH, campus("South"), [Permission.CAN_APPROVE_RESULTS]);
  const change = (value: Parameters<typeof changeMember>[3]) => changeMember(acting(Role.ADMIN), boss.id, person.id, value);
  expect(await change({ campusId: campus("South") })).toEqual({ ok: false, reason: "POST_AT_CAMPUS" });
  expect(await change({ campusId: campus("East") })).toMatchObject({ ok: true, changed: true });
  expect(await held()).toHaveLength(1);
  expect(await change({ role: Role.PARENT, campusId: null })).toMatchObject({ ok: true, changed: true });
  expect(await held()).toEqual([]);
  expect(await log()).toContain("MEMBER_POST_ENDED");
});

test("two changes at once: the campus is the main one or a further one, never both, and nobody gets an error", async () => {
  const [main, further] = await Promise.all([
    changeMember(acting(Role.ADMIN), boss.id, person.id, { campusId: campus("East") }),
    give([{ campusId: campus("East"), role: "TEACHING_STAFF" }]),
  ]);
  expect([main.ok, further.ok].filter(Boolean)).toHaveLength(1);
  if (!main.ok) expect(main.reason).toBe("POST_AT_CAMPUS");
  if (!further.ok) expect(further.reason).toBe("MAIN_CAMPUS");
});

test("a former member who accepts an invitation is what it gives, and nothing they were before", async () => {
  const permissions = [Permission.CAN_APPROVE_RESULTS];
  await changeMember(acting(Role.ADMIN), boss.id, person.id, { permissions });
  await addPost(person.id, school.id, TEACH, campus("South"), permissions);
  await deactivateMembership(person.id, school.id);
  // made by the admin client: the service refuses to invite somebody it knows, so this is an invitation that was open already. The campus of the old post becomes the main one, and the new role
  // can hold no permission.
  const token = newInvitationToken();
  await db.invitation.create({
    data: {
      tenantId: school.id,
      email: person.email,
      role: Role.CAMPUS_ADMIN,
      campusId: campus("South"),
      tokenHash: hashInvitationToken(token),
      expiresAt: new Date(Date.now() + 60_000),
    },
  });
  expect(await acceptInvitation({ token, viewerUserId: person.id })).toMatchObject({ ok: true, reactivated: true });
  expect(await db.tenantMembership.findFirst({ where: { tenantId: school.id, userId: person.id } })).toMatchObject({
    role: "CAMPUS_ADMIN",
    campusId: campus("South"),
    permissions: [],
    deactivatedAt: null,
  });
  expect([await held(), await scopes()]).toEqual([[], 0]);
});

test("the one staff record of somebody who works at two campuses is archived and unlinked by a school administrator only", async () => {
  await addPost(person.id, school.id, TEACH, campus("South"));
  const record = await db.staffRecord.create({
    data: {
      tenantId: school.id,
      campusId: campus("North"),
      userId: person.id,
      category: "TEACHING",
      firstName: "Teaches",
      lastName: "North",
    },
  });
  const north = acting(Role.CAMPUS_ADMIN, campus("North"));
  expect(await archiveStaff(north, boss.id, record.id)).toMatchObject({ ok: false, reason: "WORKS_ELSEWHERE" });
  expect(await unlinkAccount(north, boss.id, record.id)).toMatchObject({ ok: false, reason: "WORKS_ELSEWHERE" });
  expect(await unlinkAccount(acting(Role.ADMIN), boss.id, record.id)).toMatchObject({ ok: true });
});
