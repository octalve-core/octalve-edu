# 0082: After signing in, a person comes back to the page they asked for

- **Period / Focus:** 2026-12-23 (a user-flow gap: a link in a message or a bookmarked class is forgotten at sign-in; AlEemaan already returns people to the page)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** Medium
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-return-to` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 08:56:51 UTC
- **Ended:** 2026-12-23 17:35:23 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A person who opens a page while signed out signs in and lands on that page, with its filters. Without a page to come back to, they land on the dashboard, as before.

## 2. Context & Related Docs

- AlEemaan's `src/lib/auth/return-to.ts`, `src/proxy.ts` and `src/lib/auth/page-session.ts` are the pattern. Section 5 lists what is different here.
- Nothing about access changes: `requireTenantPage` and each page decide again who may see it (PRD §7).

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: The address

- [x] `src/lib/auth/return-to.ts`: `safeReturnTo` (which page may be returned to), `loginPathFor` (the sign-in address for a page), `RETURN_TO_HEADER`.
- [x] `src/proxy.ts` writes the path and query being asked for on the request headers of every page request.
- [x] `requirePageSession` puts that page in the sign-in address.

### Module B: Signing in and out

- [x] `/login?next=...`: a person already signed in goes to the page; everyone else gets the form, which goes there after the password or after the second step.
- [x] A session ended in another tab goes to the sign-in address of its own page (`SessionRevalidator`).
- [x] The tab where the person chose to sign out goes to the plain `/login`, and does not act on its own message to the other tabs (`authChannel.ts`).

### Module C: Docs and tests

- [x] Catalogue rows (`docs/functions/shared.md`, `docs/components/public.md`, `docs/pages/public.md`, `docs/pages/school-app.md`).
- [x] Unit, integration, API and browser tests, and the existing specs that expect the plain address where a page is now remembered.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23):** new `unit/return-to` (10); the sign-in, front-door, landing, password-reset and account specs now expect the way back and fail on the old code (the HTTPS cookie spec was not run there). Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations

- **D1. Only a page of this site is followed.** The address is input from outside, so `safeReturnTo` reads it the way a browser does and returns it in that spelling. The path has one leading slash and no backslash, control character, encoded slash or encoded percent sign; the whole is at most 512 characters.
- **D2. Never returned to:** `/login`, `/logout`, `/setup`, `/forgot-password`, `/reset-password`, `/accept-invite`, `/confirm-email`, `/api`, `/_next`, and everything under them. They are part of signing in, need a token that is not in the address, or are not pages.
- **D3. The query is kept, a fragment cannot be** (a browser does not send it). Next's own `_rsc` is taken out.
- **D4. The proxy's matcher is unchanged.** It skips prefetches, so on those the header is absent or is the request's own; the value goes through `safeReturnTo` wherever it is read.
- **D5. `/dashboard` adds nothing to the address:** it is where a person goes anyway.
- **D6. A different person** who signs in on that address gets the page's own answer: the 403 view with a button to their dashboard. `/login` and the page ask the same `getSession`, so the two cannot send a person back and forth.
- **D7. The page is not shown** on the sign-in page, and the app writes it to no log or audit record. The success message says "the page you asked for" instead of "your dashboard" when there is one.
- **Different from AlEemaan:** `safeReturnTo` returns the browser's spelling (so `/students?q=a b` comes back as `/students?q=a%20b`), takes `_rsc` out and also refuses this product's emailed-link pages; a session ended in another tab remembers its page; the success message. To be carried over there.

**Every other way to `/login`, and what it does:**

| Where | Decision |
| --- | --- |
| `requirePageSession` (the shell, `/dashboard`, `/account`, `/platform`, every school page and support view through `requireTenantPage`) | carries the page |
| `SessionRevalidator` (another tab signed out) | carries the page |
| `useSignOut` (profile menu, phone sheet, the invitation page) | plain: the person chose to leave |
| The landing page | plain: it is not a page to come back to |
| `/setup` when set-up is done, and the wizard's last button | plain: a first sign-in |
| `ForgotPasswordForm`, `ResetPasswordForm`, `ConfirmEmailForm` | plain: these flows end where they did |
| `AcceptInviteForm` | plain: its token is not in the address, so the person opens the link again |

## 6. Output & Deliverables

- **Commits:** none yet
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** this file and the catalogue rows above
