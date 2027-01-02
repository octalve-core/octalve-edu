import { Role } from "@prisma/client";
import { z } from "zod";
import { isCalendarDay } from "@/lib/activity/rules";
import { listActivity } from "@/lib/activity/service";
import { fail, noStore, ok } from "@/lib/api/envelope";
import { parseCursorPagination } from "@/lib/api/pagination";
import { validate, type Parsed } from "@/lib/api/validate";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";

// GET /api/v1/schools/[code]/activity?action=&actor=&from=&to=&limit=&after=   what the school's audit log says of who did what (task 0109), newest first. The school's
// administrators only: not a campus administrator (a row carries no campus), and not a support view (no `area`).

const day = z.string().refine(isCalendarDay, "Give a date as YYYY-MM-DD.");
const query = z.object({
  action: z.string().min(1).max(100).optional(),
  actor: z.string().trim().min(1).max(200).optional(),
  from: day.optional(),
  to: day.optional(),
});

export const GET = withAuth(
  validate({ query }, async (req, auth: TenantAuthContext, _ctx: unknown, { query: filters }: Parsed<undefined, z.infer<typeof query>>) => {
    const page = parseCursorPagination(req.nextUrl.searchParams, { defaultLimit: 50 });
    if (!page.ok) return fail("Some of the query parameters are not valid.", 400, "VALIDATION", page.issues);
    const { items, actions, meta } = await listActivity(auth.tenant, filters, page);
    return noStore(ok({ items, actions }, meta));
  }),
  { tenant: true, roles: [Role.ADMIN] },
);
