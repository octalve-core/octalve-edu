import { readJsonBody } from "@/lib/api/validate";
import { NextRequest } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/db";
import { ok, fail } from "@/lib/api/envelope";
import { validateCSRF } from "@/lib/auth/csrf";
import { reserveAttempt, refundAttempt, getClientIp } from "@/lib/auth/rate-limit";
import { hashPassword } from "@/lib/auth/password";
import { checkNewPassword } from "@/lib/auth/password-policy";
import { isBreachedPassword, BREACHED_MESSAGE } from "@/lib/auth/pwned-password";
import { slugifyTenantCode, isValidTenantCode } from "@/lib/tenant/validate-code";
import { setTenantContext } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";
import { mfaConfigured } from "@/lib/auth/mfa/secret-box";
import { createFirstPlatformAdmin } from "@/lib/setup/platform";
import { defaultSchoolType } from "@/lib/setup/school-type";
import { isSetupComplete, setupKind } from "@/lib/setup/status";
import { expectedSetupToken, setupTokenMatches } from "@/lib/setup/token";

// First-run set-up (PRD §4's "one-time setup wizard" onboarding row; task 0096). What it sets up is `setupKind()`'s answer: a Solo install's one
// school and its administrator, or the first platform administrator of an installation for several schools, which offers it only while SETUP_TOKEN
// guards it. Where there is none, the whole route is a 404, not just the page.

const account = {
  name: z.string().trim().min(1, "Administrator name is required"),
  email: z.string().trim().email("Valid email address is required").toLowerCase(),
  password: z.string().superRefine((value, ctx) => {
    const problem = checkNewPassword(value); // the one shared rule (setup, reset, change)
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  }),
  setupToken: z.string().optional(),
};
const schoolSchema = z.object({ schoolName: z.string().trim().min(1, "School name is required"), ...account });
const platformSchema = z.object(account).transform((person) => ({ ...person, schoolName: null }));

const unexpected = (error: unknown) => {
  console.error("[SETUP_POST_ERROR]", error);
  return fail("An unexpected error occurred during setup. Please try again.", 500, "INTERNAL");
};

/**
 * GET /api/v1/setup
 * Public. Returns whether this server's first-run setup is complete.
 */
export async function GET() {
  if (setupKind() === null) {
    return fail("Not found", 404, "NOT_FOUND");
  }

  // Unknown (the database did not answer) is told as "not complete", so a deployer isn't locked out of their own bootstrap step by a transient connection error.
  return ok({ setupComplete: (await isSetupComplete()) === true, requiresToken: expectedSetupToken() !== null });
}

/**
 * POST /api/v1/setup
 * One-time bootstrap: the Solo instance's single Tenant and its first ADMIN, or
 * the first platform administrator of an installation for several schools.
 * Guarded by CSRF + IP rate limiting + SETUP_TOKEN (optional in Solo, required
 * otherwise) + an atomic step in the database (only one concurrent request can
 * ever complete it) + a row in the matching log in the same transaction.
 */
