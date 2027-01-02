import { Role } from "@prisma/client";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { reserveAttempt } from "@/lib/auth/rate-limit";
import { fail } from "@/lib/api/envelope";
import { codeStatus, makeCode, stopCode } from "@/lib/family/codes";
import { codeResponse } from "@/lib/family/http";
import { isPlausibleId, notFound } from "@/lib/people/http";

// The access code of one guardian (task 0108, ADR 0020): how it stands, a new one (shown once, the one before it stops), and stopping it.
type Ctx = { params: Promise<{ code: string; id: string }> };
const CODES_PER_WINDOW = 60;

export const GET = withAuth(
  async (_req, auth: TenantAuthContext, ctx: Ctx) => {
    const { id } = await ctx.params;
    if (!isPlausibleId(id)) return notFound("guardian");
    return codeResponse(await codeStatus(auth.tenant, "guardian", id));
  },
  { tenant: true, roles: [Role.ADMIN, Role.CAMPUS_ADMIN] },
);

export const POST = withAuth(
  async (_req, auth: TenantAuthContext, ctx: Ctx) => {
    const { id } = await ctx.params;
    if (!isPlausibleId(id)) return notFound("guardian");
    if (!(await reserveAttempt(`access-code:make:${auth.tenant.tenantId}:${auth.userId}`, CODES_PER_WINDOW))) {
      return fail("Too many codes at once. Please try again in a few minutes.", 429, "RATE_LIMITED");
    }
    return codeResponse(await makeCode(auth.tenant, auth.userId, "guardian", id), 201);
  },
  { tenant: true, roles: [Role.ADMIN, Role.CAMPUS_ADMIN] },
);

export const DELETE = withAuth(
  async (_req, auth: TenantAuthContext, ctx: Ctx) => {
    const { id } = await ctx.params;
    if (!isPlausibleId(id)) return notFound("guardian");
    return codeResponse(await stopCode(auth.tenant, auth.userId, "guardian", id));
  },
  { tenant: true, roles: [Role.ADMIN, Role.CAMPUS_ADMIN] },
);
