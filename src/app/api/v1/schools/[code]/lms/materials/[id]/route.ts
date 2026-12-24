import { Role } from "@prisma/client";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { actorOf, lmsAnswer } from "@/lib/lms/http";
import { archiveLearningMaterial } from "@/lib/lms/service";

// DELETE /api/v1/schools/[code]/lms/materials/[id]
export const DELETE = withAuth(
  async (_req, auth: TenantAuthContext, ctx: { params: Promise<{ code: string; id: string }> }) => {
    const { id } = await ctx.params;
    return lmsAnswer(await archiveLearningMaterial(auth.tenant.tenantId, id, actorOf(auth)));
  },
  {
    tenant: true,
    roles: [Role.ADMIN, Role.CAMPUS_ADMIN, Role.TEACHING_STAFF],
  },
);
