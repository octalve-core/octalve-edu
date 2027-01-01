import { cache } from "react";
import type { ShellSchool } from "@/components/shell/nav";
import { prisma } from "@/lib/db";
import { parseSchoolAddress, schoolAddress } from "@/lib/tenant/address";
import { forTenant, forUser } from "@/lib/tenant/for-tenant";
import { trustedTenantId } from "@/lib/tenant/verified-tenant";
import { currentSession } from "./page-session";

// Where a person works or learns: their main role in each of their schools, and the role they hold at each further campus (ADR 0019). For the shell and the front door, which only show it: what a
// place lets somebody do is decided by the page and the API behind it, on every request. Never call these from `requirePageSession`, which runs on every move between pages.

const ROLE = { role: true, campusId: true, permissions: true } as const;

/// Every place of this person. Their schools, the oldest membership first; in a school the main role first, then the other campuses by name.
/// The schools and the roles are the person's own rows, read in the USER context. A campus's NAME belongs to the school, so it is read inside that school, and only where there is more than one
/// place to tell apart: somebody with one role in a school causes no further read.
export const placesOf = cache(async (userId: string): Promise<ShellSchool[]> => {
  const memberships = await forUser(userId).transaction((tx) =>
    tx.tenantMembership.findMany({
      // a deactivated membership is no membership, and a suspended school is not one the person can open (lib/platform: suspension)
      where: { userId, deactivatedAt: null, tenant: { suspendedAt: null } },
      select: { ...ROLE, tenant: { select: { id: true, code: true, name: true } }, posts: { select: ROLE } },
      orderBy: { createdAt: "asc" },
    }),
  );

  const places: ShellSchool[] = [];
  for (const { tenant, posts, role, campusId, permissions } of memberships) {
    const { code, name } = tenant;
    const campuses = posts.length === 0 ? null : await campusNames(tenant.id, [campusId, ...posts.map((post) => post.campusId)]);
    places.push({ address: code, code, name, campus: campuses?.get(campusId ?? "") ?? null, role, permissions });
    const further = posts.flatMap((post) => {
      const campus = campuses?.get(post.campusId);
      return campus
        ? [{ address: schoolAddress(code, post.campusId), code, name, campus, role: post.role, permissions: post.permissions }]
        : [];
    });
    places.push(...further.sort((a, b) => a.campus.localeCompare(b.campus)));
  }
  return places;
});

/// `tenantId` comes from the person's own membership rows, read just above in their own context: the proof `trustedTenantId` needs.
async function campusNames(tenantId: string, ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const rows = await forTenant(trustedTenantId(tenantId)).transaction((tx) =>
    tx.campus.findMany({ where: { tenantId, id: { in: ids.filter((id) => id !== null) } }, select: { id: true, name: true } }),
  );
  return new Map(rows.map((campus) => [campus.id, campus.name]));
}

/// Whether the shell shows this person the "Platform" link. The platform pages and API decide access themselves, on every request.
export const isPlatformAdmin = cache(async (userId: string): Promise<boolean> => {
  const person = await prisma.user.findUnique({ where: { id: userId }, select: { isPlatformAdmin: true } });
  return Boolean(person?.isPlatformAdmin);
});

/// The campus an address names, for the title of the browser's tab: two tabs of one school are otherwise called the same. Only for a further campus where the signed-in person holds a role, so an
/// address somebody made up tells them nothing; the address of a main role reads nothing at all.
export async function campusInTitle(segment: string): Promise<string | null> {
  const named = parseSchoolAddress(segment);
  if (!named || named.campusId === null) return null;
  const session = await currentSession();
  if (!session) return null;
  const address = schoolAddress(named.code, named.campusId);
  return (await placesOf(session.userId)).find((place) => place.address === address)?.campus ?? null;
}
