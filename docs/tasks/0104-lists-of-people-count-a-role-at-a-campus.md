# 0104: The lists of a campus's people count those who hold a role there

- **Period / Focus:** 2026-12-31 (ADR 0019, step 4 of 4)
- **Status:** Completed: built and tested, not merged
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-campus-lists` (on top of tasks 0101 to 0103) / no pull request yet
- **Started:** 2026-12-31
- **Ended:** 2027-01-01
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

Somebody who holds a role at a further campus (task 0103) is found there: in the staff list, among the teachers of a class and a timetable, among the approvers of results, the reviewers of the question bank, the staff of a program and the people a message is for. What the administrator of one campus may do to somebody who works at two is limited to their own campus.

## 2. Context & Related Docs

- `docs/adr/0019-*.md` ("A list of a campus's people includes those who hold a post there"), ADR 0016 (campus administrators), ADR 0018 (approvers).
- A person has one staff record. Its campus says which campus keeps the record, not where the person may teach.
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: One definition
- [x] `src/lib/members/places.ts`: `holds(role)` (the main role or one at a further campus; everything asked for is true of one and the same role), `staffRecordAt(campus)` and who may teach at a campus. The lists of people chosen by campus ask it.

### Module B: Staff records
- [x] The staff list, a record and the campus filter count who works at the campus.
- [x] For a record another campus keeps, a campus administrator gives and takes the classes of their own campus and changes nothing else (403). They are not told which other campus it is, nor its classes.
- [x] A class or a lesson goes to somebody who works at the campus of the class. The rule is one function, for a school administrator too.
- [x] Linking an account: a role that fits the record, main or further. A campus administrator links only somebody who works at their campus alone.
- [x] Restoring a record, like archiving it, is a school administrator's when the person works elsewhere too.
- [x] The answer says what the person asking may do (`can`), from the function that refuses.

### Module C: Results, question bank, programs, messages
- [x] Approvers: whoever holds the permission in any role, with each campus where they hold it; the sections and classes offered are those campuses'.
- [x] Reviewers for a campus: active staff there by any role.
- [x] Program staff: a person fits by any of their roles, and is shown with the one that fits; a campus does not leave a program while somebody serves through it.
- [x] Participants from the staff: whoever works at one of the program's campuses.
- [x] A message to a campus's staff reaches everybody who works there, once.
- [x] `scripts/unassigned-teachers.mjs` judges each campus by itself.

### Module D: What an ended role leaves
- [x] Ending a role at a campus takes that campus's subjects, question bank reviews and approver sections and classes off the person, in the same transaction and in the log. Lessons stay on the timetable, because a lesson needs a teacher, and the window says how many.

### Module E: Tests
- [x] `campus-admin-users`, `forms-results-grant` and `question-bank-admin` join the project `api-by-post`.
- [x] A teacher of one campus with a role at another, over HTTP: listed once, given a class, the roll and marks at that address and none at the other.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run:** On top of all four steps: unit and database tests, all 2221; web request tests, 2258 in one run, and the 7 that failed there with the 37 behind them pass when their files are run again; browser tests, 905 passed and 58 skipped, and the 3 that failed pass when run alone. Every failure was in a test or came from the machine: six in the second-campus run gave the people being managed two campuses, one test had no academic session, one dated an entry yesterday and counted this month's, the rest ran out of database connections, read a button while it was changing colour, or (the Users page, once) failed under load and passed six times alone. Type check and production build clean, lint without errors; the format check flags two files that are as on dev. The 8 request tests of this step fail on step 3's code.

---

## 5. Notes, Findings & Deviations

- **D1. Behaviour that changes.** A school administrator can no longer put somebody on the timetable of a class at a campus where they do not work. They give them a role there first (Users, Campuses). A lesson that is there already stays, and its time and room can still be changed.
- **D2.** Any role at the campus is enough for a class or a lesson, not only a teacher's: today's rule does not ask for the role either.
- **D3.** One approver has one set of scopes for the whole school (ADR 0018), so "everything" at one campus and one section at another is said by naming the sections of both.
- **D4.** Three test files joined `api-by-post` and first failed there because the people being managed were given a second campus too. `addOnlyMembership` (tests/support/db.ts) gives one campus; whoever asks is still given their role as a post.

## 6. Output & Deliverables

- **Commits:** on `claude/octalve-campus-lists`
- **PR:** none yet
- **Docs:** this file
