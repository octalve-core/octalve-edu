import { fail, ok } from "@/lib/api/envelope";
import { reserveAttempt } from "@/lib/auth/rate-limit";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { isPlausibleId, notFound, postFailure } from "@/lib/members/http";
import { endPost } from "@/lib/members/posts";

// DELETE /api/v1/schools/[code]/members/[userId]/posts/[campusId]        (ADR 0019)
// Ends the role a person has at one further campus: a school administrator any, a campus administrator one at their own campus and below their own level. The rest of their work stays.
const CHANGES_PER_WINDOW = 60; // one allowance with the changes of the main role
type Ctx = { params: Promise<{ code: string; userId: string; campusId: string }> };

export const DELETE = withAuth(
  async (_req, auth: TenantAuthContext, ctx: Ctx) => {
    const { userId, campusId } = await ctx.params;
    if (!isPlausibleId(userId) || !isPlausibleId(campusId)) return notFound("member");
    if (!(await reserveAttempt(`member:change:${auth.tenant.tenantId}:${auth.userId}`, CHANGES_PER_WINDOW))) {
      return fail("Too many changes. Please try again in a few minutes.", 429, "RATE_LIMITED");
    }
    const result = await endPost(auth.tenant, auth.userId, userId, campusId);
    return result.ok ? ok({ ended: true, lessons: result.lessons }) : postFailure(result.reason);
  },
  { tenant: true, roles: ["ADMIN", "CAMPUS_ADMIN"] },
);
