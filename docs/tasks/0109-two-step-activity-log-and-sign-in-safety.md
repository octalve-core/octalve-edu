# 0109: Two-step verification where the school asks for it, an activity log, and two sign-in safeguards

- **Period / Focus:** 2027-01-02 (security items carried over from AlEemaan task 0197)
- **Status:** Completed: built and tested, not merged
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-security-items` into `dev`
- **Started:** 2027-01-02 UTC
- **Ended:** 2027-01-02
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A school's two-step requirements are applied by the server, a school administrator can read who did what in their school, and two small safeguards are in place on every page and on the family sign-in.

## 2. Context & Related Docs

- AlEemaan task 0197. Octalve differs: many schools, so every choice here is one school's, and a person's role is the one they act in at that school (ADR 0019).
- The school setting "Mandatory MFA for Teaching Staff" (`SchoolSettings.mfaRequiredForTeaching`, on by default) says teachers need two-step verification before they enter scores or mark attendance. This task makes the server apply it.

---

## 3. Design

### A. Teaching staff: entering scores and marking attendance

While the setting is on, a person **acting as teaching staff** without two-step verification is refused (`403 TWO_STEP_REQUIRED`) on the routes that write scores or attendance. They can still sign in, read everything they could read, and set it up on the Account page.

Routes: class attendance; class results, results import and results transition; coursework grading; form marking; program scores and program attendance.

- The route says so in its guard (`withAuth(…, { tenant: true, records: true })`), and a guard test lists every route of this kind, so a new one cannot be added without deciding.
- Without `MFA_ENCRYPTION_KEY` on the server two-step verification does not exist, so the requirement has no effect.

### B. Administrators

New school switch **"Administrators must use two-step verification"** (`mfaRequiredForAdmins`, off until an administrator turns it on).

- Applies to a person acting as administrator or campus administrator of that school: every route of the school answers `403 TWO_STEP_REQUIRED`, and every page of the school sends them to Account. Their other schools, their account pages and their sign-in are not affected.
- Turning it on needs two-step verification on your own account (`409 ENROL_FIRST`) and the usual fresh proof. Turning it off needs the fresh proof and counts as weakening a control. Both are in the settings history.
- Off by default because it changes what other administrators must do before they can work.

### C. Activity log

`/schools/[code]/activity` and `GET /api/v1/schools/[code]/activity` read the school's existing audit log (row-level security: one school's rows only). Nothing is written.

- **Administrators of the whole school only.** Not campus administrators (a row carries no campus), and not a support view.
- Newest first, cursor paged, filtered by kind of action, by person (among those who appear in this school's log) and by date (the school's own days).
- Names of people only, no e-mail addresses. A value whose key looks like a secret is shown as "hidden".

### D. Every page and the family sign-in

- `Permissions-Policy` turns off camera, microphone and location, which no screen uses.
- The family sign-in hides the access code as it is typed, with a Show button (it is a reusable secret).

---

## 4. Work Breakdown

- [x] A. The requirement rule, the guard option, the routes, the guard test
- [x] B. Migration, setting, guard and pages, settings screen, Account message
- [x] C. Service, route, page, navigation
- [x] D. Header, code box
- [x] Docs: HANDOVER, DEPLOYMENT (migration), catalogs, issue register, current-tasks

## 5. Unified Verification & Quality Gates

- [x] New tests seen to fail on the old code (the teaching rule, the administrator switch, the header, the code box). The activity log is new, so its tests have nothing old to fail on; four of the administrator tests did not run on the old code.
- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Whole suite, desktop and phone: the whole suite, in three lanes: 5500 passed, 2 failed, 60 skipped. The 2 were lists that did not yet name the new screen; with the lists updated those two spec files pass (the whole suite was not run again).

Not exercised: a server without `MFA_ENCRYPTION_KEY`, and the refusal as a teacher sees it on the mark and attendance screens in a browser.
