import "../support/env";
import { Permission, Role } from "@prisma/client";
import { test, expect } from "@playwright/test";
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
} from "../support/db";
import { withEnv } from "../support/with-env";
import { schoolAddress } from "@/lib/tenant/address";
import { forTenant, forUser } from "@/lib/tenant/for-tenant";
import { resolveTenant } from "@/lib/tenant/resolve-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";

// ADR 0019: a person can hold a role at each of several campuses, and a request acts at one of them. The address names which; the person's own rows decide.

const SAAS = { DEPLOYMENT_MODE: "saas" };
const SOLO = { DEPLOYMENT_MODE: "solo" };
const FORBIDDEN = { ok: false, status: 403, code: "FORBIDDEN" };

let school: TestTenant;
let other: TestTenant;
const north = () => school.campuses[0]!.id;
const south = () => school.campuses[1]!.id;
const east = () => school.campuses[2]!.id;
const at = (campusId: string | null, tenant = school) => schoolAddress(tenant.code, campusId);

/// Somebody whose main role is at North.
async function staffAtNorth(role: Role = Role.TEACHING_STAFF, campusId: string | null = north()) {
  const user = await createUser();
  await addMembership(user.id, school.id, role, campusId);
  return user;
}

test.beforeAll(async () => {
  await seedInstance();
});
test.beforeEach(async () => {
  school = await createTenant({ name: "Posts Alpha", campuses: ["North", "South", "East"] });
  other = await createTenant({ name: "Posts Beta", campuses: ["Main"] });
});
test.afterEach(async () => {
  await removeCreatedTenants(); // the Solo servers fail closed when a second school exists
});

