import { test } from "@playwright/test";

/// The project that runs the tests of the campus rules a second time, with every staff role that is bound to a campus held by a POST instead of by the membership (ADR 0019). The specs are the
/// same files: `addMembership` (db.ts) gives the role as a post and makes the person something else at another campus, and `api` (http.ts) sends their requests to that post's address. So a rule
/// that looked at the membership, and not at the role the request acts in, fails there.
export const BY_POST = "api-by-post";

/// The files it runs: those about what somebody bound to a campus may see and do. Not yet among them, because each names ANOTHER person who works at a campus by a post, and the lists of a
/// campus's people still choose them by their main campus: campus-admin-users, forms-results-grant and question-bank-admin. They join when those lists count posts.
export const BY_POST_SPECS = [
  "campus-admin-people.spec.ts",
  "campus-admin-finance.spec.ts",
  "campus-admin-academics.spec.ts",
  "results-campus-admin.spec.ts",
  "communication-campus.spec.ts",
  "forms-campus-scope.spec.ts",
  "forms-reach.spec.ts",
  "attendance-access.spec.ts",
  "announcements-reach.spec.ts",
  "shared-class-pupils.spec.ts",
  "lms-authority.spec.ts",
  "certificates-access.spec.ts",
  "higher-ed-access.spec.ts",
  "timetable-reading.spec.ts",
  "finance-invoice-list.spec.ts",
  "question-bank-printing.spec.ts",
  "program-people.spec.ts",
];

let asked = 0;
/// `api` (http.ts) says here that it sent a request to a post.
export const askedAtPost = () => {
  asked += 1;
};

/// A file that never asks at a post would pass in this project and prove nothing (one that signs its people in some other way, say). `removeCreatedTenants` (db.ts), with which every file of the
/// list ends, asks this last.
export function mustHaveAskedAtPost(): void {
  const count = asked;
  asked = 0;
  if (byPost() && count === 0)
    throw new Error("Nothing in this file was asked at a post, so running it in the project api-by-post proves nothing.");
}

export function byPost(): boolean {
  try {
    return test.info().project.name === BY_POST;
  } catch {
    return false; // not inside a test or a hook
  }
}
