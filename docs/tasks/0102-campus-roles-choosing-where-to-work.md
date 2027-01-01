# 0102: Choosing where to work: the list of places, the front door and a page that does not open

- **Period / Focus:** 2026-12-24 to 2026-12-31 (ADR 0019, step 2 of 4)
- **Status:** Completed: built and tested, not merged
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-campus-switcher` (on top of task 0101) / no pull request yet
- **Started:** 2026-12-24
- **Ended:** 2026-12-31
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

Somebody with a role at each of several campuses chooses where to work, sees where they are everywhere around a page, and is offered the other place when a page does not open where they are.

## 2. Context & Related Docs

- `docs/adr/0019-*.md`. On top of task 0101 (the table and the resolver).
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Where a person is
- [x] The front door and the list of places offer each campus with the role held there; the sidebar, the phone's top bar, the breadcrumb, the profile menu and the browser's tab say which.
- [x] A screen reader is told after a switch.

### Module B: A page that does not open
- [x] A closed page offers the same page at another of the person's places whose role opens it. The same function decides what a page opens to and what is offered, so they cannot disagree.
- [x] A refused address carries the site's title and no page's, and nothing of the school or campus.

### Module C: Work kept in the browser
- [x] A payment kept offline is sent to the address it was taken at, so the role that took it records it; an alert being sent goes on after a switch of campus.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [ ] Zero regressions on existing test suite

**Test run:** The screens on a desktop and a phone, on the branches up to step 3: 234 passed, 2 failed and fixed, 52 skipped. The request tests of this step import a module that step 1 does not have, so they were not shown to fail on step 1. The whole suite was run on top of all four steps (task 0104), not on this branch alone.

---

## 5. Notes, Findings & Deviations

- **D1.** Found by the browser tests on their first run: the words that ask where to work were cut off in the sidebar; fixed. Two expectations of the tests themselves were wrong and are corrected: the title of a refused address, and a locator that also matched the hidden breadcrumb on a phone.

## 6. Output & Deliverables

- **Commits:** on `claude/octalve-campus-switcher`
- **PR:** none yet
- **Docs:** this file
