import { z } from "zod";
import { fail, ok } from "@/lib/api/envelope";
import { offsetMeta, parseOffsetPagination } from "@/lib/api/pagination";
import { validate } from "@/lib/api/validate";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { campusIdField, roleField } from "@/lib/members/http";
import { ownCampusOnly } from "@/lib/auth/campus-scope";
import { listMembers } from "@/lib/members/service";

// GET /api/v1/schools/[code]/members                                                       (plan §0.5.4)
// The school's people — ADMIN only. Offset-paged (the shared helpers: strict, never clamped) and filtered by role, campus, status
// (default: active) and a search over name and address. A person is returned as { userId, name, email, role, campus, status,
// joinedAt, permissions } and nothing else of their account, with the roles they hold at further campuses (ADR 0019): `posts` for the school's administrator, and for a campus administrator
// the role held at their own campus and only THAT there is another (`elsewhere`).
const query = z.object({
  role: roleField.optional(),
  campusId: campusIdField.optional(),
  status: z.enum(["active", "deactivated", "all"]).default("active"),
  q: z
    .string()
    .trim()
    .max(64, "Search for at most 64 characters.")
    .optional()
    .transform((value) => value || undefined),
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
    // A campus administrator's list is their own campus's; naming another campus is a 403 rather than an empty answer that hides the rule.
    const refused = ownCampusOnly(auth, filters.campusId);
    if (refused) return refused;
    const { members, total } = await listMembers(auth.tenant, filters, page);
    return ok({ members }, offsetMeta({ page: page.page, limit: page.limit, total }));
  }),
  { tenant: true, area: "people", roles: ["ADMIN", "CAMPUS_ADMIN"] },
);
