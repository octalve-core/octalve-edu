# 0101: A person can hold a role at each of several campuses: the table and who a request acts as

- **Period / Focus:** 2026-12-24 to 2026-12-31 (ADR 0019, step 1 of 4)
- **Status:** Completed: built and tested, not merged
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-campus-posts` (on top of tasks 0099, 0105 and 0106) / no pull request yet
- **Started:** 2026-12-24
- **Ended:** 2026-12-31
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

One person can be a teacher at one campus and run another, or teach at both, and every request acts in exactly one of those roles.

## 2. Context & Related Docs

- `docs/adr/0019-*.md`.
- **One migration**, `20261224230000_staff_posts`: a new table `StaffPost` with its policies and two triggers. Additive; the code from before it keeps working on a database that has it. It runs before the code.
- No environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: The table and the resolver
- [x] `StaffPost`: one role for each further campus of a person, staff roles only, never at the main campus (the database refuses it).
- [x] The address `/schools/<code>~<campusId>` acts in the role held at that campus; `/schools/<code>` in the main role. A campus where the person holds none answers as a school they do not belong to.
- [x] Services that look the person up again inside a transaction ask for the role the request acts in (`src/lib/tenant/acting.ts`).

### Module B: The classes of a role
- [x] A notice is its author's at its own campus, and at a campus where they teach in the role they act in.
- [x] A mark is approved by somebody who did not enter or change it, and every change of a mark, parts and maximum included, writes a history row.
- [x] A person's own lessons answer at the address of the role whose campus they are at.

### Module C: Tests
- [x] The project `api-by-post` runs the campus-administrator API tests with the role held by a further role instead of the main one.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [ ] Zero regressions on existing test suite

**Test run:** Unit 1382 and one time-out that passes alone; database specs 12, 54 and 221; API 79; the project `api-by-post` 283 passed, 1 skipped. After the fixes of module B: 89 database and unit specs, the API files for announcements, results, timetable and report cards 324 passed, `api-by-post` 283 passed and 1 skipped. Three of the new tests of module B were first seen to fail on the code before. The whole suite was not run on this branch.

---

## 5. Notes, Findings & Deviations

- **D1. Behaviour that changes.** A school with one approver of results who also corrects marks needs an administrator to approve the marks that person changed.
- **D2.** `GET question-bank/my-reports` lists a person's own reports from every role on purpose: a report carries no campus.
- **D3.** What happens to somebody whose role changes, ends or is withdrawn, and to the lists of a campus's people, is in tasks 0102 to 0104.

## 6. Output & Deliverables

- **Commits:** on `claude/octalve-campus-posts`
- **PR:** none yet
- **Docs:** this file, ADR 0019, `docs/functions/`
