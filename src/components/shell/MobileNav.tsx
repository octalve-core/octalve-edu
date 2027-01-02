"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSignOut } from "@/components/auth/useSignOut";
import { Button } from "@/components/ui/Button";
import { GraduationCapIcon, LogOutIcon, MoreIcon, UserIcon, XIcon } from "@/components/ui/icons";
import { ROLE_LABELS } from "@/lib/roles";
import { useShell } from "./ShellProvider";
import { SoonTag } from "./SoonTag";
import { FOCUS_RING, groupNav, initialsOf, isActive, navFor, placeName } from "./nav";

const TAB =
  "flex min-h-14 w-full flex-col items-center justify-center gap-1 rounded-xl px-2 text-xs font-medium text-fg-muted transition-colors hover:text-fg aria-[current=page]:bg-brand-tint aria-[current=page]:font-semibold aria-[current=page]:text-brand-fg";
const SHEET_ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg";

/// Phone navigation (below `lg`): a floating bottom tab bar in place of a hamburger drawer, and a "More" sheet for
/// everything that doesn't fit — switching school or campus, the pages that don't fit the bar (under the same section headings as
/// the desktop sidebar; a section of one has no heading), pages that aren't built yet, Profile, and Sign out. The sheet is a
/// native modal `<dialog>`, so the focus trap, Escape, an inert page behind it and focus returning to "More" come from
/// the platform rather than hand-rolled code.
export function MobileNav({ name, email, family = false }: { name: string | null; email: string | null; family?: boolean }) {
  const pathname = usePathname();
  const { userId, schools, school, home, platform } = useShell();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { signOut, pending, error, question } = useSignOut(userId);

  const items = navFor(home, platform);
  const tabs = items.filter((item) => item.href);
  const soon = items.filter((item) => !item.href);
  const displayName = name?.trim() || email || "Account";

  // Phone tab bar allows up to 4 primary tabs; remaining tabs are accessible via the "More" sheet.
  const MAX_PHONE_BAR_TABS = 4;
  const barTabs = tabs.length > 5 ? tabs.slice(0, MAX_PHONE_BAR_TABS) : tabs;
  const overflowTabs = tabs.length > 5 ? tabs.slice(MAX_PHONE_BAR_TABS) : [];
  const isMoreActive = overflowTabs.some((item) => isActive(pathname, item));
  const moreGroups = groupNav(overflowTabs);

  // Any navigation closes the sheet (closing an already-closed dialog is a no-op).
  useEffect(() => {
    dialogRef.current?.close();
  }, [pathname]);

  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-3 bottom-3 z-30 pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden">
        <ul className="flex gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-menu">
          {barTabs.map((item) => (
            <li key={item.label} className="flex-1">
              <Link href={item.href!} aria-current={isActive(pathname, item) ? "page" : undefined} className={`${TAB} ${FOCUS_RING}`}>
                <item.icon className="h-5 w-5" />
                {item.label}
              </Link>
            </li>
          ))}
          <li className="flex-1">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={sheetOpen}
              aria-current={isMoreActive ? "page" : undefined}
              onClick={() => {
                dialogRef.current?.showModal();
                setSheetOpen(true);
              }}
              className={`${TAB} ${FOCUS_RING}`}
            >
              <MoreIcon className="h-5 w-5" />
              More
            </button>
          </li>
        </ul>
      </nav>

      {/* The <dialog> fills the screen (transparent), so a tap anywhere outside the sheet lands on the dialog itself and
          closes it. */}
      <dialog
        ref={dialogRef}
        aria-labelledby="more-sheet-title"
        onClose={() => setSheetOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-fg backdrop:bg-black/60 open:flex open:flex-col lg:hidden"
      >
        <div className="mt-auto max-h-[85dvh] overflow-y-auto rounded-t-3xl border border-b-0 border-line bg-surface px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-menu">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-strong text-sm font-bold text-white"
            >
              {initialsOf(name, email)}
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="more-sheet-title" className="truncate text-base font-semibold text-fg">
                {displayName}
              </h2>
              {name?.trim() && email && <p className="truncate text-xs text-fg-muted">{email}</p>}
              {home && (
                <p className={`mt-0.5 text-xs font-medium text-brand-fg ${home.campus ? "wrap-break-word" : "truncate"}`}>
                  {ROLE_LABELS[home.role]} · {placeName(home)}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-fg-2 transition-colors hover:bg-surface-2 hover:text-fg ${FOCUS_RING}`}
            >
              <XIcon className="h-5 w-5" />
              <span className="sr-only">Close</span>
            </button>
          </div>

          {schools.length > 1 && (
            <section aria-labelledby="switch-school-title" className="mt-3 border-t border-line pt-2">
              <h3 id="switch-school-title" className="px-3 pt-1 pb-1 text-[11px] font-semibold tracking-wider text-fg-muted uppercase">
                Your schools
              </h3>
              <ul>
                {schools.map((s) => (
                  <li key={s.address}>
                    <Link
                      href={`/schools/${s.address}`}
                      aria-current={s.address === school?.address ? "true" : undefined}
                      className={`${SHEET_ROW} aria-[current=true]:bg-brand-tint aria-[current=true]:text-brand-fg ${FOCUS_RING}`}
                    >
                      <GraduationCapIcon className="h-5 w-5 shrink-0" />
                      <span className="min-w-0">
                        <span className={`block ${s.campus ? "wrap-break-word" : "truncate"}`}>{placeName(s)}</span>
                        <span className="block text-xs font-normal text-fg-muted">{ROLE_LABELS[s.role]}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <ul className="mt-3 border-t border-line pt-2">
            {moreGroups.map((group, index) => (
              <li
                key={group.section?.id ?? group.items[0].label}
                className={!group.section && index > 0 ? "mt-1 border-t border-line pt-1" : undefined}
              >
                {group.section && (
                  <h3 className="px-3 pt-3 pb-1 text-[11px] font-semibold tracking-wider text-fg-muted uppercase">{group.section.label}</h3>
                )}
                <ul>
                  {group.items.map((item) => (
                    <li key={item.label}>
                      <Link
                        href={item.href!}
                        aria-current={isActive(pathname, item) ? "page" : undefined}
                        className={`${SHEET_ROW} aria-[current=page]:bg-brand-tint aria-[current=page]:text-brand-fg ${FOCUS_RING}`}
                      >
                        <item.icon className="h-5 w-5" />
                        {item.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
            {soon.map(({ label, icon: Icon }) => (
              <li key={label}>
                <span className={`${SHEET_ROW} text-fg-muted hover:bg-transparent hover:text-fg-muted`}>
                  <Icon className="h-5 w-5" />
                  {label}
                  <SoonTag />
                </span>
              </li>
            ))}
            {!family && (
              <li>
                <Link href="/account" className={`${SHEET_ROW} ${FOCUS_RING}`}>
                  <UserIcon className="h-5 w-5" />
                  Profile
                </Link>
              </li>
            )}
          </ul>

          <div className="mt-2 border-t border-line pt-3">
            {question && (
              <p role="alert" className="mb-3 px-3 text-xs font-medium text-fg">
                {question}
              </p>
            )}
            <Button variant="secondary" className="w-full" loading={pending} onClick={signOut}>
              {!pending && <LogOutIcon className="h-4 w-4" />}
              {question ? "Sign out anyway" : "Sign out"}
            </Button>
            {error && (
              <p role="alert" className="mt-2 text-center text-xs font-medium text-danger-text">
                {error}
              </p>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}
