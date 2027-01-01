import { Role } from "@prisma/client";
import { ok, fail } from "@/lib/api/envelope";
import { isPlausibleId, notFound } from "@/lib/academics/http";
import { studentAccess } from "@/lib/attendance/access";
import { studentReadScope } from "@/lib/auth/campus-scope";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { getStudentTranscript } from "@/lib/higher-ed/service";
import { getStudentFromAuth } from "@/lib/portal/portal-helpers";

// GET /api/v1/schools/[code]/higher-ed/transcript/[studentId]
// A pupil reads their own. A campus administrator reads their campus's pupils and the school-wide ones; other staff read the pupils whose attendance history
// is open to them (lib/attendance/access.ts: their campus, and for a teacher an arm they are assigned to). Anyone out of reach is the 404 an unknown id gets.
export const GET = withAuth(
  async (_req, auth: TenantAuthContext, ctx: { params: Promise<{ code: string; studentId: string }> }) => {
    const { studentId } = await ctx.params;

    if (auth.tenant.role === Role.STUDENT) {
      // The address names a pupil record, so "their own" is the record linked to the sign-in, not the account's id.
      const own = await auth.tenant.run((tx) => getStudentFromAuth(tx, auth.tenant.tenantId, auth.userId));
      if (own?.id !== studentId) return fail("You can only view your own academic transcript.", 403, "FORBIDDEN");
    } else {
      if (!isPlausibleId(studentId)) return notFound("student");
      // `studentReadScope` answers only for an administrator and `studentAccess` only for the other staff; each passes an ADMIN, who is school-wide.
      const refused =
        auth.tenant.role === Role.CAMPUS_ADMIN ? await studentReadScope(auth, studentId) : await studentAccess(auth, studentId);
      if (refused) return refused;
    }

    const transcript = await getStudentTranscript(auth.tenant.tenantId, studentId);
    return transcript ? ok({ transcript }) : notFound("student");
  },
  {
    tenant: true,
    area: "results", // a support view reads it with the report cards, not with the academic setup (task 0099)
    roles: [Role.ADMIN, Role.CAMPUS_ADMIN, Role.TEACHING_STAFF, Role.NON_TEACHING_STAFF, Role.STUDENT],
  },
);
