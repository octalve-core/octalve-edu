import type { Role } from "@prisma/client";
import { isAuthorized, type Holder, type RouteRequirement } from "@/lib/auth/authorize";

// Who may open each page of a school. The pages themselves ask here, and so does the view a person gets when a page does not open: it offers the same page at another of their places only where
// their role there opens it, so the offer and the page cannot disagree. Pure (types only from Prisma): the browser may import it. What somebody may DO on a page is decided by the page and its API.

const STAFF: readonly Role[] = ["ADMIN", "CAMPUS_ADMIN", "TEACHING_STAFF", "NON_TEACHING_STAFF"];
const ADMINISTRATORS: readonly Role[] = ["ADMIN", "CAMPUS_ADMIN"];

const PAGES = {
  overview: {}, // any member
  lms: {},
  academics: { roles: STAFF },
  /// The Promotion section of Academics (`?section=promotion`).
  promotion: { roles: ADMINISTRATORS },
  people: { roles: STAFF },
  results: { roles: STAFF },
  "question-bank": { roles: STAFF },
  programs: { roles: STAFF },
  forms: { roles: STAFF },
  /// One form's own page: the people who write and mark forms.
  form: { roles: ["ADMIN", "CAMPUS_ADMIN", "TEACHING_STAFF"] },
  communication: { roles: ADMINISTRATORS },
  users: { roles: ADMINISTRATORS },
  finance: { roles: ADMINISTRATORS, permissions: ["CAN_MANAGE_FINANCE"] },
  settings: { roles: ["ADMIN"] },
  activity: { roles: ["ADMIN"] },
  support: { roles: ["ADMIN"] },
  children: { roles: ["PARENT"] },
  learn: { roles: ["STUDENT"] },
} satisfies Record<string, RouteRequirement>;

export type SchoolPage = keyof typeof PAGES;

export const mayOpenPage = (holder: Holder, page: SchoolPage): boolean => isAuthorized(holder, PAGES[page]);

/// The pages by the path below a school's address, as `readSchoolPath` gives it.
const PATHS: readonly (readonly [RegExp, SchoolPage])[] = [
  [/^$/, "overview"],
  [/^\/lms$/, "lms"],
  [/^\/academics$/, "academics"],
  [/^\/people(?:\/(?:students|staff)\/[^/]+)?$/, "people"],
  [/^\/results$/, "results"],
  [/^\/question-bank$/, "question-bank"],
  [/^\/programs(?:\/[^/]+(?:\/certificates\/[^/]+)?)?$/, "programs"],
  [/^\/forms$/, "forms"],
  [/^\/forms\/[^/]+$/, "form"],
  [/^\/communication$/, "communication"],
  [/^\/users$/, "users"],
  [/^\/finance(?:\/invoices\/[^/]+)?$/, "finance"],
  [/^\/settings$/, "settings"],
  [/^\/activity$/, "activity"],
  [/^\/support$/, "support"],
  [/^\/children$/, "children"],
  [/^\/learn$/, "learn"],
];

/// Which page a path below a school's address is, or null when there is none. `section` is the query's, for the one section that opens to fewer people than the page it is on.
export function schoolPageAt(rest: string, section: string | null): SchoolPage | null {
  const page = PATHS.find(([path]) => path.test(rest))?.[1] ?? null;
  return page === "academics" && section === "promotion" ? "promotion" : page;
}
