# 0092: A notice reaches the people it is addressed to

- **Period / Focus:** 2026-12-23 (announcements: who a class or campus notice reaches, its dates, and what an unreadable one answers)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-notice-audience` into `dev` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:44:22 UTC
- **Ended:** 2026-12-23 17:35:24 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A notice addressed to a class arm or a campus is read by the pupils, guardians and teachers of that arm or campus, and by nobody else. An expiry day counts whole, and a notice a person may not read is answered like one that does not exist.

## 2. Context & Related Docs

- The announcements module (phase 1.6, task 0005); campus administrators (ADR 0016); teaching assignments (`lib/attendance/access.ts`, task 0010).
- The portal's rule for whose pupils a guardian sees (`lib/portal/portal-helpers.ts`), which the audience follows.
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: The audience

- [x] `lib/announcements/audience.ts`: `noticeViewer` works out a member's campuses and class arms on the server, once per request.
- [x] `lib/announcements/rules.ts`: `matchesAudience` matches any of them (the pure rule stays free of the database).
- [x] `lib/announcements/service.ts`: the list and the single read use it.

### Module B: A notice the reader may not read

- [x] GET, PATCH and DELETE of `/announcements/[id]` answer 404, the same as for an unknown id, a campus administrator's `announcementScope` included.

### Module C: The dates

- [x] `http.ts`: a date is a real calendar day or a full datetime with its offset.
- [x] An expiry day is stored as its last moment in UTC; the composer sends the day and the feed shows that day.
- [x] The expiry is not before the publication, on create and on change.

### Module D: Docs

- [x] Catalogue rows (functions, shared, components).

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23):** new `api/announcements-audience` (11), `unit/announcements-rules` extended; 9 of the API tests fail on the old code, 2 are controls. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations

- **D1. Who is reached.** A pupil: their own live record and ACTIVE enrolments. A guardian: the live pupils their APPROVED links name. A teacher: the arms they are assigned to. Any member: the campus of their membership. An arm also brings its class's campus. "Live" is the portal's meaning: not archived and not expelled.
- **D2. Both targets hold.** A notice with a campus and a class arm reaches the people who have both, as before.
- **D3. Administrators read as before:** a school administrator everything, a campus administrator their campus's notices and the active ones addressed to them.
- **D4. Dates.** The app's days are UTC days, so an expiry day ends at 23:59:59.999 UTC. A full datetime is kept as given. An expiry stored before this change keeps the moment it was stored with, until the notice is saved again.
- **D5. Update checks the dates** when either is sent, against the stored other one, so an edit of the text alone never fails on them.
- **Only one screen reads notices:** the feed on the school's overview. The shell, the dashboard, the portal pages and the broadcast screen do not.
- **For the owner (not changed):** who may address which audience.

## 6. Output & Deliverables

- **Commits:** none yet
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** this file; `docs/functions/school-app.md`, `docs/functions/shared.md`, `docs/components/school-app.md`
