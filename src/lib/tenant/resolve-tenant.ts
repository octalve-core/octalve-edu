import type { Permission, Role, SchoolType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { assertRlsEnforced } from "@/lib/tenant/assert-rls";
import { postAt } from "@/lib/tenant/acting";
import { parseSchoolAddress, schoolAddress } from "@/lib/tenant/address";
import { forUser } from "@/lib/tenant/for-tenant";
import { liveSupportView, type SupportView } from "@/lib/support/session";
import { trustedTenantId, type VerifiedTenantId } from "@/lib/tenant/verified-tenant";

// The tenant trust boundary (domain-implementation-plan.md §0.5.2, "`resolveTenant`"). The URL's `[code]` segment
// is a LOOKUP KEY, never a claim: it is resolved to a tenant, and the caller's own membership in that tenant is
// then looked up. No membership → refused, whatever the URL says. This is the only place a request becomes a
// `VerifiedTenantId`.
//
// A person can hold a role at each of several campuses (ADR 0019). A request acts at ONE of them: the segment names either
// the main role (`<code>`) or the post at a campus (`<code>~<campus>`), and what comes back is that role, with its campus
// and its permissions, in the same shape. Nothing after this point needs to know that there are others.

export type TenantContext = {
  tenantId: VerifiedTenantId;
  /// The school's OWN code: for what is written for somebody else (an e-mail, a printed page) and for the logs.
  tenantCode: string;
  /// How this request named the school: its code for the main role, `<code>~<campus>` for a post. Every link and request made FOR THIS PERSON is built from it, so that what is
  /// opened at one campus stays at that campus.
  address: string;
  /// The campus of the post the request acts at, or null for the main role. A service that reads the person again passes it on (lib/tenant/acting.ts).
  postCampusId: string | null;
  tenantName: string;
  /// What kind of school this is — it decides the kind of academic period (term / semester / cohort). Read from the tenant row.
  schoolType: SchoolType;
  /// The role the caller acts in IN THIS TENANT: their main role, or the one of the post the address names. Never "any role anywhere".
  role: Role;
  /// The campus that role is anchored to. An ADMIN is tenant-wide whatever this is (it is bookkeeping for an
  /// admin — AlEemaan's branch rule, kept identical on purpose); other roles are scoped to it.
  campusId: string | null;
  /// The extra capabilities that role carries IN THIS TENANT (plan §1.7). Empty for an ADMIN (who implies them all — see
  /// lib/auth/authorize.ts) and for anyone not granted any. Read from the same row as the role, on every request.
  permissions: readonly Permission[];
  /// Present ONLY inside a platform administrator's support view of this school (ADR 0017): the role above is ADMIN so the school's own screens read normally,
  /// but the view is read-only and limited to these areas until `endsAt` - lib/auth/with-auth.ts and requireTenantPage enforce that.
  support?: SupportView;
};

export type ResolveResult =
  | { ok: true; tenant: TenantContext }
  /// 403: no such school, a malformed address, the caller is not a member, or they hold no post at the campus it names —
  /// deliberately ONE answer, so the response cannot be used to find out which schools or campuses exist.
  /// 500: the installation cannot be trusted to isolate schools — `DEPLOYMENT_MODE=solo` but the database does not hold
  /// exactly one tenant, or the database role does not really enforce row-level security — fail closed. The cause goes to
  /// the log; the caller only learns that the installation is misconfigured.
  | { ok: false; status: 403 | 500; code: "FORBIDDEN" | "TENANT_MISCONFIGURED" };

const FAMILY_ROLES: readonly Role[] = ["PARENT", "STUDENT"];
const FORBIDDEN: ResolveResult = { ok: false, status: 403, code: "FORBIDDEN" };

/// `DEPLOYMENT_MODE=solo` only changes WHERE the tenant comes from (the install's one row), never whether the
/// membership is verified. If that variable were wrong on a SaaS deployment — or a second tenant appeared in a Solo
/// install — "the first tenant row" would become "every signed-in person gets school one"; so the invariant that
/// exactly one tenant exists is asserted on every resolution, and a violation is a 500, not a guess.
async function soloTenant(): Promise<{ id: string; code: string; name: string } | "misconfigured"> {
  const rows = await prisma.tenant.findMany({ take: 2, select: { id: true, code: true, name: true } });
  if (rows.length !== 1) {
    console.error(
      `[TENANT_MISCONFIGURED] DEPLOYMENT_MODE=solo but the database holds ${rows.length === 0 ? "no" : "more than one"} tenant`,
    );
    return "misconfigured";
  }
  return rows[0];
}

export async function resolveTenant(input: {
  userId: string;
  /// The address segment: `<code>` or `<code>~<campus>` (lib/tenant/address.ts).
  code: string;
  /// The support view this sign-in has open (session.support). Only consulted when the person has NO membership in the school: a real member is a member.
  support?: { tenantId: string; openedAt: Date };
  /// Set for a session opened with an access code (ADR 0020): that one school, as pupil or parent, and nothing else.
  family?: { tenantId: string };
}): Promise<ResolveResult> {
  const address = parseSchoolAddress(input.code);
  if (!address) return FORBIDDEN;
  const { code, campusId } = address;

  // The database role must really be subject to row-level security (checked once per process) — before any tenant
  // data is looked up. Garbage codes above never reach it: refusing them says nothing about the install.
  try {
    await assertRlsEnforced();
  } catch (error) {
    console.error(`[TENANT_MISCONFIGURED] ${error instanceof Error ? error.message : String(error)}`);
    return { ok: false, status: 500, code: "TENANT_MISCONFIGURED" };
  }

  // Which tenant the membership is looked up in: the one the URL's code names (SaaS) — or, in Solo, the install's
  // single tenant BY ID, with the URL's code only checked against it. (Looking up by the URL's code in both modes
  // would make the Solo code check redundant; the whole point of Solo is that the tenant does NOT come from the URL.)
  let tenantFilter: { code: string } | { id: string } = { code };
  if (process.env.DEPLOYMENT_MODE === "solo") {
    const only = await soloTenant();
    if (only === "misconfigured") return { ok: false, status: 500, code: "TENANT_MISCONFIGURED" };
    if (only.code !== code) return FORBIDDEN;
    tenantFilter = { id: only.id };
  }

  // The caller's membership in the tenant with this code, read through the user context (the one path by which a
  // person may see their own memberships before any tenant is known). Tenant is not tenant-scoped data.
  const { membership, acting } = await forUser(input.userId).transaction(async (tx) => {
    const membership = await tx.tenantMembership.findFirst({
      // A deactivated membership is no membership: the person was removed from this school (the row stays for history), and their posts with it.
      // A suspended school is, to its members, a school that does not answer: the same refusal as no membership (platform administrators suspend schools).
      where: { userId: input.userId, tenant: { ...tenantFilter, suspendedAt: null }, deactivatedAt: null },
      select: { role: true, campusId: true, permissions: true, tenant: { select: { id: true, code: true, name: true, schoolType: true } } },
    });
    if (!membership || campusId === null) return { membership, acting: membership };
    // The post the address names. The same person's, in the same school: the membership above is what makes it count.
    return { membership, acting: await postAt(tx, { tenantId: membership.tenant.id, userId: input.userId, campusId }) };
  });
  if (input.family && (campusId !== null || membership?.tenant.id !== input.family.tenantId || !FAMILY_ROLES.includes(membership.role))) {
    return FORBIDDEN;
  }
  if (!membership) {
    // A support view is of the school, never of a post in it.
    if (!input.support || campusId !== null) return FORBIDDEN;
    const school = await prisma.tenant.findFirst({
      where: { ...tenantFilter, id: input.support.tenantId, suspendedAt: null },
      select: { id: true, code: true, name: true, schoolType: true },
    });
    const view = school ? await liveSupportView(input.userId, school.id, input.support.openedAt) : null;
    if (!school || !view) return FORBIDDEN;
    return {
      ok: true,
      tenant: {
        tenantId: trustedTenantId(school.id), // verified: the database function has just named a live grant for exactly this school
        tenantCode: school.code,
        address: school.code,
        postCampusId: null,
        tenantName: school.name,
        schoolType: school.schoolType,
        role: "ADMIN",
        campusId: null,
        permissions: [],
        support: view,
      },
    };
  }

  if (!acting) return FORBIDDEN;

  return {
    ok: true,
    tenant: {
      tenantId: trustedTenantId(membership.tenant.id), // verified: the caller's own membership row names it
      tenantCode: membership.tenant.code,
      address: schoolAddress(membership.tenant.code, campusId),
      postCampusId: campusId,
      tenantName: membership.tenant.name,
      schoolType: membership.tenant.schoolType,
      role: acting.role,
      campusId: acting.campusId,
      permissions: acting.permissions,
    },
  };
}
