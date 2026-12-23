import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getUserMemberships } from "./memberships";
import { RETURN_TO_HEADER, loginPathFor } from "./return-to";
import { getSession } from "./session";

/// The session guard for PAGES (the API's is `withAuth`). Not signed in → /login, with the page that was asked for in
/// the address, so signing in comes back to it (`return-to.ts`; that page then decides again who may see it). Wrapped in
/// React's `cache`, so the layout that draws the shell and the page inside it ask in the same request and the database is
/// hit once.
/// **Every page must call this (or `requireTenantPage`) itself**: a layout does not re-render on a client-side
/// navigation between the pages it wraps, so the layout only DISPLAYS who is signed in — it is never the guard.
///
/// The memberships feed the shell's navigation (which schools exist for this person, and their role in each). That is
/// display data: what a school page or API lets someone do is decided there, from the membership, on every request.
export const requirePageSession = cache(async () => {
  const session = await getSession();
  if (!session) redirect(loginPathFor((await headers()).get(RETURN_TO_HEADER)));
  const [memberships, person] = await Promise.all([
    getUserMemberships(session.userId),
    prisma.user.findUnique({ where: { id: session.userId }, select: { isPlatformAdmin: true } }),
  ]);
  // Display only (the shell's "Platform" link): the platform pages and API decide access themselves, on every request.
  return { session, memberships, isPlatformAdmin: Boolean(person?.isPlatformAdmin) };
});
