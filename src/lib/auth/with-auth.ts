import type { NextRequest } from "next/server";
import { Permission, type Role } from "@prisma/client";
import { fail, noStore } from "@/lib/api/envelope";
import { holdsNul, NUL_MESSAGE } from "@/lib/api/no-nul";
import { isAuthorized } from "@/lib/auth/authorize";
import { validateCSRF } from "@/lib/auth/csrf";
import { TWO_STEP_MESSAGES, TWO_STEP_REQUIRED, twoStepOwed } from "@/lib/auth/two-step-requirement";
import { getSessionFromRequest, type ResolvedSession } from "@/lib/auth/session";
import { recordSupport } from "@/lib/support/session";
import type { SupportArea } from "@/lib/support/areas";
import { forTenant, type Tx } from "@/lib/tenant/for-tenant";
import { resolveTenant, type TenantContext } from "@/lib/tenant/resolve-tenant";

// The shared route guard (same name and call shape as AlEemaan's, replacing its requireAdmin()). Authorization
// stays in route handlers, never in Next.js middleware — CVE-2025-29927 was a critical middleware-bypass, and
// this design already put every check in handlers; it's now a stated rule (docs/auth-review-2026-09-29.md
// finding 16).
//
//   withAuth(handler)                                   — a signed-in person, nothing tenant-specific
//   withAuth(handler, { tenant: true })                 — + the URL's school, VERIFIED against the person's own
//                                                         membership (resolve-tenant.ts), with a tenant-scoped
//                                                         database handle
//   withAuth(handler, { tenant: true, roles: [...] })   — + the role they hold IN THAT SCHOOL is in the list
//   withAuth(handler, { tenant: true, permissions: [...] }) — + they hold one of the permissions IN THAT SCHOOL, or are its ADMIN
//                                                         (and `roles` too: role OR permission) — the rule is lib/auth/authorize.ts
//
// `roles` is only legal with `tenant: true` (a type error otherwise, and a throw at construction if the types are
// bypassed): a role only means something against a specific, verified tenant's membership, and "any membership
// anywhere has this role" would let an ADMIN of school A through on school B's routes — a cross-tenant privilege
// escalation. `permissions` is held to the same rule: they are read from the membership in that school.

export type AuthContext = ResolvedSession;

/// What a tenant route receives: the session, plus the school it was verified against.
export type TenantAuthContext = AuthContext & {
  tenant: TenantContext & {
    /// Runs `fn` in ONE transaction with the tenant context set — the only door to tenant-scoped data. The id it
    /// uses is the verified one; there is no parameter to get wrong.
    run<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  };
};

/// The Next.js route context of a `/…/[code]/…` route.
export type TenantRouteContext = { params: Promise<{ code: string }> };

/// `family` (ADR 0020): a plain route a session of an access code may use too. A school's routes take such a session by themselves, held to its own school as pupil or parent.
export type PlainOptions = { tenant?: false; roles?: never; permissions?: never; family?: boolean };
/// `area` is the part of the school this route belongs to (ADR 0017). It matters ONLY inside a platform administrator's support view, which is read-only
/// and limited to the areas the school granted: a route that declares none is not reachable from a support view at all.
/// `records` (task 0109): this route writes scores or attendance, which a school may ask teaching staff to have two-step verification for.
export type TenantOptions = {
  tenant: true;
  roles?: readonly Role[];
  permissions?: readonly Permission[];
  area?: SupportArea;
  records?: boolean;
};
export type WithAuthOptions = PlainOptions | TenantOptions;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/// One body for "no such school", "not a member" and "your role isn't allowed here" — see resolve-tenant.ts.
const NO_ACCESS = "You don't have access to this school.";

