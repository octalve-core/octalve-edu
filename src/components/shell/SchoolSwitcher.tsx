"use client";

import Link from "next/link";
import { BuildingIcon, ChevronDownIcon, GraduationCapIcon } from "@/components/ui/icons";
import { ROLE_LABELS } from "@/lib/roles";
import { useShell } from "./ShellProvider";
import { useSidebar } from "./SidebarFrame";
import { useDisclosure } from "./useDisclosure";
import { FOCUS_RING, placeName } from "./nav";

const LABEL = "text-[11px] font-semibold tracking-wider text-fg-muted uppercase";

/// Under the brand in the sidebar: which school you are in, and — with two or more places — a way to change. One place is
/// plain text (nothing to switch to); none draws nothing. A place is a school, or a campus of it for somebody who holds a
/// role at each of several (ADR 0019): the campus is what tells those apart, so it is never cut. The entries are links to the
/// overview of the person's OWN places; opening one runs the same membership check as any other visit, so this grants nothing.
/// In the icon rail it is a building icon of the same height (so the navigation below does not move when the rail opens; at a
/// campus both leave room for a name on two lines); the switcher itself shows once the sidebar is open.
export function SchoolSwitcher() {
  const { schools, school, home } = useShell();
  const { open: sidebarOpen } = useSidebar();
  const { open, toggle, panelId, buttonRef, rootProps } = useDisclosure();
  const current = school ?? home;
  // Nothing is chosen and there are campuses to choose among: the instruction takes two lines, in the box that holds a campus's name on two.
  const asksWhere = !current && schools.some((s) => s.campus);
  const height = current?.campus || asksWhere ? "min-h-15" : "min-h-12";

  if (schools.length === 0) return null;

  if (!sidebarOpen) {
    return (
      <div className="px-3 pb-3">
        <div className={`flex ${height} items-center justify-center text-fg-muted`}>
          <BuildingIcon className="h-5 w-5" />
          <span className="sr-only">School: {current ? placeName(current) : "none chosen"}</span>
        </div>
      </div>
    );
  }

  if (schools.length === 1) {
    return (
      <div className="px-3 pb-3">
        <div className="flex min-h-12 flex-col justify-center px-2">
          <p className={LABEL}>School</p>
          <p className="mt-1 truncate text-sm font-semibold text-fg">{schools[0].name}</p>
        </div>
      </div>
    );
  }

  return (
    <div {...rootProps} className="relative px-3 pb-3">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
        className={`flex ${height} w-full items-center gap-2.5 rounded-xl border border-line bg-surface-2 px-3 text-left transition-colors hover:border-line-strong ${FOCUS_RING}`}
      >
        <GraduationCapIcon className="h-4 w-4 shrink-0 text-brand-fg" />
        <span className="min-w-0 flex-1">
          {current?.campus ? (
            <>
              <span className="block truncate text-xs text-fg-muted">
                <span className="sr-only">School: </span>
                {current.name}
                <span className="sr-only">, campus:</span>
              </span>
              <span className="line-clamp-2 text-sm font-semibold wrap-break-word text-fg">{current.campus}</span>
            </>
          ) : (
            <>
              <span className={`block ${LABEL}`}>School</span>
              <span className={`text-sm font-semibold text-fg ${asksWhere ? "line-clamp-2" : "block truncate"}`}>
                {current?.name ?? (asksWhere ? "Choose where to work" : "Choose a school")}
              </span>
            </>
          )}
        </span>
        <ChevronDownIcon className={`h-4 w-4 shrink-0 text-fg-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <ul
          id={panelId}
          className="absolute inset-x-3 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 shadow-menu"
        >
          {schools.map((s) => (
            <li key={s.address}>
              <Link
                href={`/schools/${s.address}`}
                aria-current={s.address === school?.address ? "true" : undefined}
                className={`flex min-h-12 flex-col justify-center rounded-xl px-3 py-1.5 transition-colors hover:bg-surface-2 aria-[current=true]:bg-brand-tint ${FOCUS_RING}`}
              >
                <span className={`text-sm font-semibold text-fg ${s.campus ? "wrap-break-word" : "truncate"}`}>{placeName(s)}</span>
                <span className="text-xs text-fg-muted">{ROLE_LABELS[s.role]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
