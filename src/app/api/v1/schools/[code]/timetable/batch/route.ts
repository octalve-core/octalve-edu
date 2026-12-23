import { Role } from "@prisma/client";
import { ok } from "@/lib/api/envelope";
import { validate } from "@/lib/api/validate";
import { withAuth, type TenantAuthContext } from "@/lib/auth/with-auth";
import { armsScope } from "@/lib/auth/campus-scope";
import { staffVisibleTo } from "@/lib/people/staff";
import { batchSaveTimetableSchema, timetableFailure } from "@/lib/timetable/http";
import { batchSaveTimetable } from "@/lib/timetable/service";

// POST /api/v1/schools/[code]/timetable/batch
// Only an administrator writes the timetable: a slot is one of the two things that give a teacher a class arm, for roll calls and results (lib/attendance/access.ts).
export const POST = withAuth(
  validate({ body: batchSaveTimetableSchema }, async (_req, auth: TenantAuthContext, _ctx: unknown, { body }) => {
    // A campus administrator works only on their own campus's arms (404 for another campus, 403 for a school-wide arm); the school's administrator on every one.
    if (auth.tenant.role === "CAMPUS_ADMIN") {
      const outOfScope = await armsScope(auth, [body.classArmId, ...body.slots.map((s) => s.classArmId)]);
      if (outOfScope) return outOfScope;
    }
    const result = await batchSaveTimetable(auth.tenant.tenantId, body, staffVisibleTo(auth.tenant));
    if (!result.ok) {
      return timetableFailure(result.failure, result.detail, result.clashes);
    }
    return ok(result.data, {}, 200);
  }),
  {
    tenant: true,
    roles: [Role.ADMIN, Role.CAMPUS_ADMIN],
  },
);
