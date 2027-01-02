import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { SECTIONS } from "@/components/shell/nav";
import { requirePageSession } from "@/lib/auth/page-session";
import { isPlatformAdmin, placesOf } from "@/lib/auth/places";
import { SIDEBAR_COOKIE, SIDEBAR_SECTIONS_COOKIE, parseFoldedSections, parseSidebarCollapsed } from "@/lib/shell-prefs";
import { supportBanner } from "@/lib/support/session";

/// Every signed-in page lives in this route group and so inside the shell. The layout only DISPLAYS who is signed in and
/// where they work or learn — a layout isn't re-rendered when someone navigates between the pages it wraps, so each
/// page calls `requirePageSession()` (or `requireTenantPage`) itself; the call is cached per request, so that costs nothing
/// extra. What the shell shows is never what decides access. The sidebar's two remembered choices are cookies read here, like
/// the theme, so the first paint already has the right width and the right folded sections.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { session } = await requirePageSession({ family: true });
  const [places, platform, support, jar] = await Promise.all([
    placesOf(session.userId),
    isPlatformAdmin(session.userId),
    supportBanner(session.userId, session.support),
    cookies(),
  ]);

  // A support view (ADR 0017) is not a membership, so the school is added to the navigation for as long as the view is live.
  const schools = [...places];
  if (support && !schools.some((s) => s.code === support.code))
    schools.push({ address: support.code, code: support.code, name: support.name, campus: null, role: "ADMIN", permissions: [] });

  return (
    <AppShell
      user={{ id: session.userId, name: session.user.name, email: session.user.email, family: Boolean(session.family) }}
      schools={schools}
      platform={platform}
      support={support}
      sidebarCollapsed={parseSidebarCollapsed(jar.get(SIDEBAR_COOKIE)?.value)}
      foldedSections={parseFoldedSections(
        jar.get(SIDEBAR_SECTIONS_COOKIE)?.value,
        SECTIONS.map((section) => section.id),
      )}
    >
      {children}
    </AppShell>
  );
}
