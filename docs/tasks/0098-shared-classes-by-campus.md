# 0098: A teacher sees the pupils of their campus in a class of the whole school

- **Period / Focus:** 2026-12-24 (ISS-0053)
- **Status:** Built and tested; not merged
- **Priority:** Medium
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-setup-notices-classes` (with tasks 0096 and 0097) / no pull request yet
- **Started:** 2026-12-24 20:31:03 UTC
- **Ended:** 2026-12-25 00:19:15 UTC
- **Duration:** 3 h 48 min, with the other two tasks of the batch

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

In a class that the whole school shares, a teacher bound to a campus is given the pupils of that campus and of none: on the roll, the mark sheet, the class list and the class report file.

## 2. Context & Related Docs

- The maintainer, 2026-12-24: a teacher sees only the pupils of the campuses they belong to.
- `docs/issues/README.md`: ISS-0053. Task 0087 made the same rule for campus administrators and non-teaching staff.
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Rule
- [x] `rollPupilsOf` (`src/lib/attendance/access.ts`) applies to teachers as to everyone else bound to a campus.
- [x] The mark sheet and its CSV file use it; the class list and the class report file already did.
- [x] Saving a roll takes only the pupils the same member's roll names; one other refuses the whole request.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-24):** New: 10 API tests. On the build without the change 5 of them fail (the roll, the mark sheet and the class files of both teachers, and saving a roll); the other 5 hold what does not change. The whole suite on the branch in three lanes: 4928 passed, 7 failed, 57 skipped. Five of the seven ran out of time while the machine was overloaded (the development inbox, the quick tools, two of the sign-in screen, the hand-over after a set-up); each passes when its file is run on its own. The other two were faults of the tests, now corrected: one expected no platform administrator in a database that earlier files had used, and one, older than this work, used a module that only another file's run had loaded. Type check clean; lint without errors.

---

## 5. Notes, Findings & Deviations

- **D1. Behaviour that changes.** A teacher bound to one campus no longer sees, marks or grades the pupils other campuses have in a shared class. Those pupils need a teacher of their own campus, or one bound to no campus.
- **D2.** A pupil who belongs to no campus is named to every teacher of the class. An administrator and a teacher bound to no campus see the whole class, as before.
- **D3.** Saving marks was already limited this way (`recordStudentResults`); the sheet now shows the same pupils it can save.

## 6. Output & Deliverables

- **Commits:** one commit on `claude/octalve-setup-notices-classes`
- **PR:** none yet
- **Docs:** this file, the catalogs, `docs/issues/README.md`, `docs/HANDOVER.md`, `docs/tasks/current-tasks.md`, the progress tracker
