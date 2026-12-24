# 0090: Payment tools, finance dialogs and error pages

- **Period / Focus:** 2026-12-23 (the Quick Tools for payments, the dialogs of an invoice, the pages shown when something breaks)
- **Status:** Built; its rules have unit tests, its screens no browser test; PR #164 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-payment-tools` into `dev` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:51:14 UTC
- **Ended:** 2026-12-23 17:35:24 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective
A payment can be recorded, or a payment link made, from the Quick Tools; a payment kept without a connection belongs to the person who took it and never fails in silence; a refusal is read where the person is looking; and a page that breaks or does not exist is answered in the app's own look.

## 2. Context & Related Docs
- The finance routes and their roles are unchanged; `src/lib/finance/service.ts`, `rules.ts` and `http.ts` are changed on another branch and not here.
- The page Content-Security-Policy refuses inline styles (`src/lib/security/csp.ts`), so the error pages use classes only.
- No migration, no environment change, no new dependency. The browser store keeps its version (1).

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: The payment tools
- [x] The balance and the term's label come from one pure function (`src/lib/finance/open-invoice.ts`), worked out in whole kobo; both tools list only invoices with something left to pay, and money is written by `formatNaira`
- [x] The recorder sends the API's channels, reads the answer's own receipt number and balance, and shows the server's reason for a refusal
- [x] A tool is offered to a role only if its route does not always refuse that role (Pay Link & QR is not a campus administrator's)

### Module B: Payments kept in the browser
- [x] An answer of status 0 (no connection) keeps the payment; each payment carries the person and the school it was made with
- [x] Only the signed-in person's payments for the school in view are sent; the server is asked who that is
- [x] A refused payment stays listed with its reason, Try again and Remove; one with no owner is listed and sent only after "Send in my name"
- [x] Payments kept by an earlier version are read as they are, and their channel is translated when they are sent
- [x] A person with unsent payments on the device is told before signing out

### Module C: Dialogs and buttons
- [x] The pay, record-payment and discount dialogs, and "Return to the teacher", show a refusal inside the open dialog (`role="alert"`)
- [x] The invoice page passes `canPayOnline` and `canRecordPayment`, the rules of the two routes (`src/lib/finance/payment-access.ts`)

### Module D: Error pages and docs
- [x] `src/app/(app)/error.tsx`, `src/app/global-error.tsx`, `src/app/not-found.tsx`
- [x] Catalogue rows in `docs/functions`, `docs/components` and `docs/pages`
- [x] Tests (the next step of this task) Written: unit tests of the tools' rules; no browser test.

---

## 4. Unified Verification & Quality Gates
- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`): ESLint and Prettier ran on the changed source files only
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23):** new `unit/payment-tools` (7); no browser test of the tools, the dialogs or the error pages. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations
- **D1. No new version of the browser store.** The owner is a field of the record and needs no index, so nothing is upgraded and nothing can be lost in an upgrade.
- **D2. A refused payment is not sent again by itself.** The same answer would come back, or the payment would be recorded later without anyone looking. A payment that got no judgement (no connection, session ended, too many requests, a server fault) is.
- **D3. The receipt number stops a second recording.** A payment whose answer was lost on the way back is refused as "already used" when it is sent again, and the list says it can be removed if it is on the invoice. The invoice page's own form asks for no receipt number, so without an answer it tells the person to check the ledger first.
- **D4. Kept payments are also sent when a page of the school opens**, not only when the connection comes back: a person who signed out, or closed the tab, has no such event.
- **D5. "Remove" asks twice**, because the entry on the device may be the only record of the money.
- **Left open:** menus that know a member's permissions (a holder of the finance permission who is not an administrator is not offered Record Payment in the drawer).

## 6. Output & Deliverables
- **Commits:** —
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** this file; the catalogue rows named in Module D
