"use client";

import { Suspense, useLayoutEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";

/// The page area's loading state: from the press of a link until the next page is ready, the sidebar and the top bar stay
/// as they are and this area shows a placeholder, so a press is always answered on the screen.
///
/// It is a boundary in the shell and not a `loading.tsx` file, on purpose. A loading file also wraps the first answer to an
/// address: the server sends a 200 with the placeholder, and a page that then calls `forbidden()`, `notFound()` or
/// `redirect()` can no longer answer 403, 404 or 307. Every page here decides access itself (`requireTenantPage`), so each
/// one needs its real status. The page the browser loaded is therefore drawn without a boundary (the browser shows its own
/// progress for that one), and the boundary appears with the first move to another page, which has no status of its own.
///
/// Keyed by the path, as Next's own loading files are: every new page starts with the placeholder, and a change of the query
/// alone (`?section=`) keeps the page on the screen until its next state is ready.
export function PageLoadingBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // The path the browser loaded, until the person moves on; null from then on, also when they come back to it.
  const [loadedPath, setLoadedPath] = useState<string | null>(pathname);
  if (loadedPath !== null && loadedPath !== pathname) setLoadedPath(null);
  if (loadedPath === pathname) return children;
  return (
    <Suspense key={pathname} fallback={<PageLoading />}>
      {children}
    </Suspense>
  );
}

/// The outline of a page: a title with its line of text, a row of cards, a panel. Read out once, politely, as "Loading the
/// page"; the grey blocks are hidden from a screen reader and do not move for a person who asked for less motion.
function PageLoading() {
  // A new page starts at its top. The router scrolls there only when the page's top is outside the window, and in a window
  // that is scrolled by a little the top is inside it but under the sticky top bar.
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" }); // in braces, so that nothing is returned: React takes a returned value for a cleanup
  }, []);
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">Loading the page…</span>
      <div aria-hidden="true" className="space-y-6 motion-safe:animate-pulse">
        {/* As tall as `PageHeader` with a one-line description, so what follows starts about where the page's own content will. */}
        <div className="h-15 space-y-3 sm:h-17">
          <div className="h-7 w-48 max-w-full rounded-lg bg-line sm:h-8" />
          <div className="h-4 w-80 max-w-full rounded-lg bg-line sm:h-5" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="h-28 rounded-2xl border border-line bg-surface" />
          <div className="hidden h-28 rounded-2xl border border-line bg-surface sm:block" />
          <div className="hidden h-28 rounded-2xl border border-line bg-surface lg:block" />
        </div>
        <div className="h-32 rounded-2xl border border-line bg-surface sm:h-64" />
      </div>
    </div>
  );
}
