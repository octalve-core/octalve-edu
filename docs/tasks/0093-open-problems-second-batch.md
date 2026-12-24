# 0093: Nineteen open problems from the register, fixed together

- **Period / Focus:** 2026-12-23 (the open rows that needed no decision: sign-in, results, timetable, student list, payments, messages, small screen faults)
- **Status:** Built and tested; PR #165 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-faults-more` (on top of `claude/octalve-faults-integration`) / [PR #165](https://github.com/octalve-core/octalve-edu/pull/165)
- **Started:** 2026-12-23 17:06:00 UTC
- **Ended:** 2026-12-23 20:24:25 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

The rows of `docs/issues/README.md` that describe a fault with one reasonable answer are fixed, each with a test where the behaviour can be tested.

## 2. Context & Related Docs

- `docs/issues/README.md` (ISS-0050 to ISS-0082, found while tasks 0078 to 0092 were built).
- Rows that need the maintainer's choice (ISS-0053, 0063, 0067, 0077), and product gaps and larger changes (ISS-0055, 0064, 0065, 0069, 0070, 0074, 0076, 0079, 0080), are not part of this task.
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: People and sign-in

- [x] ISS-0051: a sign-in is not linked to, invited for or accepted for a staff record that is suspended or terminated.
- [x] ISS-0066: an expelled pupil is not enrolled by the ordinary button; Reinstate is the way back.
- [x] ISS-0061: the student list shows each pupil's class now, every campus on its own calendar (`?current=true`), and its export follows.

### Module B: Results

- [x] ISS-0056: marks are not saved for a session that is closed or archived.
- [x] ISS-0057: a change of status locks the marks it changes, so two at once cannot both apply.
- [x] ISS-0058: a draft saved under other parts says what it holds and can be entered again.
- [x] ISS-0059: while the review list of a new filter is loading, the old marks cannot be ticked.
- [x] ISS-0073: the reason given when marks are returned is shown on the marks sheet.

### Module C: Timetable

- [x] ISS-0052: one write of a school's timetable at a time, so the clash check sees what was saved.
- [x] ISS-0068: a reader sees the lessons of their own campus, classes or children.
- [x] ISS-0071: Saturday and Sunday lessons are drawn when there are any.

### Module D: Money and messages

- [x] ISS-0054: the payment gateway is asked with no invoice locked and is given 15 seconds; a failed start leaves no pending row.
- [x] ISS-0050: retrying a failed message changes its row only, so no Redis is needed; the Communication screen then sends what is due.
- [x] ISS-0060: a broadcast to a class arm reaches the pupils in it now.
- [x] ISS-0072: a campus administrator is shown templates to read, not to change.

### Module E: Small screen faults and logging

- [x] ISS-0062: quick notes belong to the person who wrote them.
- [x] ISS-0075: a picture the store refuses, or a store that is not configured, is logged.
- [x] ISS-0082: with no subjects, the new assignment box says why nothing can be published.
- [x] ISS-0078 (first part): a notice cannot name a campus and a class of another campus.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`): see D6
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite: see D7

---

## 5. Notes, Findings & Deviations

- **D1. Behaviour that changes.** Marks of a closed or archived session can no longer be saved. A pupil or guardian reads only their own classes' lessons through the timetable API (no screen of theirs shows it). A class broadcast reaches nobody while no session is running. Quick notes kept before this change are removed, not moved, since nothing says whose they were; notes are not cleared at sign-out.
- **D2. The student list** asks by session only while no session is running, as before.
- **D3. A retried message** keeps its count of attempts, so it is tried once more.
- **D4. A failed payment start** deletes the pending row it had written. If the server stops between the two steps the row stays `PENDING`, as an abandoned checkout does.
- **D5. Left of ISS-0078:** a member whose campus is only on the staff record, and the feed's limit of 20.
- **D6. Lint and format.** `pnpm lint` has no errors; its warnings are on lines these branches did not write. `pnpm format:check` reports `tsconfig.json` and `src/app/api/v1/schools/[code]/academics/promotion/execute/route.ts`, which these branches do not touch and which already fail on `dev`.
- **D7. Test results.** The whole suite in four lanes: 4800 passed, 3 failed, 57 skipped. The three failures were faults in the set-up of two test files: a new test removed a guardian record through the application's database role, which has no delete policy on that table, and `timetable.spec.ts` read a class as a pupil who was not placed in it. Both files were corrected and pass on the same build (13 tests; 17 tests with `timetable-reading.spec.ts`). The whole suite was not run a second time after these two test-only changes. The new tests were run against the build without these fixes and failed there for the reason each was written for. ISS-0075 (a refused picture is logged) has no test.

## 6. Output & Deliverables

- **Commits:** one commit on the branch
- **PR:** [PR #165](https://github.com/octalve-core/octalve-edu/pull/165)
- **Docs:** this file; `docs/issues/README.md`, `docs/HANDOVER.md`, `docs/tasks/current-tasks.md` and the progress tracker on the docs branch
