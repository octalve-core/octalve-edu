import { Role } from "@prisma/client";
import { validate } from "@/lib/api/validate";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { studentScope } from "@/lib/auth/campus-scope";
import { isPlausibleId } from "@/lib/academics/http";
import { submitAssignmentSchema } from "@/lib/lms/validation";
import { actorOf, lmsAnswer } from "@/lib/lms/http";
import { submitAssignment } from "@/lib/lms/service";
import { z } from "zod";

// `studentId` is for staff submitting on a student's behalf. A student may name only their own record (the service refuses any other), so it is never what decides whose work this is.
const submitBodySchema = submitAssignmentSchema.extend({
  studentId: z.string().refine(isPlausibleId, "Not a valid student id.").optional(),
});

// POST /api/v1/schools/[code]/lms/assignments/[id]/submissions
export const POST = withAuth(
  validate(
    { body: submitBodySchema },
    async (_req, auth: TenantAuthContext, ctx: { params: Promise<{ code: string; id: string }> }, { body }) => {
      const { id } = await ctx.params;
      // A campus administrator submits only for their own campus's students (404 for another campus or an unknown student, 403 for a school-wide one); a teacher's reach is judged by the service.
      if (auth.tenant.role === Role.CAMPUS_ADMIN && body.studentId) {
        const outOfScope = await studentScope(auth, body.studentId);
        if (outOfScope) return outOfScope;
      }
      return lmsAnswer(await submitAssignment(auth.tenant.tenantId, id, actorOf(auth), body), 201);
    },
  ),
  {
    tenant: true,
    roles: [Role.STUDENT, Role.ADMIN, Role.CAMPUS_ADMIN, Role.TEACHING_STAFF],
  },
);