test.describe("the resolver", () => {
  for (const [role, permissions] of [
    [Role.CAMPUS_ADMIN, []],
    [Role.TEACHING_STAFF, [Permission.CAN_APPROVE_RESULTS]],
    [Role.NON_TEACHING_STAFF, [Permission.CAN_MANAGE_FINANCE, Permission.CAN_PUBLISH_CONTENT]],
  ] as const) {
    test(`an address with a campus acts at the post held there: ${role}`, async () => {
      await withEnv(SAAS, async () => {
        const user = await staffAtNorth();
        await addPost(user.id, school.id, role, south(), [...permissions]);
        expect(await resolveTenant({ userId: user.id, code: at(south()) })).toEqual({
          ok: true,
          tenant: {
            tenantId: school.id,
            tenantCode: school.code,
            address: `${school.code}~${south()}`,
            postCampusId: south(),
            tenantName: "Posts Alpha",
            schoolType: "K12",
            role,
            campusId: south(),
            permissions,
          },
        });
      });
    });
  }

  test("the school's code alone is the main role, whatever posts there are; neither side takes anything from the other", async () => {
    await withEnv(SAAS, async () => {
      const user = await staffAtNorth(Role.NON_TEACHING_STAFF);
      await db.tenantMembership.updateMany({
        where: { userId: user.id, tenantId: school.id },
        data: { permissions: [Permission.CAN_MANAGE_USERS] },
      });
      await addPost(user.id, school.id, Role.TEACHING_STAFF, south(), [Permission.CAN_APPROVE_RESULTS]);
      await addPost(user.id, school.id, Role.CAMPUS_ADMIN, east());
      const acting = async (campusId: string | null) => {
        const result = await resolveTenant({ userId: user.id, code: at(campusId) });
        return result.ok ? [result.tenant.address, result.tenant.role, result.tenant.campusId, result.tenant.permissions] : result;
      };
      expect(await acting(null)).toEqual([school.code, "NON_TEACHING_STAFF", north(), ["CAN_MANAGE_USERS"]]);
      expect(await acting(south())).toEqual([at(south()), "TEACHING_STAFF", south(), ["CAN_APPROVE_RESULTS"]]);
      expect(await acting(east())).toEqual([at(east()), "CAMPUS_ADMIN", east(), []]);
    });
  });

  test("a campus where the person holds no post gets the answer of a school they do not belong to", async () => {
    await withEnv(SAAS, async () => {
      const user = await staffAtNorth();
      await addPost(user.id, school.id, Role.TEACHING_STAFF, south());
      await addMembership(user.id, other.id, Role.TEACHING_STAFF, null);
      await addPost(user.id, other.id, Role.CAMPUS_ADMIN, other.campuses[0]!.id);
      const colleague = await staffAtNorth();
      const stranger = await createUser();
      const refusals = {
        "no post there": await resolveTenant({ userId: user.id, code: at(east()) }),
        "the campus of the main role": await resolveTenant({ userId: user.id, code: at(north()) }),
        "their post, but in the other school": await resolveTenant({ userId: user.id, code: at(other.campuses[0]!.id) }),
        "this school's campus under the other school": await resolveTenant({ userId: user.id, code: at(south(), other) }),
        "no such campus": await resolveTenant({ userId: user.id, code: at("nosuchcampus") }),
        "nothing after the sign": await resolveTenant({ userId: user.id, code: `${school.code}~` }),
        "two campuses": await resolveTenant({ userId: user.id, code: `${at(south())}~${east()}` }),
        "somebody else's post": await resolveTenant({ userId: colleague.id, code: at(south()) }),
        "a stranger": await resolveTenant({ userId: stranger.id, code: at(south()) }),
      };
      for (const [what, refusal] of Object.entries(refusals)) expect(refusal, what).toEqual(FORBIDDEN);
    });
  });

  test("a school administrator has no post to act at, and keeps the whole school under its code", async () => {
    await withEnv(SAAS, async () => {
      const admin = await staffAtNorth(Role.ADMIN, null);
      expect(await resolveTenant({ userId: admin.id, code: at(null) })).toMatchObject({
        ok: true,
        tenant: { role: "ADMIN", campusId: null },
      });
      expect(await resolveTenant({ userId: admin.id, code: at(south()) })).toEqual(FORBIDDEN);
    });
  });

  test("deactivating the person ends every role they hold in the school at once; a post that is ended stops alone", async () => {
    await withEnv(SAAS, async () => {
      const user = await staffAtNorth();
      await addPost(user.id, school.id, Role.TEACHING_STAFF, south());
      const post = await addPost(user.id, school.id, Role.CAMPUS_ADMIN, east());
      const open = async () =>
        Promise.all([null, south(), east()].map(async (campusId) => (await resolveTenant({ userId: user.id, code: at(campusId) })).ok));

      expect(await open()).toEqual([true, true, true]);
      await deactivateMembership(user.id, school.id);
      expect(await open()).toEqual([false, false, false]);
      await reactivateMembership(user.id, school.id);
      expect(await open()).toEqual([true, true, true]);
      await db.staffPost.delete({ where: { id: post.id } });
      expect(await open()).toEqual([true, true, false]);
      await db.tenant.update({ where: { id: school.id }, data: { suspendedAt: new Date() } });
      expect(await open()).toEqual([false, false, false]);
    });
  });

  test("the school's part of the address is read as before, and an encoded sign is read as the sign", async () => {
    await withEnv(SAAS, async () => {
      const user = await staffAtNorth();
      await addPost(user.id, school.id, Role.TEACHING_STAFF, south());
      for (const code of [`  ${school.code.toUpperCase()}~${south()} `, `${school.code}%7E${south()}`]) {
        expect(await resolveTenant({ userId: user.id, code }), code).toMatchObject({ ok: true, tenant: { address: at(south()) } });
      }
    });
  });

  test("an installation of one school has posts too", async () => {
    await removeCreatedTenants(); // only the installation's own school is left
    const solo = await db.tenant.findFirstOrThrow();
    const main = await db.campus.create({ data: { tenantId: solo.id, name: "Solo North" } });
    const further = await db.campus.create({ data: { tenantId: solo.id, name: "Solo South" } });
    const user = await createUser();
    try {
      await addMembership(user.id, solo.id, Role.TEACHING_STAFF, main.id);
      await addPost(user.id, solo.id, Role.CAMPUS_ADMIN, further.id);
      await withEnv(SOLO, async () => {
        const address = schoolAddress(solo.code, further.id);
        expect(await resolveTenant({ userId: user.id, code: address })).toMatchObject({
          ok: true,
          tenant: { tenantId: solo.id, role: "CAMPUS_ADMIN", campusId: further.id, address },
        });
        expect(await resolveTenant({ userId: user.id, code: schoolAddress("someone-elses", further.id) })).toEqual(FORBIDDEN);
      });
    } finally {
      await db.tenantMembership.deleteMany({ where: { userId: user.id } });
      await db.campus.deleteMany({ where: { id: { in: [main.id, further.id] } } });
    }
  });
});

