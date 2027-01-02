import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { RETURN_TO_HEADER, loginPathFor } from "./return-to";
import { getSession } from "./session";

/// Who is signed in, or null. Shared within one request, so the layout, the page and the page's title ask the database once.
export const currentSession = cache(() => getSession({ family: true }));

/// The session guard for PAGES (the API's is `withAuth`). Not signed in → /login, with the page that was asked for in
/// the address, so signing in comes back to it (`return-to.ts`; that page then decides again who may see it).
/// **Every page must call this (or `requireTenantPage`) itself**: a layout does not re-render on a client-side
/// navigation between the pages it wraps, so the layout only DISPLAYS who is signed in — it is never the guard.
///
/// It reads the session and nothing else, because it runs on every move between pages. What the shell shows (the person's schools and campuses, the "Platform" link) is read by the layout and the
/// front door, which are drawn once for a full load: `places.ts`.
export async function requirePageSession(wanted: { family?: boolean } = {}) {
  const session = await currentSession();
  if (!session) redirect(loginPathFor((await headers()).get(RETURN_TO_HEADER)));
  // A page that did not ask for access-code sessions is not for one (ADR 0020): the family goes to its own front door.
  if (session.family && !wanted.family) redirect("/dashboard");
  return { session };
}
