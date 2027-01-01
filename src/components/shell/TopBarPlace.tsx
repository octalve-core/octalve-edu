"use client";

import { brand } from "@/lib/brand";
import { useShell } from "./ShellProvider";

/// Beside the brand mark in the top bar below `lg`, where there is no breadcrumb. At one of several campuses it says which: the pages of two campuses look alike, and what somebody saves goes to
/// the one they are at. For everybody else it is the product's name. Text only: switching is under More.
export function TopBarPlace() {
  const { school } = useShell();
  if (!school?.campus) return <span className="text-base font-bold tracking-tight text-fg">{brand.name}</span>;
  return (
    <span className="min-w-0">
      <span className="block truncate text-xs leading-4 text-fg-muted">
        {school.name}
        <span className="sr-only">,</span>
      </span>
      <span className="line-clamp-2 text-sm leading-4 font-semibold wrap-break-word text-fg">{school.campus}</span>
    </span>
  );
}
