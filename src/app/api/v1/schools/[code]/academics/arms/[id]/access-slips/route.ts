import { Role } from "@prisma/client";
import { z } from "zod";
import { fail } from "@/lib/api/envelope";
import { validate } from "@/lib/api/validate";
import { reserveAttempt } from "@/lib/auth/rate-limit";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { isPlausibleId, notFound } from "@/lib/academics/http";
import { classSlips } from "@/lib/family/codes";
import { codeResponse } from "@/lib/family/http";

// POST /api/v1/schools/[code]/academics/arms/[id]/access-slips  { for: "guardian" | "student" }        (task 0108)
// The codes of one class, to print. Shown once.
type Ctx = { params: Promise<{ code: string; id: string }> };
const body = z.strictObject({ for: z.enum(["guardian", "student"]) });

export const POST = withAuth(
  validate({ body }, async (_req, auth: TenantAuthContext, ctx: Ctx, { body: asked }) => {
    const { id } = await ctx.params;
    if (!isPlausibleId(id)) return notFound("arm");
    if (!(await reserveAttempt(`access-code:slips:${auth.tenant.tenantId}:${auth.userId}`, 10))) {
      return fail("Too many at once. Please try again in a few minutes.", 429, "RATE_LIMITED");
    }
    return codeResponse(await classSlips(auth.tenant, auth.userId, id, asked.for), 201);
  }),
  { tenant: true, roles: [Role.ADMIN, Role.CAMPUS_ADMIN] },
);
