import { Prisma, Role } from "@prisma/client";
import { ok, fail, unexpected } from "@/lib/api/envelope";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { deleteCustomDomain } from "@/lib/domains/service";

// DELETE /api/v1/schools/[code]/domains/[id]
export const DELETE = withAuth(
  async (_req, auth: TenantAuthContext, ctx: { params: Promise<{ code: string; id: string }> }) => {
    const { id } = await ctx.params;
    try {
      await deleteCustomDomain(auth.tenant.tenantId, id);
      return ok({ success: true, message: "Custom domain removed" });
    } catch (e: unknown) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025") return fail("Not found.", 404, "NOT_FOUND");
      return unexpected("domains: delete", e);
    }
  },
  {
    tenant: true,
    roles: [Role.ADMIN],
  },
);
