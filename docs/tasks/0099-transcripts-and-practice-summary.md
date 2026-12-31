# 0099: Transcripts in the support area for results, and a practice summary of finished sessions

- **Period / Focus:** 2026-12-24 (ISS-0077, ISS-0087)
- **Status:** Completed: built and tested, not merged
- **Priority:** Low
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-transcripts-and-practice` / no pull request yet
- **Started:** 2026-12-24
- **Ended:** 2026-12-31
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A pupil's transcript is read in a support view with the area a school grants for results, as their report card is. A guardian who is given the summary of a pupil's practice is told about the sessions the pupil has finished.

## 2. Context & Related Docs

- `docs/issues/README.md`: ISS-0077 and ISS-0087, both decided on 2026-12-24.
- ADR 0017: a support view reads only the areas the school granted.
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Transcripts
- [x] `GET higher-ed/transcript/[studentId]` belongs to the support area `results`. Who may read a transcript inside the school does not change.

### Module B: Practice summary
- [x] The summary counts the sessions that are finished, and the answers given in them. Archiving still takes nothing out.
- [x] The screen says so: "Finished sessions", and "No practice session has been finished yet." when there is none.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [ ] Zero regressions on existing test suite

**Test run:** The API specs of every part this touches: 378 passed. Their screens, on a desktop and a phone: 152 passed. The database and unit specs of the changed parts: 117 passed. The new tests were first seen to fail on the code before: over HTTP the limit on wrong codes, the practice summary and the transcript (with the area for results, and with the one for academic setup), and in the database the three of `runtime-privileges` and the seven of `whole-school-steps`. The whole suite was not run again on this branch; the last whole run is the one of tasks 0096 to 0098, which it sits on (4928 passed, 7 failed and explained, 57 skipped).

---

## 5. Notes, Findings & Deviations

- **D1. Behaviour that changes.** A support view opened with the area for academic setup alone no longer reads a transcript; it needs the area for results.
- **D2. Behaviour that changes.** Answers in a session a pupil never finishes stay out of the guardian's summary. The pupil can still finish such a session, and it counts from then on.
- **D3.** A guardian who is given the full practice view is not affected.

## 6. Output & Deliverables

- **Commits:** one commit on `claude/octalve-transcripts-and-practice`
- **PR:** none yet
- **Docs:** this file, `docs/issues/README.md`, `docs/tasks/current-tasks.md`
