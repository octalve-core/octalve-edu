"use client";

import { usePathname } from "next/navigation";
import { brand } from "@/lib/brand";
import { useShell } from "./ShellProvider";
import { pageLabel } from "./nav";

/// "Riverside Academy / Users" — where you are, in the top bar. The first crumb is the school the path is in (or the
/// product, on a page outside any school); then the campus, for somebody with more than one place in the school (with little
/// room it is the school's name that gives way); the last is the page, which `aria-current="page"` marks.
export function Breadcrumb() {
  const pathname = usePathname();
  const { school } = useShell();
  const page = pageLabel(pathname);

  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex items-center gap-2 text-sm">
        <li className="max-w-72 truncate text-fg-muted">{school?.name ?? brand.name}</li>
        {school?.campus && (
          <>
            <li aria-hidden="true" className="text-fg-muted">
              /
            </li>
            <li className="max-w-60 shrink-0 truncate text-fg-2">{school.campus}</li>
          </>
        )}
        {page && (
          <>
            <li aria-hidden="true" className="text-fg-muted">
              /
            </li>
            <li aria-current="page" className="font-semibold whitespace-nowrap text-fg">
              {page}
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}
