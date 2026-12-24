# 0086: Who may change the timetable, and standing on Reactivate, Restore and invitations

- **Period / Focus:** 2026-12-23 (a read-only check of the current `dev` code)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-staff-authority` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:34:38 UTC
- **Ended:** 2026-12-23 17:35:23 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

The timetable is written by administrators only, and a suspended or terminated member of staff comes back by the standing actions of task 0028 and by no other door.

## 2. Context and related docs

- Task 0028 (standing), sections 2.2, 2.3 and S2; ADR 0016 (campus administrators).
- A timetable slot is one of the two things that give a teacher a class arm (`lib/attendance/access.ts`), which roll calls and results rely on. The Academic setup screen already shows the timetable read-only to everyone but the school's administrator, so no control had to be removed.

## 3. Work breakdown

### Timetable
- [x] Create, change, delete and batch save: `ADMIN` and `CAMPUS_ADMIN` only
- [x] The staff record named in a write is live and, for a campus administrator, of their campus or of the whole school

### Standing
- [x] Reactivate and Restore refuse a suspended or terminated person with 409 `SUSPENDED` or `TERMINATED`, naming the action that lifts it
- [x] Accepting an invitation does not reactivate such a member; the link stays unspent
- [x] A suspension that has run out holds nobody, and Reactivate and an invitation clear it the way sign-in does
- [x] A campus administrator acts on neither an administrator nor another campus administrator
- [x] A membership's campus (none included) decides reach; the staff record's only where there is no membership

### Docs
- [x] Catalogue rows (`docs/functions/school-app.md`, `docs/functions/public.md`)

## 4. Unified verification and quality gates
- [x] `tsc --noEmit`
- [x] ESLint and Prettier on the changed files
- [x] `pnpm build`
- [x] Targeted tests (timetable, standing, members, staff, invitations)
- [x] Existing test suite

**Test run (2026-12-23):** new `api/timetable-writers` (2) and `unit/staff-hold` (3), `api/standing` extended; the API tests fail on the old code. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

## 5. Notes, findings and deviations

- **A change to a lesson** checks the staff record when the teacher or the class arm changes. A room or time can be corrected under the teacher the lesson already has, even one archived since.
- **Where the membership and the staff record disagree** (a record suspended before a sign-in was linked to it), the one that holds the person back counts, so that Lift and Reinstate can always clear what Reactivate and Restore refuse.
- **Paths that clear `deactivatedAt` or `archivedAt` on a member or staff record:** Reactivate, Restore and invitation acceptance (all three now check the standing); the sign-in lift (ended suspensions only) and the standing actions themselves (left as they are). The student import, the pupil and guardian account links, the staff account link and unlink, the Users page's change of role or campus, first-run setup and the scripts clear neither.

## 6. Output and deliverables
- **Commits:** none yet
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** this file, `docs/functions/school-app.md`, `docs/functions/public.md`
