# 0105: The order of a release, the tables that are only added to, and wrong codes

- **Period / Focus:** 2026-12-30 (what a rehearsal of the first release showed)
- **Status:** Completed: built and tested, not merged; D4 is open
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-transcripts-and-practice` (with tasks 0099 and 0106) / no pull request yet
- **Started:** 2026-12-30
- **Ended:** 2026-12-31
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

`docs/DEPLOYMENT.md` works as it is written on a new, empty database; the application's database role can only add to the tables that record what happened; and wrong codes for a sensitive change are limited for each person.

## 2. Context & Related Docs

- `docs/DEPLOYMENT.md` 3.2, section 4 (step 3) and section 6. `CLAUDE.md`, the rules on append-only tables.
- `docs/issues/README.md`: ISS-0095 to ISS-0098.
- **One migration**, `20261224220000_append_only_privileges`: replaces the function `app_grant_runtime_privileges()` and runs it once. No table, row or policy changes. The code from before it keeps working on a database that has it.
- No environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Database
- [x] The guide makes the role `app_user` before the migrations, because the first migration names it, and says how to recover when that was missed.
- [x] `app_grant_runtime_privileges()` holds one list of the thirteen tables that are only added to, and takes the rights to change and remove rows back from all of them.
- [x] `pnpm db:roles` on an empty database makes the role, lets it connect and says that the migrations come next.

### Module B: Server
- [x] `verifyStepUpProof`: five wrong codes in five minutes and the person waits, whichever change they were for. A right code is given back; what cannot be a code is not counted.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [ ] Zero regressions on existing test suite

**Test run (2026-12-30):** `tests/integration/runtime-privileges.spec.ts` (3 tests) fails on the code before and passes on this; `rls.spec.ts` and the other database specs beside it pass (30 and 78). The guide was rehearsed on a separate Postgres 16 with an owner who is not a superuser: the old order stops at the first migration and the recovery in section 6 works from there; the new order works; the rights are the same after both, and running `pnpm db:roles` again changes none. The API specs of every part this touches: 378 passed. Their screens, on a desktop and a phone: 152 passed. The database and unit specs of the changed parts: 117 passed. The new tests were first seen to fail on the code before: over HTTP the limit on wrong codes, the practice summary and the transcript (with the area for results, and with the one for academic setup), and in the database the three of `runtime-privileges` and the seven of `whole-school-steps`. The whole suite was not run again on this branch; the last whole run is the one of tasks 0096 to 0098, which it sits on (4928 passed, 7 failed and explained, 57 skipped).

---

## 5. Notes, Findings & Deviations

- **D1.** A new table that is only added to needs both: a `REVOKE` in the migration that makes it, and a place in the function's list, in the same migration. `runtime-privileges.spec.ts` names a table that is missing from the list.
- **D2.** The test set-up used to take the rights back by itself for four of these tables, so a test could not notice the difference. It no longer does.
- **D3. Behaviour that changes.** Somebody who gives five wrong codes for a sensitive change waits up to five minutes before the next try.
- **D4.** Not known yet: the whole application under a database owner that is not a superuser. The tests run as a superuser.

## 6. Output & Deliverables

- **Commits:** on `claude/octalve-transcripts-and-practice`
- **PR:** none yet
- **Docs:** this file, `docs/DEPLOYMENT.md`, `CLAUDE.md`, `docs/issues/README.md`, `docs/functions/school-app.md`