export async function POST(req: NextRequest) {
  const kind = setupKind();
  if (kind === null) {
    return fail("Not found", 404, "NOT_FOUND");
  }

  if (!validateCSRF(req)) {
    return fail("Cross-origin request blocked", 403, "CSRF");
  }

  // Reserve-then-refund: the slot is taken now, before any slow work, and
  // handed back only on success (so failed attempts are what count).
  const clientIp = getClientIp(req);
  const limitKey = `setup:${clientIp}`;
  if (!(await reserveAttempt(limitKey))) {
    return fail("Too many setup attempts from this IP. Please try again later.", 429, "RATE_LIMITED");
  }

  const read = await readJsonBody(req);
  if (!read.ok) return read.response;
  const body = read.json;

  // The kind of school is the server's decision (DEFAULT_SCHOOL_TYPE), never the browser's — a body that tries to say is refused, not ignored.
  if (typeof body === "object" && body !== null && "schoolType" in body) {
    return fail("The type of school is set by the server, not by this form.", 400, "VALIDATION");
  }

  const parsed = kind === "school" ? schoolSchema.safeParse(body) : platformSchema.safeParse(body);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Invalid payload", 400, "VALIDATION");
  }

  const { email, password, name, setupToken, schoolName } = parsed.data;

  const expectedToken = expectedSetupToken();
  if (expectedToken !== null && !setupTokenMatches(expectedToken, req.headers.get("x-setup-token") || setupToken || "")) {
    return fail("Invalid or missing setup token. Check your server environment settings.", 401, "BAD_SETUP_TOKEN");
  }

  // The first administrator's password is the most valuable one on the install. (After the token: a request without it must not make this server call out.)
  if (await isBreachedPassword(password)) {
    return fail(BREACHED_MESSAGE, 400, "VALIDATION");
  }

  // An installation for several schools: the account and nothing else. Its schools are made on the platform pages.
  if (schoolName === null) {
    try {
      const made = await createFirstPlatformAdmin({ name, email, password });
      if (!made.ok) return fail("Setup has already been completed.", 409, "ALREADY_COMPLETE");
      console.log(`[FIRST_RUN_SETUP] First platform administrator created: ${email} from IP ${clientIp}`);
      await refundAttempt(limitKey);
      return ok(
        {
          message: "Platform administrator created successfully. Setup is now complete.",
          admin: { id: made.id, name, email },
          // The platform pages need two-step verification, which needs a key on this server: said now, while the deployer is still at the settings.
          twoStepReady: mfaConfigured(),
        },
        {},
        201,
      );
    } catch (error) {
      return unexpected(error);
    }
  }

  // Read (and validated) before anything is written: a mistyped DEFAULT_SCHOOL_TYPE stops setup with a clear message instead of making the wrong kind of school.
  let schoolType: ReturnType<typeof defaultSchoolType>;
  try {
    schoolType = defaultSchoolType();
  } catch (err) {
    console.error("[SETUP_CONFIG_ERROR]", err);
    return fail("The server's DEFAULT_SCHOOL_TYPE setting is not valid. Fix it and restart.", 500, "SERVER_CONFIG");
  }

  try {
    const currentSettings = await prisma.systemSettings.findUnique({
      where: { id: "global" },
    });
    if (currentSettings?.setupComplete) {
      return fail("Setup has already been completed.", 409, "ALREADY_COMPLETE");
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return fail("An account with this email address already exists", 409, "DUPLICATE_EMAIL");
    }

    const passwordHash = await hashPassword(password);
    const userAgent = req.headers.get("user-agent") || "unknown";

    let tenantCode = slugifyTenantCode(schoolName);
    if (!isValidTenantCode(tenantCode)) {
      tenantCode = `school-${crypto.randomBytes(3).toString("hex")}`;
    }

    const result = await prisma.$transaction(async (tx) => {
      await tx.systemSettings.upsert({
        where: { id: "global" },
        update: {},
        create: { id: "global", setupComplete: false },
      });

      const updateResult = await tx.systemSettings.updateMany({
        where: { id: "global", setupComplete: false },
        data: { setupComplete: true },
      });

      if (updateResult.count === 0) {
        throw new Error("SETUP_ALREADY_COMPLETED");
      }

      const tenant = await tx.tenant.create({
        data: { code: tenantCode, name: schoolName, schoolType },
      });

      const admin = await tx.user.create({
        data: { email, name, passwordHash },
      });

      // The tenant was minted a few lines up by this very transaction, so its id is as verified as an id can be;
      // everything tenant-scoped below (the membership, the audit row) is written inside its context.
      await setTenantContext(tx, trustedTenantId(tenant.id));

      await tx.tenantMembership.create({
        data: { userId: admin.id, tenantId: tenant.id, role: Role.ADMIN },
      });

      await tx.auditLog.create({
        data: {
          tenantId: tenant.id,
          actorUserId: admin.id,
          action: "SETUP_WIZARD_COMPLETE",
          targetType: "SystemSettings",
          targetId: "global",
          afterValue: { ip: clientIp, userAgent, email: admin.email, name: admin.name },
        },
      });

      return { tenant, admin };
    });

    console.log(
      `[FIRST_RUN_SETUP] Tenant "${result.tenant.name}" (${result.tenant.code}) administrator created: ${result.admin.email} from IP ${clientIp}`,
    );

    await refundAttempt(limitKey);

    return ok(
      {
        message: "Administrator account created successfully. Setup is now complete.",
        admin: { id: result.admin.id, name: result.admin.name, email: result.admin.email },
        tenant: { id: result.tenant.id, code: result.tenant.code, name: result.tenant.name },
      },
      {},
      201,
    );
  } catch (error) {
    if (error instanceof Error && error.message === "SETUP_ALREADY_COMPLETED") {
      return fail("Setup has already been completed.", 409, "ALREADY_COMPLETE");
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return fail("A record with a conflicting unique value already exists.", 409, "CONFLICT");
    }
    return unexpected(error);
  }
}
