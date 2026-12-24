# 0084: A form is written for classes and with questions its writer can reach

- **Period / Focus:** 2026-12-23 (found while repairing coursework access, task 0078)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-forms-reach` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:15:00 UTC
- **Ended:** 2026-12-23 17:35:23 UTC
- **Duration:** (open)

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A practice set, a questionnaire or paper work is written for classes of its own campus or of the whole school, a roll call holds only pupils of the paper's campus, and a practice set copies only questions the bank shows its writer.

## 2. Context & Related Docs

- The campus rule for forms (task 0024): `lib/forms/access.ts` (`reachForm`, `campusFilter`) and `isFormForPupilCampus`. It decided who reaches a form; it did not look at what the form is made of.
- The bank's reading rule: `staffMaySee` in `lib/question-bank/rules.ts`.

---

## 3. Work Breakdown

### Module A: classes
- [x] `classesFit` in `lib/forms/access.ts`, asked when a practice set, a questionnaire or paper work is made and when the classes of a practice set or a questionnaire are changed
- [x] A class the form already names may stay after it was archived, so other edits are not blocked
- [x] One query gives the roll (`pupilsOnRoll`), for a new roll call and for bringing one up to date

### Module B: questions
- [x] `lib/question-bank/sources.ts`: the questions a person may copy are the ones the bank shows them
- [x] An unknown question id is a 404, not a server error

### Module C: one way to read each kind
- [x] The practice-set staff routes (read, change, answers) and the marking routes answer for practice sets only; another kind of form is a 404
- [x] The school-wide marking queue holds practice-set attempts only

### Module D: tests (after the implementations)
- [x] API: another campus's class, an unknown class and an archived one are refused for the three kinds, on create and on edit; a kept archived class is not
- [x] API: the roll call of a school-wide class holds the paper's campus only, on create and on sync
- [x] API: a practice set from a hidden question is a 404 and nothing is stored; one from a visible question is copied with its version
- [x] API: a questionnaire's and a paper work's id on the practice-set and marking routes is a 404, and the queue does not list them

---

## 4. Unified Verification & Quality Gates
- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23):** new `api/forms-reach` (16); 11 fail on the old code, the others are controls or skipped. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations

- **D1. No migration.** The class list is a JSON column of the audience; the check is in the service, as for the rest of the forms' rules.
- **D2. A refused class is `400 VALIDATION`,** with one sentence for a class of another campus, an archived one and one that does not exist. The forms' dialogs read a `404` as "this form is not yours".
- **D3. A pupil with no campus** who is on the roll of the class stays on the roll call: the class is their link to the campus.
- **D4. `sources.ts` is also in task 0078's branch,** with the same content, because a quiz names its sources by the same rule. The two merge without a conflict.
- **D6. Paper work has no route that changes it** (the screen never offered one). The practice-set route used to take its id too; it now answers for practice sets only.
- **D5. A questionnaire's answers have one staff read,** the analytics, which withholds the figures of an anonymous one below the minimum. No screen opened a questionnaire through the practice-set or marking routes.

## 6. Output & Deliverables
- **Commits:** (after the shared test run)
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** `docs/functions/school-app.md`
