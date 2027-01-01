import { z } from "zod";
import { fail, ok } from "@/lib/api/envelope";
import { offsetMeta, parseOffsetPagination } from "@/lib/api/pagination";
import { validate } from "@/lib/api/validate";
import { createCampus } from "@/lib/auth/campus-scope";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { CAMPUS_WRITE_ROLES, READ_ROLES, idField, peopleFailure, peopleWriteLimited, textField } from "@/lib/people/http";
import { createStaff, listStaff } from "@/lib/people/staff";

// GET  /api/v1/schools/[code]/people/staff   — the school's staff records, A to Z, each with its sign-in state (none / invited / linked). ?q=, ?status=live|archived|all
//        (default live), ?campusId= (who works there), ?category=TEACHING|NON_TEACHING (the kind of the record), ?teachers=true (whoever may be given classes as a teacher).
// POST /api/v1/schools/[code]/people/staff   { campusId?, category, firstName, lastName, phone?, email? } — ADMIN only.
// Reads: ADMIN and staff (staff see school-wide records and those of the people who work at their own campus).
const query = z.object({
  q: z.string().max(100).optional(),
  status: z.enum(["live", "archived", "all"]).default("live"),
  campusId: idField.optional(),
  category: z.enum(["TEACHING", "NON_TEACHING"]).optional(),
  teachers: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});
const createBody = z.strictObject({
  campusId: idField.nullable().optional(),
  category: z.string({ error: "Choose teaching or non-teaching." }).max(20),
  firstName: textField,
  lastName: textField,
  phone: textField.nullable().optional(),
  email: textField.nullable().optional(),
});

export const GET = withAuth(
  validate({ query }, async (req, auth: TenantAuthContext, _ctx: unknown, { query: filters }) => {
    const page = parseOffsetPagination(req.nextUrl.searchParams);
    if (!page.ok)
      return fail(
        "Some of the query parameters are not valid.",
        400,
        "VALIDATION",
        page.issues.map((i) => ({ ...i, path: `query.${i.path}` })),
      );
    const { staff, total } = await listStaff(auth.tenant, filters, page);
    return ok({ staff }, offsetMeta({ page: page.page, limit: page.limit, total }));
  }),
  { tenant: true, area: "people", roles: READ_ROLES },
);

export const POST = withAuth(
  validate({ body: createBody }, async (_req, auth: TenantAuthContext, _ctx: unknown, { body }) => {
    const limited = await peopleWriteLimited(auth);
    if (limited) return limited;
    const campus = createCampus(auth, body.campusId);
    if (campus instanceof Response) return campus;
    const result = await createStaff(auth.tenant, auth.userId, { ...body, campusId: campus.campusId });
    return result.ok ? ok({ staff: result.staff }, {}, 201) : peopleFailure(result.reason, result.detail, "staff member");
  }),
  { tenant: true, roles: CAMPUS_WRITE_ROLES },
);
