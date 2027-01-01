import type { Permission, Prisma, Role } from "@prisma/client";

// Where somebody works in a school (ADR 0019): the campus of their main role, and that of every role they hold at a further campus (a post). A service that chooses PEOPLE by campus asks here,
// so that no list forgets the second kind. Which role a REQUEST acts in is another question: lib/tenant/acting.ts.
//
// `holds` and `staffRecordAt` answer with an `OR`. Put them inside `AND: [...]` when the `where` has another one: of two spread `OR` keys only the last is left, and nothing says so.

export type RoleFilter = { campusId?: string | { in: string[] }; role?: Role | { in: Role[] }; permissions?: { has: Permission } };

/// Somebody who holds a role like this one, as the main role or at a further campus. Everything asked for is true of one and the same role.
export const holds = (role: RoleFilter): { OR: Prisma.TenantMembershipWhereInput[] } => ({ OR: [role, { posts: { some: role } }] });

/// The staff record of somebody who works at this campus: the campus keeps the record, or the person it is linked to holds a role there (`active`: and has not been deactivated).
export const staffRecordAt = (
  campusId: string | { in: string[] },
  { active = false }: { active?: boolean } = {},
): { OR: Prisma.StaffRecordWhereInput[] } => ({
  OR: [{ campusId }, { membership: { is: { ...(active ? { deactivatedAt: null } : {}), ...holds({ campusId }) } } }],
});

/// The roles of a membership, for the functions below.
export const PLACES = {
  role: true,
  campusId: true,
  permissions: true,
  deactivatedAt: true,
  campus: { select: { name: true } },
  posts: {
    select: { role: true, campusId: true, permissions: true, campus: { select: { name: true } } },
    orderBy: [{ campus: { name: "asc" } }, { id: "asc" }],
  },
} satisfies Prisma.TenantMembershipSelect;
type WithPlaces = Prisma.TenantMembershipGetPayload<{ select: typeof PLACES }>;

/// `campusId` null: the whole school.
export type Place = { role: Role; campusId: string | null; campusName: string | null; permissions: Permission[] };

/// Every role the person holds, the main one first and the others by the name of their campus.
export const placesOf = (member: WithPlaces): Place[] =>
  [member, ...member.posts].map(({ role, campusId, permissions, campus }) => ({
    role,
    campusId,
    campusName: campus?.name ?? null,
    permissions,
  }));

/// Whether somebody may be given a class or a lesson of this campus (null: of the whole school): their record is the whole school's or that campus's, or the person it is linked to, an active
/// member, works there. Which role they hold there is not asked, as it never was.
export function mayTeachAt(record: { campusId: string | null; membership: WithPlaces | null }, classCampusId: string | null): boolean {
  if (classCampusId === null || record.campusId === null || record.campusId === classCampusId) return true;
  const { membership } = record;
  return membership !== null && membership.deactivatedAt === null && placesOf(membership).some((place) => place.campusId === classCampusId);
}

/// Whether the person holds a role at a campus other than this one. A role for the whole school is not one: what it means for a campus administrator is decided where it is asked, as before.
export const worksAtAnother = (member: WithPlaces | null, campusId: string | null): boolean =>
  member !== null && placesOf(member).some((place) => place.campusId !== null && place.campusId !== campusId);

/// The campuses somebody with a staff record works at: the one that keeps the record and those of their roles. None for a record of the whole school whose person is bound to no campus.
export const campusesOfStaff = (record: { campusId: string | null; membership: WithPlaces | null }): string[] => {
  const roles = record.membership && record.membership.deactivatedAt === null ? placesOf(record.membership) : [];
  return [...new Set([record.campusId, ...roles.map((place) => place.campusId)])].filter((id): id is string => id !== null);
};
