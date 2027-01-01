import "../support/env";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { db } from "../support/db";
import { TEST_APP_DATABASE_URL, TEST_DATABASE_NAME, TEST_DATABASE_URL } from "../support/env";

// What the application's role may do with each table, and `pnpm db:roles`, which gives it those rights again after a migration (task 0105). Which rights they are is the subject of
// rls.spec.ts ("the runtime role's privileges are EXACTLY data access"); here: that giving them again leaves them as the migrations made them.

const run = promisify(execFile);
/// The real script, as a child process, with `directUrl` as the owner's connection.
const script = (directUrl: string) =>
  run(process.execPath, ["scripts/db-roles.mjs"], {
    env: { ...process.env, DIRECT_URL: directUrl, DATABASE_URL: TEST_APP_DATABASE_URL },
    cwd: process.cwd(),
  }).then(
    (r) => ({ code: 0, out: r.stdout, err: r.stderr }),
    (e: { code: number; stdout: string; stderr: string }) => ({ code: e.code, out: e.stdout, err: e.stderr }),
  );

type Client = Pick<PrismaClient, "$queryRaw">;
/// Every right `app_user` holds, as "Table: VERB".
const rightsHeld = async (client: Client) =>
  (
    await client.$queryRaw<{ held: string }[]>`
      SELECT c.relname || ': ' || verb AS held
        FROM pg_class c CROSS JOIN unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) AS verb
       WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND has_table_privilege('app_user', c.oid, verb)
       ORDER BY 1`
  ).map((row) => row.held);

const undo = new Error("undo what this test did");

test("giving the role its rights again changes none of them: a table that is only added to is in the function's list as well as in its own migration", async () => {
  let before: string[] = [];
  let after: string[] = [];
  await db
    .$transaction(async (tx) => {
      before = await rightsHeld(tx);
      await tx.$executeRaw`SELECT app_grant_runtime_privileges()`;
      after = await rightsHeld(tx);
      throw undo;
    })
    .catch((error: unknown) => {
      if (error !== undo) throw error;
    });
  expect(before.length).toBeGreaterThan(300);
  expect(after.filter((held) => !before.includes(held))).toEqual([]);
  expect(before.filter((held) => !after.includes(held))).toEqual([]);
});

test.describe("pnpm db:roles", () => {
  test("on a new, empty database it makes the role ready and says that the migrations come next", async () => {
    const name = TEST_DATABASE_NAME.replace(/_test$/, "_empty_test");
    const url = new URL(TEST_DATABASE_URL);
    url.pathname = `/${name}`;
    await db.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await db.$executeRawUnsafe(`CREATE DATABASE "${name}" TEMPLATE template0`);
    try {
      const res = await script(url.toString());
      expect(res.code, res.err).toBe(0);
      expect(res.out).toContain(`app_user can connect to ${name}, which has no tables yet.`);
      expect(res.out).toContain("pnpm prisma migrate deploy");
      const [row] = await db.$queryRaw<{ ok: boolean }[]>`SELECT has_database_privilege('app_user', ${name}, 'CONNECT') AS ok`;
      expect(row.ok).toBe(true);
    } finally {
      await db.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    }
  });

  test("on a database with its tables it gives the rights and can be run again", async () => {
    const before = await rightsHeld(db);
    for (const time of ["first", "second"]) {
      const res = await script(TEST_DATABASE_URL);
      expect(res.code, `${time} run: ${res.err}`).toBe(0);
      expect(res.out).toContain(`app_user can connect to ${TEST_DATABASE_NAME} and holds the runtime privileges`);
      expect(await rightsHeld(db), `${time} run`).toEqual(before);
    }
  });
});
