# 0103: Giving, changing and ending the role a person has at a further campus

- **Period / Focus:** 2026-12-31 (ADR 0019, step 3 of 4)
- **Status:** Completed: built and tested, not merged
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-campus-roles` (on top of task 0102) / no pull request yet
- **Started:** 2026-12-31
- **Ended:** 2026-12-31
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A school administrator gives, changes and ends the roles a person has at further campuses, on the Users page; a campus administrator ends one at their own campus below their own level.

## 2. Context & Related Docs

- `docs/adr/0019-*.md`; ADR 0016 (campus administrators), ADR 0018 (approvers).
- On top of task 0102. No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Server
- [x] `PATCH members/[userId]/posts` (school administrator; all of the changes or none; making somebody a campus administrator needs a fresh proof) and `DELETE members/[userId]/posts/[campusId]`.
- [x] A change of the main role ends the further roles that it rules out; the main campus cannot move to a campus where the person already has a role.
- [x] A campus administrator does not deactivate, suspend, terminate, archive or unlink somebody who works at another campus too.
- [x] An accepted invitation of a former member gives what the invitation says and nothing they were before.
- [x] Where a person approves results follows the permission in whichever of their roles they hold it.

### Module B: Screen
- [x] The Users page says what a person is at each campus; a window gives, changes and ends the roles at once; a campus administrator ends one; the edit window says when a change would end them.

### Module C: A fault found while testing
- [x] Two administrators who changed each other's standing at the same moment each locked one row and waited for the other: one of them got a server error. The administrators' rows are now locked together, in one order, first. The same order of locks is on `dev`.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [ ] Zero regressions on existing test suite

**Test run:** Database and unit specs 89. The API specs of the changed parts: 111 passed, 1 failed on a wrong expectation, which passes in the whole run. The 7 request tests of this step fail on step 2's code, and the test of two administrators changing each other at once fails on the old lock order. The whole suite was run on top of all four steps (task 0104), not on this branch alone.

---

## 5. Notes, Findings & Deviations

- **D1. Behaviour that changes.** A former member who is invited back holds the role of the invitation and no earlier role or permission.
- **D2. Behaviour that changes.** Somebody who works at two campuses is stopped by a school administrator only.
- **D3.** What ending a role takes with it is task 0104.

## 6. Output & Deliverables

- **Commits:** on `claude/octalve-campus-roles`
- **PR:** none yet
- **Docs:** this file
