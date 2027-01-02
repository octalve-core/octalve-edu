import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { PrismaClient, Role, type Permission } from "@prisma/client";
import { encryptSecret } from "@/lib/auth/mfa/secret-box";
import { generateRecoveryCodes, hashRecoveryCode, normaliseRecoveryCode } from "@/lib/auth/mfa/recovery-codes";
import { generateTotpSecret, totpAt } from "@/lib/auth/mfa/totp";
import { byPost, mustHaveAskedAtPost } from "./by-post";
import { TEST_DATABASE_NAME, TEST_DATABASE_URL } from "./env";

/// A client that is hard-wired to the TEST database (never the ambient
/// DATABASE_URL), plus a runtime check on every destructive helper.
export const db = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });

async function assertTestDatabase(): Promise<void> {
  const rows = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  const name = rows[0]?.name;
  if (name !== TEST_DATABASE_NAME || !name.endsWith("_test")) {
    throw new Error(`Refusing to touch database "${name}": tests only run against a *_test database.`);
  }
}

/// Empties every application table (everything except Prisma's own migration
/// ledger), so a spec can start from a true "fresh install". Discovers the
/// tables instead of listing them, so it can't go stale as phases add models.
export async function resetDatabase(): Promise<void> {
  await assertTestDatabase();
  const tables = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length === 0) return;
  const list = tables.map((t) => `"${t.tablename.replace(/"/g, '""')}"`).join(", ");
  await db.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
}

export const sha256Hex = (value: string) => crypto.createHash("sha256").update(value).digest("hex");

// bcrypt at the real production cost is deliberately slow; hash each distinct
// test password once and reuse it.
const hashCache = new Map<string, string>();
async function hashOnce(password: string): Promise<string> {
  let hash = hashCache.get(password);
  if (!hash) {
    hash = await bcrypt.hash(password, 12);
    hashCache.set(password, hash);
  }
  return hash;
}

let counter = 0;
const runId = crypto.randomBytes(3).toString("hex");
export const uniqueEmail = (label = "user") => `${label}-${runId}-${++counter}@test.example`;

