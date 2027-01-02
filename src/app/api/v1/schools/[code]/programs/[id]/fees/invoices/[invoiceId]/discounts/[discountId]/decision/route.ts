import { Role } from "@prisma/client";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { validate } from "@/lib/api/validate";
import { discountDecisionSchema } from "@/lib/finance/http";
import { respond } from "@/lib/programs/http";
import { decideProgramDiscount } from "@/lib/programs/fees-service";

type Ctx = { params: Promise<{ code: string; id: string; invoiceId: string; discountId: string }> };

/** POST /api/v1/schools/[code]/programs/[id]/fees/invoices/[invoiceId]/discounts/[discountId]/decision - a school administrator approves or refuses a waiting discount (task 0107). Not their own. */
export const POST = withAuth(
  validate({ body: discountDecisionSchema }, async (_req, auth: TenantAuthContext, { params }: Ctx, { body }) => {
    const { id, invoiceId, discountId } = await params;
    return respond(await decideProgramDiscount(auth, id, invoiceId, discountId, body));
  }),
  { tenant: true, roles: [Role.ADMIN] },
);
