import "../support/env";
import { NextRequest } from "next/server";
import { test, expect } from "@playwright/test";
import { HTTP_PORT, HTTP_URL } from "../support/env";
import { createUser, db, resetDatabase, seedInstance, uniqueEmail, uniqueIp } from "../support/db";
import { withEnv } from "../support/with-env";
import { prisma } from "@/lib/db";
import { GET, POST } from "@/app/api/v1/setup/route";

// The set-up at the DATABASE level (task 0096), as `app_user`, the role the app runs as: who may make a platform administrator, and when `platform_first_admin` refuses. And a Solo install's token,
// with the route called in this process so that its environment can be set. (`db` is the owner of the tables; it arranges and looks.)

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  await resetDatabase();
  await seedInstance(); // leave the database usable for whatever runs next
});

const HASH = "$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234";
const first = (name = "Amina Yusuf", email = "amina@platform.test", hash = HASH) =>
  prisma.$queryRaw<{ id: string }[]>`SELECT platform_first_admin(${name}, ${email}, ${hash}) AS id`;

test.describe("the platform administrator's flag", () => {
  test("the app's own account cannot set it, on a new person or an existing one, nor take it away; it writes every other column", async () => {
    const guarded = /platform_admin_flag_guarded/;
    const email = uniqueEmail("flag");
    await expect(prisma.user.create({ data: { email, name: "New", isPlatformAdmin: true } })).rejects.toThrow(guarded);
    expect(await db.user.count({ where: { email } })).toBe(0);

    // counted, not taken for none: another file may have left a platform administrator in this database
    const administrators = await db.user.count({ where: { isPlatformAdmin: true } });
    const plain = await prisma.user.create({ data: { email, name: "New" } });
    await expect(prisma.user.update({ where: { id: plain.id }, data: { isPlatformAdmin: true } })).rejects.toThrow(guarded);
    await expect(prisma.user.updateMany({ data: { isPlatformAdmin: true } })).rejects.toThrow(guarded);
    expect(await db.user.count({ where: { isPlatformAdmin: true } })).toBe(administrators);
    await prisma.user.update({ where: { id: plain.id }, data: { name: "Renamed", isPlatformAdmin: false } }); // unchanged: allowed

    const admin = await createUser({ platformAdmin: true });
    await expect(prisma.user.update({ where: { id: admin.id }, data: { isPlatformAdmin: false } })).rejects.toThrow(guarded);
    await prisma.user.update({ where: { id: admin.id }, data: { name: "Still one" } });
    expect(await db.user.findUniqueOrThrow({ where: { id: admin.id } })).toMatchObject({ name: "Still one", isPlatformAdmin: true });
  });
});

test.describe("platform_first_admin", () => {
  test.beforeEach(async () => {
    await resetDatabase();
  });
  const refusedWith = async (attempt: Promise<unknown>, reason: RegExp) => {
    const before = [await db.user.count(), await db.platformAuditLog.count()];
    await expect(attempt).rejects.toThrow(reason);
    expect([await db.user.count(), await db.platformAuditLog.count()]).toEqual(before);
  };

  test("on an empty database it makes the account, the record that the set-up is done and the log row", async () => {
    const [{ id }] = await first("  Amina Yusuf ", " Amina@Platform.TEST ");
    expect(await db.user.findUniqueOrThrow({ where: { id } })).toMatchObject({
      name: "Amina Yusuf",
      email: "amina@platform.test",
      passwordHash: HASH,
      isPlatformAdmin: true,
    });
    expect((await db.systemSettings.findUniqueOrThrow({ where: { id: "global" } })).setupComplete).toBe(true);
    expect(await db.platformAuditLog.count({ where: { actorUserId: id, action: "PLATFORM_ADMIN_GRANTED" } })).toBe(1);
    await refusedWith(first("Second", "second@platform.test"), /platform_already_set_up/);
  });

  test("it refuses once a set-up is recorded, and once any account exists", async () => {
    await db.systemSettings.create({ data: { id: "global", setupComplete: true } });
    await refusedWith(first(), /platform_already_set_up/);
    await db.systemSettings.update({ where: { id: "global" }, data: { setupComplete: false } });
    await db.user.create({ data: { email: "someone@school.test" } });
    await refusedWith(first(), /platform_already_set_up/);
  });

  test("it refuses a blank name or address and anything that is not a password hash", async () => {
    for (const [name, email, hash] of [
      ["  ", "amina@platform.test", HASH],
      ["Amina", " ", HASH],
      ["Amina", "amina@platform.test", ""],
      ["Amina", "amina@platform.test", "correct-horse-battery-9"],
    ])
      await refusedWith(first(name, email, hash), /platform_invalid_input/);
    expect(await db.systemSettings.count({ where: { setupComplete: true } })).toBe(0);
  });
});

test.describe("a Solo install with a set-up token", () => {
  test.beforeEach(async () => {
    await resetDatabase();
  });
  const request = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
    new NextRequest(`${HTTP_URL}/api/v1/setup`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: HTTP_URL,
        host: `localhost:${HTTP_PORT}`,
        "x-real-ip": uniqueIp(),
        ...headers,
      },
      body: JSON.stringify({
        schoolName: "Token School",
        name: "Amina Yusuf",
        email: uniqueEmail("solo"),
        password: "Str0ng-enough-pw",
        ...body,
      }),
    });
  const withToken = <T>(fn: () => Promise<T>) => withEnv({ DEPLOYMENT_MODE: "solo", SETUP_TOKEN: "solo-token" }, fn);

  test("is asked for it, and makes nothing without the right one", async () => {
    await withToken(async () => {
      expect((await (await GET()).json()).data).toEqual({ setupComplete: false, requiresToken: true });
      for (const req of [request({}), request({ setupToken: "Solo-token" }), request({}, { "x-setup-token": "solo-token-2" })]) {
        const res = await POST(req);
        expect([res.status, (await res.json()).error.code]).toEqual([401, "BAD_SETUP_TOKEN"]);
      }
    });
    expect([await db.user.count(), await db.tenant.count()]).toEqual([0, 0]);
  });

  for (const [where, build] of [
    ["the header", () => request({}, { "x-setup-token": "solo-token" })],
    ["the body", () => request({ setupToken: "solo-token" })],
  ] as const) {
    test(`with the right one in ${where} it makes the school and its administrator, who is no platform administrator`, async () => {
      const res = await withToken(() => POST(build()));
      expect(res.status).toBe(201);
      expect(await db.tenant.count()).toBe(1);
      expect(await db.user.findMany({ select: { isPlatformAdmin: true } })).toEqual([{ isPlatformAdmin: false }]);
    });
  }
});
