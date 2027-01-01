import type { Permission, Prisma, Role } from "@prisma/client";
import type { Tx } from "@/lib/tenant/for-tenant";

// A request acts in ONE of the roles a person holds in a school (ADR 0019). lib/tenant/resolve-tenant.ts decides which, from the address. A service that looks the person up AGAIN, inside the
// transaction that changes something (so that somebody removed a moment ago is not trusted on a read from before), has to look up that same role and no other: that is what this file is for.
// Reading `TenantMembership` for it directly would answer with the main role whatever the request acts in.

/// Who is asking. `postCampusId` comes from the resolved tenant (`TenantContext.postCampusId`): the campus of the post the request acts at, or null for the main role.
export type Actor = { tenantId: string; userId: string; postCampusId: string | null };

/// The actor of a request, out of its resolved tenant.
export function actorIn(tenant: { tenantId: string; postCampusId: string | null }, userId: string): Actor {
  return { tenantId: tenant.tenantId, userId, postCampusId: tenant.postCampusId };
}

export type ActingRole = { role: Role; campusId: string | null; permissions: readonly Permission[] };

const ROLE = { role: true, campusId: true, permissions: true } as const;

/// The post itself, without asking whether the membership is active: for a caller that has just read it.
export function postAt(tx: Tx, who: { tenantId: string; userId: string; campusId: string }): Promise<ActingRole | null> {
  const { tenantId, userId, campusId } = who;
  return tx.staffPost.findUnique({ where: { tenantId_userId_campusId: { tenantId, userId, campusId } }, select: ROLE });
}

/// The role the request acts in, read now. null when the person is no longer an active member of the school, or no longer holds that post.
export async function actingRole(tx: Tx, actor: Actor): Promise<ActingRole | null> {
  const { tenantId, userId, postCampusId } = actor;
  const membership = await tx.tenantMembership.findFirst({ where: { tenantId, userId, deactivatedAt: null }, select: ROLE });
  if (!membership || postCampusId === null) return membership;
  return postAt(tx, { tenantId, userId, campusId: postCampusId });
}

/// Which classes count in the role the request acts in. A person has ONE staff record in a school, and with it one list of classes, at whichever campuses those are. At a post it is the
/// classes of that campus and of the whole school; in the main role it is all of them except those at a campus where they hold a post, which are that post's. So somebody with no post
/// sees no difference, and what another campus's rule refuses is still refused after this.
export async function classesOfRole(tx: Tx, actor: Actor): Promise<Prisma.ClassGroupWhereInput> {
  const { tenantId, userId, postCampusId } = actor;
  if (postCampusId !== null) return { OR: [{ campusId: null }, { campusId: postCampusId }] };
  const posts = await tx.staffPost.findMany({ where: { tenantId, userId }, select: { campusId: true } });
  return posts.length === 0 ? {} : { OR: [{ campusId: null }, { campusId: { notIn: posts.map((post) => post.campusId) } }] };
}
