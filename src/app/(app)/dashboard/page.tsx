import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { placeName, shortcutHref, type ShortcutQuery } from "@/components/shell/nav";
import { requirePageSession } from "@/lib/auth/page-session";
import { isPlatformAdmin, placesOf } from "@/lib/auth/places";
import { ROLE_LABELS } from "@/lib/roles";
import { ChevronRightIcon, GraduationCapIcon } from "@/components/ui/icons";

export const metadata: Metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

// The front door (PRD §7, domain-implementation-plan.md §0.5.2): after sign-in a person lands here and is routed to
// their school — one school goes straight in, several get a picker, none get an honest "ask your administrator".
// Somebody who holds a role at each of several campuses of one school chooses too: they act at one of them at a time (ADR 0019).
// The list comes from the person's OWN memberships (read through the user context); the link carries the place's
// address, which the school pages then verify against those same rows again — the picker grants nothing.
// The shortcuts of the installed app (src/app/manifest.ts) come here too, with what they ask for in the query; it goes on into the school.
// A platform administrator who belongs to no school goes to the platform pages: that is where their work is (task 0096).
export default async function DashboardPage({ searchParams }: { searchParams: Promise<ShortcutQuery> }) {
  const { session } = await requirePageSession({ family: true });
  const places = await placesOf(session.userId);
  if (places.length === 0 && (await isPlatformAdmin(session.userId))) redirect("/platform");
  const asked = await searchParams;
  if (places.length === 1) redirect(shortcutHref(places[0], asked));

  const displayName = session.user.name?.trim() || session.user.email || "there";
  const firstName = displayName.split(/\s+/)[0];

  return (
    <div>
      <h1 className="text-3xl font-bold tracking-tight text-fg">Welcome, {firstName}</h1>
      <p className="mt-2 text-base text-fg-muted">
        {places.length === 0
          ? "You're signed in, but you aren't a member of any school yet."
          : places.some((place) => place.campus)
            ? "Choose where to work. You can switch at any time from the list of your schools."
            : "Choose a school to open."}
      </p>

      <section aria-labelledby="schools-heading" className="mt-10">
        <h2 id="schools-heading" className="text-sm font-semibold tracking-wider text-fg-muted uppercase">
          Your schools
        </h2>

        {places.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-fg-muted">
            Ask your school administrator to invite you.
          </p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {places.map((place) => (
              <li key={place.address}>
                <Link
                  href={shortcutHref(place, asked)}
                  className="flex min-h-11 items-start gap-4 rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-line-strong hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-tint text-brand-fg"
                  >
                    <GraduationCapIcon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    {/* The campus comes last and is what tells two cards apart, so with one the name wraps and is never cut. */}
                    <span className={`block font-semibold text-fg ${place.campus ? "wrap-break-word" : "truncate"}`}>
                      {placeName(place)}
                    </span>
                    <span className="mt-0.5 block text-sm text-fg-muted">{ROLE_LABELS[place.role]}</span>
                    <span className="mt-2 block font-mono text-xs text-fg-muted">{place.code}</span>
                  </span>
                  <ChevronRightIcon className="mt-1 h-5 w-5 shrink-0 text-fg-muted" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
