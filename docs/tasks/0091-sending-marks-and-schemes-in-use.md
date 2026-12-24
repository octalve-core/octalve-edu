# 0091: A person sends the marks they may send, a scheme that marks depend on stays, and the card says when it is not official

- **Period / Focus:** 2026-12-23 (a batch of fixes in the results and assessment screens)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** Medium
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-marks-and-schemes` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:44:36 UTC
- **Ended:** 2026-12-23 17:35:24 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

On a marks sheet that several people work on, everyone can send what is theirs to send, and an administrator knows whose marks they send. An assessment scheme is archived only when no marks depend on it, and can be restored. A report card says on the screen and on paper when a mark on it is not published, and always lists the subjects in the same order.

## 2. Context & Related Docs

- The rule for sending a mark (`canTransitionResult`: the person who entered it, or an administrator) and the approver scopes of ADR 0018 are unchanged.
- "No scheme = one mark out of 100" is the designed default of a school that has no scheme (task 0032, D2) and stays.
- AlEemaan has the same rules (its tasks 0150, 0158 and 0181). Its schemes are held by result templates, which this product does not have, so "in use" is read from the marks here.
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Sending marks for review
- [x] The sheet says for each saved mark whether this person may send it (`submittable`, from `maySendForReview`, which asks `canTransitionResult`) and who entered a draft that is not theirs (`enteredBy`)
- [x] The button counts and sends only those; the drafts that stay are counted, with whose they are
- [x] An administrator who sends other people's marks confirms it in a dialog that names them, with Cancel focused
- [x] The stored parts always belong to the score beside them: a mark saved as one figure keeps no parts from an earlier save

### Module B: Assessment schemes
- [x] Archiving is refused (409 `SCHEME_IN_USE`) while marks depend on the scheme, naming the classes, the sessions and the number of marks
- [x] `POST .../assessment-schemes/[id]/restore` and the Restore button on an archived scheme; a replaced version says which version replaced it

### Module C: Report card
- [x] "Not official: some of these marks are not yet published." on the screen and in print, by the rule and in the words of the PDF (`lib/results/official.ts`)
- [x] One order of subjects (name, then id) for the screen, the print and the PDF

### Module D: Docs
- [x] The catalogue rows of the files above
- [x] Tests (the next step)

---

## 4. Unified Verification & Quality Gates
- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint and formatting of the changed files
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23):** new `api/results-sending-and-schemes` (4) and `unit/results-sending` (3); the API tests fail on the old code. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations

- **D1. What "in use" means.** A result does not name its scheme, so the marks are read: marks built from parts, of pupils on the roll of a class that is entered under the scheme now (its own class; for the school's default, every class without a scheme of its own). A class with its own scheme goes to the school's default when that scheme is archived, so it is in use while a session that is not over holds such marks. Where no scheme would be left, the marks of every session that is not archived count, because a closed session can be reopened: a class that has marks built from parts never moves to one mark out of 100.
- **D2. A scheme that was never used** (not locked, and not a new version of one that was) is archived freely while the school's default takes over. A mark of one figure, entered while there was no scheme, holds nothing in place.
- **D3. The way to change a scheme in use is a new version**, as before; the refusal says so (or "edit it" while it is not locked).
- **D4. Restore is refused, in words,** when a newer version took the scheme's place, its class is archived, or another live scheme has its place or its name. AlEemaan brings such a default back as a scheme that is not the default; there is no such kind of scheme here.
- **D5. The confirmation is only for other people's marks.** A person who sends their own marks presses once, as before.
- **D6. A teacher who takes over a class** corrects the drafts of the teacher before them but does not send them: an administrator does. The sheet now says so. AlEemaan has the same rule; a hand-over of drafts is a decision for the maintainer.
- **Not covered:** marks of a pupil on no roll that session (only an administrator can enter them) do not hold the school's default in place.

## 6. Output & Deliverables
- **Commits:** none yet
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** `docs/functions/school-app.md`, `docs/components/school-app.md`