/// One RFC 1918 address per call. Sent as X-Real-IP (the header the servers
/// under test trust), it gives each test its own rate-limit buckets.
export function uniqueIp(): string {
  const n = ++counter + Math.floor(Math.random() * 60_000);
  return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`;
}

export const DEFAULT_PASSWORD = "correct-horse-battery-9";

/// Marks the Solo instance as set up (so /login stops redirecting to /setup)
/// and returns a tenant to hang memberships on. Idempotent.
export async function seedInstance(schoolName = "Bright Future Academy") {
  await db.systemSettings.upsert({
    where: { id: "global" },
    update: { setupComplete: true },
    create: { id: "global", setupComplete: true },
  });
  const existing = await db.tenant.findFirst({ where: { name: schoolName } });
  if (existing) return existing;
  const code = `t-${crypto.randomBytes(4).toString("hex")}`;
  const tenant = await db.tenant.create({ data: { code, name: schoolName } });
  await teachersNeedNoSecondStep(tenant.id);
  return tenant;
}

/// A school asks teaching staff for two-step verification unless it says otherwise (task 0109). The test people have none, so the test schools say otherwise; the specs of that rule turn it on.
export async function teachersNeedNoSecondStep(tenantId: string) {
  await db.schoolSettings.update({ where: { tenantId }, data: { mfaRequiredForTeaching: false } });
}

export type TestUser = { id: string; email: string; name: string; password: string; tenantId: string | null };

/// Creates a user with a real bcrypt hash. `role` adds a membership in a
/// (seeded) school; omit it for a user with no school. `password: null` makes
/// an invited-but-not-activated account (no passwordHash).
export async function createUser(
  opts: { email?: string; name?: string; password?: string | null; role?: Role; platformAdmin?: boolean } = {},
): Promise<TestUser> {
  const email = opts.email ?? uniqueEmail();
  const password = opts.password === undefined ? DEFAULT_PASSWORD : opts.password;
  const name = opts.name ?? "Amina Yusuf";
  const tenant = await seedInstance();

  const user = await db.user.create({
    data: { email, name, passwordHash: password === null ? null : await hashOnce(password), isPlatformAdmin: opts.platformAdmin ?? false },
  });
  if (opts.role) {
    await db.tenantMembership.create({ data: { userId: user.id, tenantId: tenant.id, role: opts.role } });
  }
  return { id: user.id, email, name, password: password ?? "", tenantId: opts.role ? tenant.id : null };
}

// --- More than one school (SaaS-mode tests) -------------------------------------------------------------------------

export type TestTenant = { id: string; code: string; name: string; campuses: { id: string; name: string }[] };
const createdTenantIds: string[] = [];

/// A NEW school (with campuses) beside the default one. Tests that use it run against the SaaS-mode server — the
/// Solo servers fail closed when a second school exists — and must call `removeCreatedTenants()` when done.
export async function createTenant(opts: { name?: string; campuses?: string[]; newSchoolDefaults?: boolean } = {}): Promise<TestTenant> {
  const suffix = crypto.randomBytes(4).toString("hex");
  const name = opts.name ?? `School ${suffix}`;
  const tenant = await db.tenant.create({ data: { code: `s-${suffix}`, name } });
  createdTenantIds.push(tenant.id);
  if (!opts.newSchoolDefaults) await teachersNeedNoSecondStep(tenant.id);
  const campuses = [];
  for (const campusName of opts.campuses ?? ["Main campus"]) {
    campuses.push(await db.campus.create({ data: { tenantId: tenant.id, name: campusName }, select: { id: true, name: true } }));
  }
  return { id: tenant.id, code: tenant.code, name, campuses };
}

/// Makes `userId` a member of `tenantId`. In the project that runs the campus rules through posts (by-post.ts), a staff role at a campus is given as a post there, and the main role is another
/// staff role, at another campus when the school has one: what a post must NOT be judged by.
export async function addMembership(
  userId: string,
  tenantId: string,
  role: Role,
  campusId: string | null = null,
  permissions: Permission[] = [],
) {
  if (campusId === null || !POST_ROLES.includes(role) || !byPost())
    return db.tenantMembership.create({ data: { userId, tenantId, role, campusId, permissions } });
  const elsewhere = await db.campus.findFirst({
    where: { tenantId, id: { not: campusId } },
    orderBy: { name: "asc" },
    select: { id: true },
  });
  const main = await db.tenantMembership.create({
    data: {
      userId,
      tenantId,
      role: role === Role.NON_TEACHING_STAFF ? Role.TEACHING_STAFF : Role.NON_TEACHING_STAFF,
      campusId: elsewhere?.id ?? null,
    },
  });
  await addPost(userId, tenantId, role, campusId, permissions);
  return main;
}
/// A membership that stays a membership in `api-by-post` too: somebody who works at that campus and nowhere else. For the people a rule is applied TO, where the rule is about how many campuses
/// they work at; whoever asks is still given their role as a post.
export async function addOnlyMembership(userId: string, tenantId: string, role: Role, campusId: string | null = null) {
  return db.tenantMembership.create({ data: { userId, tenantId, role, campusId } });
}

/// Writes `permissions` straight to the role `userId` acts in at their campus: the post if they hold one, otherwise the membership.
export async function givePermissions(userId: string, tenantId: string, permissions: Permission[]) {
  const posted = await db.staffPost.updateMany({ where: { userId, tenantId }, data: { permissions } });
  if (posted.count === 0) await db.tenantMembership.updateMany({ where: { userId, tenantId }, data: { permissions } });
}
const POST_ROLES: readonly Role[] = [Role.CAMPUS_ADMIN, Role.TEACHING_STAFF, Role.NON_TEACHING_STAFF];

/// A role `userId` holds at a further campus of `tenantId` (ADR 0019). Their membership must already exist and hold a staff role.
export async function addPost(userId: string, tenantId: string, role: Role, campusId: string, permissions: Permission[] = []) {
  return db.staffPost.create({ data: { userId, tenantId, role, campusId, permissions } });
}

/// Where `userId` approves results in `tenantId` (ADR 0018). Granting CAN_APPROVE_RESULTS through the members API gives a GENERAL scope; a test that writes the
/// permission straight to the database says the scope itself with this, because no scope means nothing to approve.
export async function grantApprovalScope(
  userId: string,
  tenantId: string,
  scope: { kind: "GENERAL" } | { kind: "SECTION"; sectionId: string } | { kind: "CLASS"; classGroupId: string } = { kind: "GENERAL" },
) {
  return db.resultApprovalScope.create({ data: { userId, tenantId, ...scope } });
}

/// Deactivates `userId`'s membership of `tenantId` (what an administrator does on the Users page): the row stays, but it
/// is no longer a membership. `reactivateMembership` is the reverse.
export async function deactivateMembership(userId: string, tenantId: string) {
  return db.tenantMembership.update({ where: { userId_tenantId: { userId, tenantId } }, data: { deactivatedAt: new Date() } });
}
export async function reactivateMembership(userId: string, tenantId: string) {
  return db.tenantMembership.update({ where: { userId_tenantId: { userId, tenantId } }, data: { deactivatedAt: null } });
}

/// Removes every school made by `createTenant` (their campuses, memberships and audit rows go with them), so the
/// Solo servers see exactly one tenant again.
export async function removeCreatedTenants(): Promise<void> {
  const ids = createdTenantIds.splice(0);
  if (ids.length === 0) return;
  await db.session.updateMany({
    where: { supportTenantId: { in: ids } },
    data: { supportTenantId: null, supportOpenedAt: null },
  });
  await db.auditLog.deleteMany({ where: { tenantId: { in: ids } } });
  // A program's people, marks, scores and invoices reach the school's records with keys that stop a record from being removed while they point at it (nothing of a program is ever hard-deleted
  // by the application); a school is removed here, so what points at the records goes first, children before parents.
  for (const table of PROGRAM_TABLES) await db.$executeRawUnsafe(`DELETE FROM "${table}" WHERE "tenantId" = ANY($1::text[])`, ids);
  await db.tenant.deleteMany({ where: { id: { in: ids } } });
  mustHaveAskedAtPost();
}

// A promotion (task 0031) is append-only evidence that points at sessions, classes, pupils and enrolments with restricting keys; the test-only removal of a school clears it first.
const PROGRAM_TABLES = [
  "PromotionReversal",
  "PromotionRecord",
  "PromotionBatch",
  "ProgramAttendanceChange",
  "ProgramAttendance",
  "ProgramSession",
  "ProgramScoreChange",
  "ProgramScore",
  "ProgramAssessmentGroup",
  "ProgramAssessment",
  "ProgramPayment",
  "ProgramInvoiceDiscount",
  "ProgramInvoice",
  "ProgramFeeExemption",
  "ProgramFeeItem",
  "ProgramCounter",
  "ProgressSeen",
  "ProgressLock",
  "ProgressEntryRevision",
  "ProgressEntry",
  "ProgressRecord",
  "ProgressTemplate",
  "ProgramCertificate",
  "ProgramStaffGroup",
  "ProgramParticipant",
];

export type TestMfa = { secret: Buffer; recoveryCodes: string[] };

/// Turns two-step verification ON for a user directly in the database — a confirmed credential and ten
/// recovery codes — for tests about SIGN-IN. (The enrolment flow itself is tested through the real routes.)
export async function enableMfa(userId: string): Promise<TestMfa> {
  const secret = generateTotpSecret();
  await db.mfaCredential.create({
    data: { userId, secretEnc: encryptSecret(secret, userId), confirmedAt: new Date() },
  });
  const recoveryCodes = generateRecoveryCodes();
  await db.mfaRecoveryCode.createMany({
    data: recoveryCodes.map((code) => ({ userId, codeHash: hashRecoveryCode(normaliseRecoveryCode(code)!) })),
  });
  return { secret, recoveryCodes };
}

/// The code an authenticator would show right now (`offsetSteps` shifts it by whole 30-second steps).
/// The server accepts the current step ±1, so offset 0 is safe even if a step boundary passes mid-request;
/// API tests that need a code the server must REFUSE use ±3 for the same reason.
export const codeFor = (secret: Buffer, offsetSteps = 0): string => totpAt(secret, Date.now(), offsetSteps);

/// Simulates time passing between sign-ins: forgets which step was last accepted, so the same current code
/// is acceptable again. (Tests about replay itself must NOT call this.)
export const rewindMfa = (userId: string) => db.mfaCredential.update({ where: { userId }, data: { lastUsedStep: null } });

export { Role };
