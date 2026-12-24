# 0095: Finance totals, search and filters over every invoice

- **Period / Focus:** 2026-12-24 (ISS-0064, entry 26 of the port list)
- **Status:** Built and tested; PR #167 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-finance-totals` (on top of `claude/octalve-faults-third`) / [PR #167](https://github.com/octalve-core/octalve-edu/pull/167)
- **Started:** 2026-12-23 23:43:18 UTC
- **Ended:** 2026-12-24 20:00:26 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

The Finance page's four totals, its search and its filters are over every invoice the viewer may see, however many there are.

## 2. Context & Related Docs

- `docs/issues/README.md`: ISS-0064.
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Server
- [x] `summariseInvoices`: invoiced, collected and outstanding added up by the database, inside `invoiceVisibility`.
- [x] `GET .../finance/invoices` takes `q`: each word in the invoice number or the pupil's names or admission number; `%` and `_` mean themselves.
- [x] The list is ordered by creation time, then invoice number, so each invoice is on one page only.

### Module B: Screen
- [x] The totals come from the server; the list is read 25 at a time with Previous and Next.
- [x] Search, status and term are asked of the API; the search waits for the typing to pause.
- [x] The status buttons say which one is chosen.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-24):** new `api/finance-invoice-list` (4) and `e2e/finance-invoice-list` (1, desktop and phone); all fail on the build without the change. Type check clean; lint without errors, and no warning in a file this task changes; `format:check` lists two files this task did not change; production build. The finance, campus-administrator, shell and guard tests: 323 passed, 46 skipped, 1 failed. The failure was a test of twenty payments at once that was refused a database connection while a second run was going; its file passes when run alone (10 of 10). Whole suite (four lanes): 4829 passed, 3 failed, 57 skipped. The three are tests of twenty requests at once, outside finance, that were refused a database connection; their files pass when run alone (55 of 55).

---

## 5. Notes, Findings & Deviations

- **D1. Behaviour that changes.** The page lists 25 invoices at a time instead of the newest 100.
- **D2.** The four totals are over all terms, as before; the term filter narrows the list only.
- **D3.** A waived invoice counts in none of the totals, as before. What is outstanding is now added up over unpaid and part-paid invoices only, so money paid above one invoice's total is no longer set against what others owe.
- **D4. Found on the way (ISS-0089).** The list was ordered by creation time only, and invoices generated together share one, so its pages could repeat some and skip others. The new paging test showed it on the build without the fix.
- **D5. Noted, not changed.** The message log is ordered by creation time only. Its rows are written one at a time, so a tie there needs two in the same millisecond.

## 6. Output & Deliverables

- **Commits:** one commit on `claude/octalve-finance-totals`
- **PR:** [PR #167](https://github.com/octalve-core/octalve-edu/pull/167)
- **Docs:** this file, the catalogs; `docs/issues/README.md`, `docs/HANDOVER.md`, `docs/tasks/current-tasks.md` and the progress tracker on a docs branch
