# 0094: Invitations, form answers, error answers and accessibility

- **Period / Focus:** 2026-12-23 (four faults confirmed from the review's remaining findings, and the two accessibility rows of the register)
- **Status:** Built and tested; PR #166 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-faults-third` (on top of `claude/octalve-faults-more`) / [PR #166](https://github.com/octalve-core/octalve-edu/pull/166)
- **Started:** 2026-12-23 18:28:00 UTC
- **Ended:** 2026-12-24 06:47:54 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

Each rule below holds wherever it is asked, and the screens named by ISS-0079 and ISS-0080 can be read and used by keyboard and screen reader.

## 2. Context & Related Docs

- `docs/issues/README.md`: ISS-0079, 0080, and ISS-0083 to 0086 (added with this task).
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Access and answers
- [x] ISS-0083: a new invitation replaces a live one only where the sender could revoke that one; a lapsed one is replaced as before.
- [x] ISS-0084: whether a questionnaire is anonymous can be changed only while it is a draft that nobody has answered.
- [x] ISS-0085: a practice history sends no answer key for an unfinished session that shows its answers at the end.
- [x] ISS-0086: an unexpected error answers in general words and is written to the log; known refusals keep their own words.
- [x] ISS-0088: a guardian with the full practice view is not told to finish an open session; only the pupil can.

### Module B: Accessibility
- [x] ISS-0080: the roll's chosen status, the offline pill and the brand colour used as text meet the contrast ratio; colour classes that do not exist are replaced.
- [x] ISS-0079: chosen state is said and not only coloured; the Quick Tools drawer and the lesson and notice forms hold focus and give it back.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23 and 24):** the new tests fail on the build without their fixes. Type check clean; lint without errors; `format:check` lists two files this task did not change; production build. The whole suite in three lanes: 4821 passed, 1 failed, 57 skipped; the failure is a timing test of the sign-in code, which passed when its file was run again. ISS-0088 was fixed after that run: its test failed without the fix and passes with it, with the rest of the learn screens.

---

## 5. Notes, Findings & Deviations

- **D1. Behaviour that changes.** A campus administrator who invites an address that holds a live invitation from the school or another campus is refused (409) instead of replacing it. Changing anonymity after publication is refused (409). The lesson and notice forms close on Escape.
- **D2.** `ISS-0079` covers the controls and boxes the row names. The development-only e-mail inbox still draws its own overlay.
- **D3.** The answers for an unexpected error were chosen on the routes that passed the error's own text on; no other route was changed.

## 6. Output & Deliverables

- **Commits:** two commits on the branch
- **PR:** [PR #166](https://github.com/octalve-core/octalve-edu/pull/166)
- **Docs:** this file, the catalogs; `docs/issues/README.md`, `docs/HANDOVER.md`, `docs/tasks/current-tasks.md` and the progress tracker on a docs branch