test.describe("who may read and write the table (as the app's own database role)", () => {
  const inSchool = (tenant: TestTenant) => forTenant(trustedTenantId(tenant.id));

  test("a person reads their own posts before any school is known; a school reads its own; nobody reads another's", async () => {
    const user = await staffAtNorth();
    const colleague = await staffAtNorth();
    await addPost(user.id, school.id, Role.TEACHING_STAFF, south());
    await addPost(colleague.id, school.id, Role.TEACHING_STAFF, south());

    const mine = await forUser(user.id).transaction((tx) => tx.staffPost.findMany());
    expect(mine.map((post) => post.userId)).toEqual([user.id]);
    expect(await inSchool(school).transaction((tx) => tx.staffPost.count())).toBe(2);
    expect(await inSchool(other).transaction((tx) => tx.staffPost.count())).toBe(0);
  });

  test("nothing is written on a person's own say, or into another school", async () => {
    const user = await staffAtNorth();
    const post = await addPost(user.id, school.id, Role.TEACHING_STAFF, south());
    const row = { userId: user.id, tenantId: school.id, campusId: east(), role: Role.CAMPUS_ADMIN };

    // refused by the POLICY itself: neither context sees the membership, so the trigger has nothing to say
    await expect(forUser(user.id).transaction((tx) => tx.staffPost.create({ data: row }))).rejects.toThrow(/row-level security/);
    await expect(inSchool(other).transaction((tx) => tx.staffPost.create({ data: row }))).rejects.toThrow(/row-level security/);
    await expect(
      inSchool(school).transaction((tx) => tx.staffPost.updateMany({ where: { id: post.id }, data: { tenantId: other.id } })),
      "a school cannot hand its own row to another",
    ).rejects.toThrow(/row-level security/);
    for (const context of [forUser(user.id), inSchool(other)]) {
      const changed = await context.transaction((tx) =>
        tx.staffPost.updateMany({ where: { id: post.id }, data: { role: Role.CAMPUS_ADMIN } }),
      );
      const removed = await context.transaction((tx) => tx.staffPost.deleteMany({ where: { id: post.id } }));
      expect([changed.count, removed.count]).toEqual([0, 0]);
    }
    expect(await db.staffPost.findMany({ where: { userId: user.id }, select: { id: true, role: true } })).toEqual([
      { id: post.id, role: "TEACHING_STAFF" },
    ]);
    await inSchool(school).transaction((tx) => tx.staffPost.create({ data: row })); // the school itself may
  });
});