export function withAuth<C = unknown>(
  handler: (req: NextRequest, auth: AuthContext, routeContext: C) => Promise<Response> | Response,
  options?: PlainOptions,
): (req: NextRequest, routeContext: C) => Promise<Response>;
export function withAuth<C extends TenantRouteContext>(
  handler: (req: NextRequest, auth: TenantAuthContext, routeContext: C) => Promise<Response> | Response,
  options: TenantOptions,
): (req: NextRequest, routeContext: C) => Promise<Response>;
export function withAuth(
  handler: (req: NextRequest, auth: never, routeContext: never) => Promise<Response> | Response,
  options: WithAuthOptions = {},
) {
  if ("permissions" in options && options.tenant !== true) {
    throw new Error(
      "withAuth: `permissions` needs `tenant: true` — a permission only means something against a specific verified school's " +
        "membership (domain-implementation-plan.md §1.7).",
    );
  }
  if ("roles" in options && options.tenant !== true) {
    throw new Error(
      "withAuth: `roles` needs `tenant: true` — a role only means something against a specific verified school " +
        "(domain-implementation-plan.md §0.5.2).",
    );
  }
  const tenantOptions = options.tenant === true ? options : null;
  if (tenantOptions?.roles !== undefined && !Array.isArray(tenantOptions.roles)) {
    throw new Error("withAuth: `roles` must be an array");
  }
  if (tenantOptions?.permissions !== undefined) {
    const wanted = tenantOptions.permissions;
    // An empty list would read as "everyone" to a reader of the route; an unknown value is a typo that would never match.
    if (!Array.isArray(wanted) || wanted.length === 0) throw new Error("withAuth: `permissions` must be a non-empty array");
    for (const permission of wanted) {
      if (!(Object.values(Permission) as string[]).includes(permission))
        throw new Error(`withAuth: unknown permission "${String(permission)}"`);
    }
  }

  return async (req: NextRequest, routeContext: unknown): Promise<Response> => {
    // CSRF is enforced HERE for every state-changing method, not left as a per-route opt-in call — one forgotten
    // validateCSRF() in one route is a real gap, and every school shares one origin. The refusals are uncacheable
    // too: every response this wrapper emits is, not only the handler's success path.
    if (!SAFE_METHODS.has(req.method) && !validateCSRF(req)) {
      return noStore(fail("Cross-origin request blocked", 403, "CSRF"));
    }

    const session = await getSessionFromRequest(req, { family: true });
    if (!session) {
      return noStore(fail("Authentication required", 401, "UNAUTHENTICATED"));
    }
    // Refused unless the route says otherwise: a new route is closed to an access code until somebody opens it (ADR 0020).
    if (session.family && !tenantOptions && !("family" in options && options.family)) {
      return noStore(fail("Sign in with an e-mail address and password to do this.", 403, "FAMILY_SESSION"));
    }

    let auth: AuthContext | TenantAuthContext = session;
    if (tenantOptions) {
      // The URL's `[code]` is a lookup key and nothing more; the membership decides.
      const params = await (routeContext as TenantRouteContext | undefined)?.params;
      const resolved = await resolveTenant({
        userId: session.userId,
        code: params?.code ?? "",
        support: session.support,
        family: session.family,
      });
      if (!resolved.ok) {
        return noStore(
          resolved.status === 500
            ? fail("This installation is misconfigured. Contact your administrator.", 500, resolved.code)
            : fail(NO_ACCESS, 403, resolved.code),
        );
      }
      const { tenant } = resolved;
      // The decision is lib/auth/authorize.ts (role OR permission; an ADMIN implies every permission) — the same one 403 body
      // whichever way it refuses, so the response never says whether a role or a permission was the problem.
      if (!isAuthorized(tenant, { roles: tenantOptions.roles, permissions: tenantOptions.permissions })) {
        return noStore(fail(NO_ACCESS, 403, "FORBIDDEN"));
      }
      // After the authorization, so that somebody who may not be here is answered the same as ever. Not for a support view: the platform asks its own.
      if (!tenant.support) {
        const owed = await twoStepOwed({
          userId: session.userId,
          tenantId: tenant.tenantId,
          role: tenant.role,
          records: tenantOptions.records,
        });
        if (owed) return noStore(fail(TWO_STEP_MESSAGES[owed], 403, TWO_STEP_REQUIRED));
      }
      // A support view (ADR 0017): read-only, only the granted areas, and every request leaves a row in the school's log and the platform's. The same
      // one 403 body as any refusal - and a request the database cannot tie to a LIVE grant (just revoked, just expired) is refused too.
      if (tenant.support) {
        const area = tenantOptions.area;
        if (!SAFE_METHODS.has(req.method) || !area || !tenant.support.areas.includes(area))
          return noStore(fail(NO_ACCESS, 403, "FORBIDDEN"));
        const recorded = await recordSupport(session.userId, tenant.tenantId, tenant.support.grantId, "SUPPORT_ACCESS", {
          method: req.method,
          path: req.nextUrl.pathname,
          area,
        });
        if (!recorded) return noStore(fail(NO_ACCESS, 403, "FORBIDDEN"));
      }
      auth = { ...session, tenant: { ...tenant, run: (fn) => forTenant(tenant.tenantId).transaction(fn) } };
    }

    // A NUL character in the address (a path segment, or a key or value of the query string) names nothing the database can hold, so it is refused for every route, whatever
    // the route does with the value: a 404 for a path segment, a 400 for the query string. After the checks above (someone who may not be here is told so first), before the
    // handler. The body is checked by validate(). lib/api/no-nul.ts
    const pathParams = await (routeContext as { params?: Promise<unknown> } | undefined)?.params;
    if (holdsNul(pathParams)) return noStore(fail("Not found.", 404, "NOT_FOUND"));
    if (holdsNul([...req.nextUrl.searchParams])) {
      return noStore(fail("Some of the query parameters are not valid.", 400, "VALIDATION", [{ path: "query", message: NUL_MESSAGE }]));
    }

    const response = await handler(req, auth as never, routeContext as never);
    // Responses to an authenticated request are user-specific: never cache.
    try {
      if (!response.headers.has("Cache-Control")) {
        response.headers.set("Cache-Control", "private, no-store");
      }
    } catch {
      // Immutable headers (e.g. Response.redirect) — handlers should return a NextResponse.
    }
    return response;
  };
}
