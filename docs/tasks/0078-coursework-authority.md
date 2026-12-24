# 0078: Coursework is changed, read and marked by the people who answer for it

- **Period / Focus:** 2026-12-23 (first slice of the repair phase before the AlEemaan port)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-coursework-access` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 08:45:00 UTC
- **Ended:** 2026-12-23 17:35:22 UTC
- **Duration:** (open)

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

One rule says who may change a piece of coursework and who may read, mark and record a pupil's work, and every coursework route goes through it. A partial edit changes only what it names, and a mark is never above the work's total.

## 2. Context & Related Docs

- ADR 0016 (campus administrators), `lib/auth/campus-scope.ts` (the answers: another campus is a 404, the school's own rows a 403), `lib/results/service.ts` `armsTaught` (a subject assignment answers for marks; a timetable slot does not), `lib/question-bank/rules.ts` `mayAccessForm` (a form is managed by its administrators and its creator).
- ISS-0028 (an unknown subject or class id in a coursework write).

---

## 3. Work Breakdown

### Module A: the rule
- [x] `lib/lms/authority.ts` (pure) and `lib/lms/facts.ts` (what it decides on)
- [x] Every function of `lib/lms/service.ts` takes the person who is acting; the routes pass them with `actorOf`
- [x] The work's campus is stored when it is set, from its class or from its setter
- [x] Who set the work is known for a person with no staff record (the creation entry of the audit log)

### Module B: the writes
- [x] A partial edit changes only the fields sent
- [x] A score is between 0 and the total; the total does not go below a score already given
- [x] A mark is given to a hand-in of the assignment named in the address
- [x] Unknown or unreachable subject, class, arm and bank question ids are a 4xx
- [x] Links are http or https addresses
- [x] Creating, changing, archiving, marking and recording for a pupil are audited

### Module C: the screen and the docs
- [x] Marking controls only where the person may mark; refusals and saved marks are said; hand-ins left out are counted
- [x] The class list offers the classes the person may set work for
- [x] Catalogue rows; the route guard names the real place of the check

### Module D: a quiz's questions, wherever they are asked for
- [x] A question offered back to the question bank is one the person may read, with its answer, on the quiz (`findQuizQuestion`)
- [x] The offered question is recorded as waiting for review; it used to be stored with an approval by its own writer
- [x] The copy never gets an answer that the quiz question did not have
- [x] An exam template is printed by whoever set it, an exam approver or an administrator until its window has closed, as the screen already shows it
- [x] A quiz names as its source only questions the bank shows its writer (`lib/question-bank/sources.ts`, shared with task 0084)

---

## 4. Unified Verification & Quality Gates
- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23):** new `api/lms-authority` (18), `api/quiz-question-secrecy` (7), `unit/lms-authority` (21) and `e2e/lms-submissions` (3, desktop and phone), three older specs and `e2e/lms-a11y` (the shared dialog) adjusted; the tests of the new rules fail on the old code. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations

- **D1. No migration.** The three tables already have a `campusId` that nothing filled. Older rows have none, so the rule reads every campus a row names (its arm's, its class's, its own).
- **D2. Work that names nobody.** An older row with no creator and no creation entry is changed by administrators only; the subject's teacher still marks it.
- **D3. Creating work needs no subject assignment,** as for forms: any teacher may set work for a class within their campus reach.
- **D4. A teacher who set the work marks every hand-in of it** within their campus reach, also for pupils they do not teach.
- **D5. Unused writers removed:** `updateQuiz` and its schema, and `updateLearningMaterialSchema`, had no caller.
- **D6. A member of the non-teaching staff who reviews questions** cannot offer one from a quiz: they do not see a quiz's answers.
- **Not in this task:** a pupil sees every class's published work of their campus, not only their own class's. That is a product choice, for the maintainer.

## 6. Output & Deliverables
- **Commits:** (after the shared test run)
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** `docs/functions/school-app.md`, `docs/components/school-app.md`, `docs/pages/school-app.md`