test.describe("what the database refuses", () => {
  for (const role of [Role.ADMIN, Role.STUDENT, Role.PARENT]) {
    test(`a post is a staff role: not ${role}, and not for somebody whose main role is ${role}`, async () => {
      const teacher = await staffAtNorth();
      await expect(addPost(teacher.id, school.id, role, south())).rejects.toThrow(/StaffPost_staff_role/);
      const person = await staffAtNorth(role, null);
      await expect(addPost(person.id, school.id, Role.TEACHING_STAFF, south())).rejects.toThrow(/staff_post_needs_a_staff_member/);
    });
  }

  test("one post for each campus, never at the campus of the main role, never at another school's campus", async () => {
    const user = await staffAtNorth();
    await addPost(user.id, school.id, Role.TEACHING_STAFF, south());
    await expect(addPost(user.id, school.id, Role.CAMPUS_ADMIN, south())).rejects.toThrow(/Unique constraint/);
    await expect(addPost(user.id, school.id, Role.CAMPUS_ADMIN, north())).rejects.toThrow(/staff_post_at_the_main_campus/);
    await expect(addPost(user.id, school.id, Role.TEACHING_STAFF, other.campuses[0]!.id)).rejects.toThrow(/[Ff]oreign key/);
    const stranger = await createUser();
    await expect(addPost(stranger.id, school.id, Role.TEACHING_STAFF, south())).rejects.toThrow(/[Ff]oreign key/);
  });

  test("permissions only on the roles that can hold them", async () => {
    const user = await staffAtNorth();
    await expect(addPost(user.id, school.id, Role.CAMPUS_ADMIN, south(), [Permission.CAN_MANAGE_FINANCE])).rejects.toThrow(
      /StaffPost_permissions_staff_only/,
    );
    await addPost(user.id, school.id, Role.NON_TEACHING_STAFF, south(), [Permission.CAN_MANAGE_FINANCE]);
  });

  test("somebody whose main role has no campus can hold a post at any", async () => {
    const user = await staffAtNorth(Role.TEACHING_STAFF, null);
    await addPost(user.id, school.id, Role.CAMPUS_ADMIN, north());
    await addPost(user.id, school.id, Role.CAMPUS_ADMIN, south());
    expect(await db.staffPost.count({ where: { userId: user.id } })).toBe(2);
  });

  test("the main role cannot move to where a post is, or stop being a staff role, while the post stands", async () => {
    const user = await staffAtNorth();
    const post = await addPost(user.id, school.id, Role.TEACHING_STAFF, south());
    const change = (data: { role?: Role; campusId?: string | null }) =>
      db.tenantMembership.update({ where: { userId_tenantId: { userId: user.id, tenantId: school.id } }, data });

    await expect(change({ campusId: south() })).rejects.toThrow(/membership_contradicts_a_staff_post/);
    for (const role of [Role.ADMIN, Role.STUDENT, Role.PARENT]) {
      await expect(change({ role }), role).rejects.toThrow(/membership_contradicts_a_staff_post/);
    }
    await change({ campusId: east(), role: Role.CAMPUS_ADMIN });
    await change({ campusId: null, role: Role.TEACHING_STAFF }); // the whole school contradicts no post
    await db.staffPost.delete({ where: { id: post.id } });
    await change({ campusId: south(), role: Role.PARENT });
  });

  test("a campus where somebody holds a post cannot be deleted", async () => {
    const user = await staffAtNorth();
    const post = await addPost(user.id, school.id, Role.TEACHING_STAFF, south());
    await expect(db.campus.delete({ where: { id: south() } })).rejects.toThrow(/[Ff]oreign key/);
    await db.staffPost.delete({ where: { id: post.id } });
    await db.campus.delete({ where: { id: south() } });
  });

  test("a post is not a person: the platform's counters stay as they are", async () => {
    const user = await staffAtNorth();
    const counters = () => db.tenantStats.findUniqueOrThrow({ where: { tenantId: school.id } });
    const before = await counters();
    const post = await addPost(user.id, school.id, Role.CAMPUS_ADMIN, south());
    expect(await counters()).toEqual(before);
    await db.staffPost.delete({ where: { id: post.id } });
    expect(await counters()).toEqual(before);
  });

  test("the posts go with the membership", async () => {
    const user = await staffAtNorth();
    await addPost(user.id, school.id, Role.TEACHING_STAFF, south());
    await db.tenantMembership.delete({ where: { userId_tenantId: { userId: user.id, tenantId: school.id } } });
    expect(await db.staffPost.count({ where: { userId: user.id } })).toBe(0);
  });

  // The two halves of one contradiction, written at the same moment: whichever is second waits for the first and is refused.
  for (const first of ["the post", "the move"] as const) {
    test(`a post at a campus and a move of the main role to it, at once: ${first} is first`, async () => {
      const user = await staffAtNorth();
      const givePost = (tx: Pick<typeof db, "staffPost">) =>
        tx.staffPost.create({ data: { userId: user.id, tenantId: school.id, campusId: south(), role: Role.CAMPUS_ADMIN } });
      const moveMain = (tx: Pick<typeof db, "tenantMembership">) =>
        tx.tenantMembership.update({
          where: { userId_tenantId: { userId: user.id, tenantId: school.id } },
          data: { campusId: south() },
        });

      let second: Promise<string> | undefined;
      let settled = false;
      await db.$transaction(async (tx) => {
        await (first === "the post" ? givePost(tx) : moveMain(tx));
        second = Promise.resolve(first === "the post" ? moveMain(db) : givePost(db)).then(
          () => "went through",
          (error: Error) => error.message,
        );
        void second.then(() => (settled = true));
        await new Promise((resolve) => setTimeout(resolve, 400));
        expect(settled, "the second waits while the first is open").toBe(false);
      });
      expect(await second).toMatch(first === "the post" ? /membership_contradicts_a_staff_post/ : /staff_post_at_the_main_campus/);
      const main = await db.tenantMembership.findUniqueOrThrow({ where: { userId_tenantId: { userId: user.id, tenantId: school.id } } });
      const posts = await db.staffPost.count({ where: { userId: user.id } });
      expect([main.campusId === south(), posts]).toEqual(first === "the post" ? [false, 1] : [true, 0]);
    });
  }
});
