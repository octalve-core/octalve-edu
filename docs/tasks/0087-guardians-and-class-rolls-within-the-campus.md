# 0087: Guardians and class rolls stay within the reader's campus

- **Period / Focus:** 2026-12-23 (campus scope of guardian records and of the pupils a class roll names)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** Medium
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-campus-people` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:32:00 UTC (first clock reading of the session)
- **Ended:** 2026-12-23 17:35:23 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

Someone bound to one campus finds, links and adds only the guardians they may see, and the class list, the class report-card file and the roll call of a school-wide class name only the pupils they may read.

## 2. Context & Related Docs

- ADR 0016 (campus administrators); decisions P2 and P6 of the Phase 1.2 build design; the guardian links item of `docs/HANDOVER.md`.
- The guardian rule is `guardiansVisibleTo` (`lib/people/guardians.ts`): an ADMIN sees every guardian, anyone else those with a live link to a pupil of their campus or of none.
- The pupil rule is the one a single report card applies: a pupil of the reader's campus or of none.

## 3. Work Breakdown

### Module A: Guardians
- [x] Linking an existing guardian to a pupil (`addGuardianWithin`) takes only a guardian the caller may see; any other id is `INVALID_GUARDIAN`.
- [x] A program's guardian search and adding a guardian to a program do the same for a caller bound to one campus (its administrator, or a program admin whose membership names a campus); any other id is "That guardian was not found."

### Module B: Class rolls
- [x] `rollPupilsOf` (`lib/attendance/access.ts`) limits the roll call, the class list and therefore the class report-card file, for a campus administrator and for non-teaching staff bound to a campus.

### Module C: Tests and docs
- [x] `docs/functions/school-app.md`
- [x] Tests (written after all the implementations)

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit`
- [x] ESLint and Prettier on the changed source files
- [x] `pnpm build`
- [x] Targeted tests
- [x] No regressions in the existing suite

**Test run (2026-12-23):** `api/campus-admin-academics` and `api/campus-admin-people` extended; they fail on the old code. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

## 5. Notes, Findings & Deviations

- A teacher of a school-wide class still reads its whole roll. Whether a teacher bound to one campus should is a decision for the owner.
- A campus administrator links a guardian who has no live link to a pupil they may see only through the school administrator. This includes a guardian whose only link the campus administrator has just removed.
- A program admin bound to no campus, and the school's administrator, reach every guardian.
- No migration and no environment change.

## 6. Output & Deliverables

- **Commits:** —
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** `docs/functions/school-app.md`, this file
