import { z } from "zod";
import { fail, ok } from "@/lib/api/envelope";
import { validate } from "@/lib/api/validate";
import { reserveAttempt } from "@/lib/auth/rate-limit";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { isPlausibleId, notFound, postChangesField, postFailure } from "@/lib/members/http";
import { setPosts } from "@/lib/members/posts";
import { stepUpProofSchema } from "@/lib/school-settings/http";
import { verifyStepUpProof } from "@/lib/school-settings/service";
import { stepUpFailure } from "@/lib/school-settings/step-up";

// PATCH /api/v1/schools/[code]/members/[userId]/posts  { posts: [{ campusId, role | null, permissions? }], stepUp? }        (ADR 0019)
// Gives, changes and ends the roles a person has at campuses other than their main one: a school administrator's only, all of the changes or none, audited with before and after. Making somebody a
// campus administrator needs a fresh proof of who is asking. The rules are in lib/members/posts.ts.
const CHANGES_PER_WINDOW = 60; // one allowance with the changes of the main role
type Ctx = { params: Promise<{ code: string; userId: string }> };

const body = z.strictObject({ posts: postChangesField, stepUp: stepUpProofSchema.optional() });

export const PATCH = withAuth(
  validate({ body }, async (_req, auth: TenantAuthContext, ctx: Ctx, { body: asked }) => {
    const { userId } = await ctx.params;
    if (!isPlausibleId(userId)) return notFound("member");
    if (!(await reserveAttempt(`member:change:${auth.tenant.tenantId}:${auth.userId}`, CHANGES_PER_WINDOW))) {
      return fail("Too many changes. Please try again in a few minutes.", 429, "RATE_LIMITED");
    }
    if (asked.stepUp) {
      const proof = await verifyStepUpProof(auth.userId, asked.stepUp);
      if (!proof.ok) return stepUpFailure(proof);
    }
    const result = await setPosts(auth.tenant, auth.userId, userId, asked.posts, asked.stepUp !== undefined);
    if (!result.ok) return postFailure(result.reason, result.index);
    const { posts, changed, approvesNothingAt, lessonsLeft } = result;
    return ok({ posts, changed, approvesNothingAt, lessonsLeft });
  }),
  { tenant: true, roles: ["ADMIN"] },
);
