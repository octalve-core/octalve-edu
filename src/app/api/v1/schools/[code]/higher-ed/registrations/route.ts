import { Role } from "@prisma/client";
import { z } from "zod";
import { ok, fail } from "@/lib/api/envelope";
import { validate } from "@/lib/api/validate";
import { courseRegistrationScope, studentScope } from "@/lib/auth/campus-scope";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { higherEdFailure } from "@/lib/higher-ed/http";
import { registerStudentCourse, gradeStudentCourse } from "@/lib/higher-ed/service";
import { getStudentForWork } from "@/lib/portal/portal-helpers";
import { PracticeError } from "@/lib/question-bank/practice-service";

const registerSchema = z.strictObject({
  studentId: z.string().min(1, "Student ID is required."),
  courseId: z.string().min(1, "Course ID is required."),
  periodId: z.string().min(1, "Academic period/semester ID is required."),
});

const gradeSchema = z.strictObject({
  registrationId: z.string().min(1, "Registration ID is required."),
  score: z.number().min(0).max(100),
});

// GET /api/v1/schools/[code]/higher-ed/registrations (registration metadata)
export const GET = withAuth(
  async () => {
    return ok({ message: "Course registration portal active" });
  },
  {
    tenant: true,
    area: "academics",
    roles: [Role.ADMIN, Role.CAMPUS_ADMIN, Role.TEACHING_STAFF, Role.NON_TEACHING_STAFF, Role.STUDENT],
  },
);

// POST /api/v1/schools/[code]/higher-ed/registrations (student course registration)
// A pupil registers their own record, and not while suspended (task 0028). A campus administrator registers their own campus's pupils: another campus's is
// the 404 an unknown id gets, a school-wide pupil's is the school administrator's (ADR 0016). The term must be one of the pupil's calendar (the service).
export const POST = withAuth(
  validate({ body: registerSchema }, async (_req, auth: TenantAuthContext, _ctx: unknown, { body }) => {
    if (auth.tenant.role === Role.STUDENT) {
      try {
        // The body names a pupil record, so "themselves" is the record linked to the sign-in, not the account's id.
        const own = await auth.tenant.run((tx) => getStudentForWork(tx, auth.tenant.tenantId, auth.userId));
        if (own?.id !== body.studentId) return fail("Students can only register courses for themselves.", 403, "FORBIDDEN");
      } catch (error) {
        if (error instanceof PracticeError) return fail(error.message, error.statusCode, error.code);
        throw error;
      }
    } else {
      const refused = await studentScope(auth, body.studentId);
      if (refused) return refused;
    }
    const registered = await registerStudentCourse(auth.tenant.tenantId, body);
    return registered.ok ? ok({ registration: registered.data }, {}, 201) : higherEdFailure(registered.failure);
  }),
  {
    tenant: true,
    roles: [Role.ADMIN, Role.CAMPUS_ADMIN, Role.STUDENT],
  },
);

// PATCH /api/v1/schools/[code]/higher-ed/registrations (grade submission)
// The school's administrator, and a campus administrator for their own campus's pupils. Teaching staff are not listed: nothing in the schema says which
// courses a member of staff teaches, so there is no "their own course" to hold a teacher to.
export const PATCH = withAuth(
  validate({ body: gradeSchema }, async (_req, auth: TenantAuthContext, _ctx: unknown, { body }) => {
    const refused = await courseRegistrationScope(auth, body.registrationId);
    if (refused) return refused;
    const graded = await gradeStudentCourse(auth.tenant.tenantId, auth.userId, body);
    return graded.ok ? ok({ registration: graded.data }) : higherEdFailure(graded.failure);
  }),
  {
    tenant: true,
    roles: [Role.ADMIN, Role.CAMPUS_ADMIN],
  },
);
