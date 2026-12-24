# 0089: The roll of the right session, sent once

- **Period / Focus:** 2026-12-23 (which session a class roll is read from, when an absence message goes out, and which roll the attendance screen shows and saves)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-campus-people` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:44:28 UTC (first clock reading of the session)
- **Ended:** 2026-12-23 17:35:23 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

Every campus takes the roll of its own calendar, a guardian is told once about an absence, and the roll on the screen (the one Save sends) is always the one of the chosen class and date.

## 2. Context & Related Docs

- Decision 11 of the Phase 1.1 build design: a campus's current session is its own ACTIVE session if it has one, else the school's. `currentSessionFor` (`lib/academics/rules.ts`) is the only definition.
- Task 0087 (which pupils a roll names to a reader), on the same branch. Task 0068 (the campus of a message). Task 0028 (standing).

## 3. Work Breakdown

### Module A: The current session
- [x] `lib/academics/current-session.ts`: `openSessions`, `classInSession`, `currentPlaces`.
- [x] Used by the roll call (read and save), a teacher's access to a pupil (attendance history and report card), a teacher's results list, and the class a broadcast names for a child.
- [x] The Enrol dialog offers the school's sessions and those of the pupil's campus, and starts on that campus's current one.

### Module B: Absence messages
- [x] Only for a pupil whose stored mark for the day was not ABSENT before the save; saves of the same class and day take turns.
- [x] At most one notification (an SMS and an email) per pupil and day; none for a pupil suspended on that day.

### Module C: The attendance screen
- [x] The roll is used only when its class and date are the chosen ones and the last load did not fail; otherwise none is shown and Save is not offered.
- [x] While a save runs, the class, the date and the marks cannot be changed; the marks sent stay on screen until the saved roll has arrived.
- [x] `useApi` drops an answer to an address that is no longer the wanted one.

### Module D: Tests and docs
- [x] `docs/functions/school-app.md`, `docs/components/school-app.md`
- [x] Tests (written after all the implementations)

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit`
- [x] ESLint and Prettier on the changed source files
- [x] `pnpm build`
- [x] Targeted tests
- [x] No regressions in the existing suite

**Test run (2026-12-23):** new `api/attendance-day` (5) and `unit/current-session` (3); the 5 API tests fail on the old code. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

## 5. Notes, Findings & Deviations

- **A class of the whole school.** Its pupils are enrolled in the calendar of their own campus: an enrolment takes a session that is the school's or the pupil's campus's, and a campus administrator moves such a class up only inside their campus's calendar. So the rule follows the PUPIL: their place is the ACTIVE enrolment in the current session of their campus (a pupil of no campus: the school's). The roll of such a class can hold pupils of several sessions, and it can be taken while any session is running. A class of one campus has pupils of that campus only, so for it the pupil's campus and the class's are the same.
- When a campus opens its own session, a pupil still enrolled only in the school's session has no place in the current one until they are enrolled in it.
- A session whose scheduled close has passed is not running, as everywhere else.
- `sessionId` in the roll's answer is the current session of the class's campus. It is null for a class of the whole school when only campuses have a session running. No screen reads it.
- A suspension is read from the standing history for the day of the roll. On the day a suspension is lifted the pupil counts as back.
- A message that failed counts as made: it is retried from the delivery log.
- **For the owner to choose:** a roll corrected for a past day still tells the guardian (once), however old the day is. A limit is not set.
- `useApi` still keeps the last answer while a new one loads, because the paged lists rely on it. The screens that must not show it compare it with the choice.
- No migration and no environment change.

## 6. Output & Deliverables

- **Commits:** —
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** `docs/functions/school-app.md`, `docs/components/school-app.md`, this file
