"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ShieldCheckIcon } from "@/components/ui/icons";
import { ROLE_LABELS } from "@/lib/roles";
import { readSchoolPath } from "@/lib/tenant/address";
import { mayOpenPage, schoolPageAt } from "@/lib/tenant/page-access";
import { useShell } from "./ShellProvider";
import { FOCUS_RING, placeName, type ShellSchool } from "./nav";

// What a page that does not open says to somebody with more than one place in the school (ADR 0019): a request acts at one place at a time, so a page can be closed at one of them and open at
// another. Client components, because Next draws these views together with the layout and keeps them over moves between pages: one drawn on the server would speak about an earlier page.
//
// Everything is worked out from the address and the person's OWN places, which the browser already has. The server's answer is the same for everybody, and nothing here depends on whether a record,
// or the campus an address names, exists.

type Offer = { place: ShellSchool; href: string };

/// The page in view, and the person's other places in the SAME school whose role opens it, each with the link to the same page and query there.
function useElsewhere() {
  const pathname = usePathname();
  const query = useSearchParams();
  const { schools } = useShell();
  const named = readSchoolPath(pathname);
  if (!named) return { mine: [], at: null, page: null, others: [] };
  const mine = schools.filter((place) => place.code === named.code);
  const at = mine.find((place) => place.address === named.address) ?? null;
  const page = schoolPageAt(named.rest, query.get("section"));
  const search = query.size > 0 ? `?${query}` : "";
  const others: Offer[] = page
    ? mine
        .filter((place) => place !== at && mayOpenPage(place, page))
        .map((place) => ({ place, href: `/schools/${place.address}${named.rest}${search}` }))
    : [];
  return { mine, at, page, others };
}

const MAIN_BUTTON = `inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-strong px-5 py-3 text-center text-sm font-semibold text-white shadow-lg shadow-brand-strong/25 transition-colors hover:bg-brand-strong-hover ${FOCUS_RING}`;

function Offers({ others }: { others: readonly Offer[] }) {
  return (
    <ul className="mt-6 flex flex-col items-center gap-3">
      {others.map(({ place, href }) => (
        <li key={place.address} className="max-w-full">
          <Link href={href} className={`${MAIN_BUTTON} max-w-full wrap-break-word`}>
            Open it at {place.campus ?? place.name}, as {ROLE_LABELS[place.role]}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/// The 403 view. A stranger, and a member with nowhere else to open the page, read the same words, which name nothing: not the school, not whether it exists.
export function ClosedPage() {
  const { mine, at, page, others } = useElsewhere();
  const noRoleThere = mine.length > 0 && !at;
  const wrongRole = at !== null && page !== null && !mayOpenPage(at, page) && others.length > 0;

  let heading = "You don't have access to this school";
  let text =
    "Check the address, or ask your school administrator to invite you. If you belong to a school, you can reach it from your dashboard.";
  if (noRoleThere) {
    heading = "You have no role at the campus in this address";
    text = "It may be a colleague's address, or one from before your role there ended.";
    if (others.length > 0) text += " You can open the same page where you do work:";
  } else if (wrongRole) {
    heading = at.campus ? `Your role at ${at.campus} can't open this page` : "Your role here can't open this page";
    text = `You are at ${placeName(at)}, as ${ROLE_LABELS[at.role]}. ${others.length === 1 ? "Your other role can open it:" : "Your other roles can open it:"}`;
  }
  const offers = noRoleThere || wrongRole ? others : [];

  return (
    <div>
      <div className="mx-auto max-w-xl py-10 text-center sm:py-16">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-warn-bg text-warn-icon">
          <ShieldCheckIcon className="h-7 w-7" />
        </span>
        <h1 className="mt-6 text-2xl font-bold tracking-tight wrap-break-word text-fg">{heading}</h1>
        <p className="mt-2 text-base wrap-break-word text-fg-muted">{text}</p>
        {offers.length > 0 && <Offers others={offers} />}
        <Link
          href="/dashboard"
          className={
            offers.length > 0
              ? `mt-4 inline-flex min-h-11 items-center px-3 text-sm font-medium text-brand-fg hover:underline ${FOCUS_RING}`
              : `mt-8 ${MAIN_BUTTON}`
          }
        >
          Go to your dashboard
        </Link>
      </div>
    </div>
  );
}

/// Under "we could not find that": a record of one campus is not found at another, so somebody who works at both is offered the same page there. Shown whenever they have another place that
/// opens the page, and never as a sign that the record is there.
export function ElsewhereNote() {
  const { others } = useElsewhere();
  if (others.length === 0) return null;
  return (
    <div className="mt-6 text-center">
      <p className="text-base text-fg-muted">If it belongs to another campus where you work, open it there:</p>
      <Offers others={others} />
    </div>
  );
}
