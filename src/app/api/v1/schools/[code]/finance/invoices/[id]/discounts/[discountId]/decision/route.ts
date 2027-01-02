import { Role } from "@prisma/client";
import { ok } from "@/lib/api/envelope";
import { validate } from "@/lib/api/validate";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { discountDecisionSchema, financeFailure } from "@/lib/finance/http";
import { decideInvoiceDiscount } from "@/lib/finance/service";

// POST /api/v1/schools/[code]/finance/invoices/[id]/discounts/[discountId]/decision  { decision: "approve" } | { decision: "refuse", reason }        (task 0107)
// A school administrator decides a discount that is waiting. Not their own.
export const POST = withAuth(
  validate(
    { body: discountDecisionSchema },
    async (_req, auth: TenantAuthContext, ctx: { params: Promise<{ code: string; id: string; discountId: string }> }, { body }) => {
      try {
        const { id, discountId } = await ctx.params;
        return ok(await decideInvoiceDiscount(auth.tenant.tenantId, id, discountId, body, auth.userId));
      } catch (err: unknown) {
        return financeFailure(err, "DISCOUNT_DECISION");
      }
    },
  ),
  { tenant: true, roles: [Role.ADMIN] },
);
