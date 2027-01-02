import { Role } from "@prisma/client";
import { ok } from "@/lib/api/envelope";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { waitingDiscounts } from "@/lib/finance/waiting-discounts";

// GET /api/v1/schools/[code]/finance/discounts/pending - the discounts waiting for a school administrator (task 0107).
export const GET = withAuth(async (_req, auth: TenantAuthContext) => ok({ items: await waitingDiscounts(auth.tenant.tenantId) }), {
  tenant: true,
  roles: [Role.ADMIN],
});
