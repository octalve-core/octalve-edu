import { Role } from "@prisma/client";
import { validate } from "@/lib/api/validate";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { actorOf, lmsAnswer } from "@/lib/lms/http";
import { gradeSubmissionSchema } from "@/lib/lms/validation";
import { gradeSubmission } from "@/lib/lms/service";

// PATCH /api/v1/schools/[code]/lms/assignments/[id]/submissions/[submissionId]/grade
export const PATCH = withAuth(
  validate(
    { body: gradeSubmissionSchema },
    async (_req, auth: TenantAuthContext, ctx: { params: Promise<{ code: string; id: string; submissionId: string }> }, { body }) => {
      const { id, submissionId } = await ctx.params;
      return lmsAnswer(await gradeSubmission(auth.tenant.tenantId, id, submissionId, actorOf(auth), body));
    },
  ),
  {
    tenant: true,
    records: true,
    roles: [Role.ADMIN, Role.CAMPUS_ADMIN, Role.TEACHING_STAFF],
  },
);
