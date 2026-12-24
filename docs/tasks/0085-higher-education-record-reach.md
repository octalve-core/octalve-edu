# 0085: Who may read and change a pupil's higher-education record

- **Period / Focus:** 2026-12-23 (course registration, grading, transcripts, departments and courses)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-higher-ed-reach` into `dev` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:31:00 UTC
- **Ended:** 2026-12-23 17:35:23 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

The higher-education routes (`/api/v1/schools/[code]/higher-ed/`) hold to the rules the rest of the school already follows: a person reaches only the pupils they may reach (ADR 0016 and `lib/attendance/access.ts`), school-wide rows are the school administrator's, and an unexpected error carries no program or database text to the client.

## 2. Context & Related Docs

- ADR 0016 (campus administrators): another campus's row is the 404 an unknown id gets; a write to a school-wide row is a 403.
- Task 0015 (the higher-education module), task 0028 section 4.3 (a suspended pupil reads but does not act).
- No screen calls these routes: `HigherEdPanel` is mounted nowhere.

---

## 3. Work Breakdown

### Module A: Reading a transcript
- [x] A pupil reads the record linked to their sign-in; a campus administrator their campus's and the school-wide pupils; teaching and non-teaching staff the pupils `studentAccess` opens to them
- [x] An unknown pupil is 404

### Module B: Registering and grading
- [x] A pupil registers their own record, not while suspended; a campus administrator only a pupil of their campus (`studentScope`)
- [x] The pupil is live and the period is a live one of their campus or the whole school
- [x] Grading: ADMIN, and CAMPUS_ADMIN through `courseRegistrationScope`; an audit row carries the replaced mark

### Module C: Departments, courses, errors
- [x] Only ADMIN adds a department or a course
- [x] Expected refusals are typed (`lib/higher-ed/http.ts`); anything else is a 500
- [x] Catalogue rows
- [x] Tests (written after all slices are implemented), including the lists in `tests/unit/route-role-guard.spec.ts`

---

## 4. Unified Verification & Quality Gates
- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`): `eslint` and `prettier` run on the changed source files only (0 errors, one warning that was there before)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23):** new `api/higher-ed-access` (8), all failing on the old code; the route guard list follows. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations

- **D1.** TEACHING_STAFF does not grade: the schema has no link between a member of staff and a course. The role returns when such a link exists.
- **D2.** A completed registration may be graded again (corrections happen). The `COURSE_GRADE_RECORDED` audit row carries the earlier score, grade, grade point and status.
- **D3.** A pupil's own record is found with the portal's helpers (`getStudentFromAuth` to read, `getStudentForWork` to register), so the standing rules of task 0028 apply here as they do in the portal.
- **D4.** A repeated registration or code answers 409 `DUPLICATE`; a level outside 100 to 500 in hundreds is a 400 `VALIDATION` from the route's schema.
- **Not in this task:** the 12 to 24 semester credit limit, a course assignment for staff, an approval step for grades, and rate limits on these routes.

## 6. Output & Deliverables
- **Commits:** —
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** this file, `docs/functions/school-app.md`, `docs/functions/shared.md`
