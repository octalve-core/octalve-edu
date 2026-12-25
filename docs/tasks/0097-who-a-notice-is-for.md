# 0097: Whom a member may address a notice to

- **Period / Focus:** 2026-12-24 (ISS-0067, and 0091 to 0094)
- **Status:** Built and tested; not merged
- **Priority:** Medium
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-setup-notices-classes` (with tasks 0096 and 0098) / no pull request yet
- **Started:** 2026-12-24 20:31:03 UTC
- **Ended:** 2026-12-25 00:19:15 UTC
- **Duration:** 3 h 48 min, with the other two tasks of the batch

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A notice goes no further than its author may write: a teacher to the classes they teach, staff who may publish to their campus, an administrator to the school.

## 2. Context & Related Docs

- The maintainer, 2026-12-24: teachers reach the classes they teach, other staff who may publish reach their own campuses, administrators reach the whole school.
- `docs/issues/README.md`: ISS-0067 (the choice), ISS-0091 to 0094 (found on the way).
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: The rule (`src/lib/announcements/reach.ts`)
- [x] One function says what a member reaches, one judges an audience by it, one lists the choices for the form.
- [x] A notice to a class of the whole school is stored with its author's campus, and reaches that campus's pupils and those of no campus, the same pupils the author's class lists name.
- [x] A change is judged when the audience changes or the notice goes out, so the words of an older, wider notice can still be put right.
- [x] A notice can be saved with no campus or no class: taking one away used to end in a server error.

### Module B: Screens
- [x] A teacher writes a "Class Notice": their classes to choose from, no campus, and only the roles that belong to a class.
- [x] Staff who hold the publishing permission get the "New Notice" button.
- [x] A campus administrator is offered only the classes the server takes from them.
- [x] A notice names its class in full ("JSS 1 A") and roles by their names, and says "School-wide" only when it is.
- [x] An edit sends only the audience fields that were changed.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-24):** New: 48 API tests of the rule and 6 browser tests on a desktop and a phone screen, and one more in the older notice tests. On the build without the change 30 of the 48 fail, and so do all the others; the remaining 18 hold what does not change (the administrators, publishing staff of the whole school, a clerk, a pupil and a parent). The whole suite on the branch in three lanes: 4928 passed, 7 failed, 57 skipped. Five of the seven ran out of time while the machine was overloaded (the development inbox, the quick tools, two of the sign-in screen, the hand-over after a set-up); each passes when its file is run on its own. The other two were faults of the tests, now corrected: one expected no platform administrator in a database that earlier files had used, and one, older than this work, used a module that only another file's run had loaded. Type check clean; lint without errors.

---

## 5. Notes, Findings & Deviations

- **D1. Behaviour that changes.** A teacher can no longer write to the whole school or a whole campus, and staff bound to a campus who hold the publishing permission can no longer write beyond it.
- **D2.** A teacher who also holds the publishing permission counts as publishing staff: their whole campus. Publishing staff bound to no campus belong to the whole school, and reach it.
- **D3.** A campus administrator still cannot name a class of the whole school in a notice (an existing rule, with its test).
- **D4.** A teacher assigned to a class at a campus they do not belong to cannot write to it, as they cannot open its roll. That changes when a person can hold a role at each campus.
- **D5.** Notices written before this rule keep the audience they have.
- **D6. Found by the new tests (ISS-0094).** A notice's campus and class are links whose key also holds the school's id. Taking one away through the relation cleared the whole key, which the database refuses. The form sent both on every save, so most edits failed. The two columns are now set directly; nothing else in the app takes such a link away.

## 6. Output & Deliverables

- **Commits:** one commit on `claude/octalve-setup-notices-classes`
- **PR:** none yet
- **Docs:** this file, the catalogs, `docs/issues/README.md`, `docs/HANDOVER.md`, `docs/tasks/current-tasks.md`, the progress tracker
