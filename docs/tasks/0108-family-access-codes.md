# 0108: Families without an account sign in with an access code

- **Period / Focus:** 2027-01-01 (family sign-in, from the port plan)
- **Status:** Completed: built and tested, not merged
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-family-codes` / no pull request yet
- **Started:** 2027-01-02 UTC
- **Ended:** 2027-01-02
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A school can give a guardian or a pupil who has no e-mail address a code on paper that opens their portal for the term.

## 2. Context & Related Docs

- ADR 0020 (accepted 2027-01-02). AlEemaan tasks 0113 (codes and slips) and 0186 (a code lasts one term).

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Data and the door
- [x] Migration: the code records, which term, which session they opened; the marker of a code account; two school switches.
- [x] The sign-in at the school's address, its limits and its one failure answer.

### Module B: What a code session may do
- [x] Pupil and guardian only, one school, 12 hours, no account pages; ends on a new code, a new term, a revoked link, an archived or expelled record, or a real account.

### Module C: Giving codes
- [x] One code, a class of slips, who may; shown once.
- [x] Inviting a family later replaces the code account.

### Module D: Tests and docs
- [x] Each way in and each way a code ends, over HTTP; the slips and the sign-in in the browser on both screens.
- [x] Deployment note (the migration and the new secret), handover.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

---

## 5. Notes, Findings & Deviations

**Test run (2027-01-02):** the whole suite on top of task 0107, in three lanes: 5469 passed, 0 failed, 60 skipped. Type check clean, lint without errors, production build succeeds. The new tests use routes and screens that did not exist before. Not exercised: a class of 100 slips, printing on paper, and a server with the secret unset.

- **D1.** A code session reads an invoice and cannot start a card payment (ADR 0020, "Revisit if").
- **D2.** A guardian is not asked for the code's own child only: any child linked to them opens all of theirs, as the ADR says.
- **D3.** Ten wrong tries at one admission number hold it for five minutes, whoever makes them, so somebody who knows the number can delay that family.
- **D4.** A pupil who moves campus keeps the campus their code account was made with, as a pupil's real account does.

## 6. Output & Deliverables
- **Commits:** on `claude/octalve-family-codes`
- **PR:** none yet
- **Docs:** this file, ADR 0020
