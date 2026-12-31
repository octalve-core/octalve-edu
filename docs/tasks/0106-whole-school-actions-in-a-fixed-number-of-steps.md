# 0106: What is done for a whole school at once takes a fixed number of steps

- **Period / Focus:** 2026-12-30 (large schools on a hosted database)
- **Status:** Completed: built and tested, not merged
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-transcripts-and-practice` (with tasks 0099 and 0105) / no pull request yet
- **Started:** 2026-12-30
- **Ended:** 2026-12-31
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A thousand pupils are imported, billed, published or written to with as many database statements as ten, so a large school does not run into the time limit of a transaction when the database is across a network.

## 2. Context & Related Docs

- A school's transaction may take 15 seconds (`src/lib/tenant/for-tenant.ts`). Every statement is a trip to the database, so what took some thirty statements for each pupil could not finish for a full file.
- `docs/issues/README.md`: ISS-0099 to ISS-0104.
- No migration, no environment change.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: People
- [x] The import reads every row, compares the file with the register and with itself in memory, and saves everybody together (`src/lib/people/import.ts`). The limit stays 1,000 rows.
- [x] Admission numbers are taken in blocks (`generateAdmissionNos`); a number the file types is never generated for another of its pupils.
- [x] The rule of a place in a session and class is one function (`placeFor`) for the import and for enrolling one pupil.

### Module B: Money and results
- [x] Billing a term reads the pupils, fees and invoices once, takes a block of invoice numbers and saves the invoices together.
- [x] A change of status of many results (submit, approve, publish, lock) is one update, with the fingerprints and the log entries saved together.
- [x] A program's bill run and its certificates take a block of numbers and are saved together.

### Module C: Messages
- [x] The messages of an absence, a publication, a bill run or a broadcast are queued together: all of them or none.
- [x] Lists of messages and the queue order by time and then by id, because messages queued together share their time.

### Module D: Tests and tools
- [x] `tests/support/steps.ts` counts the statements of a piece of work; `tests/integration/whole-school-steps.spec.ts` asks for the same number for many people as for a few.
- [x] `scripts/lanes.mjs` takes several file filters (before, more than one selected nothing with several lanes).

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [ ] Zero regressions on existing test suite

**Test run (2026-12-30):** the seven tests of `whole-school-steps.spec.ts` fail on the code before and pass on this. Statements for 40 people before, against 3: import 967 and 79, billing a term 248 and 26, publishing 165 and 17, absences 126 and 15, a broadcast 86 and 12, a program's bill run 93 and 19. Now both numbers are the same in each. An import of 1,000 rows takes 22 to 27 statements, and billing 1,060 pupils 37. Leaving the id out of the order of the message list makes the paging test fail. The database and unit specs of the changed parts pass (117 in one run: people, messages, the walk through a school year, and the guards of the routes). The API specs of every part this touches: 378 passed. Their screens, on a desktop and a phone: 152 passed. The database and unit specs of the changed parts: 117 passed. The new tests were first seen to fail on the code before: over HTTP the limit on wrong codes, the practice summary and the transcript (with the area for results, and with the one for academic setup), and in the database the three of `runtime-privileges` and the seven of `whole-school-steps`. The whole suite was not run again on this branch; the last whole run is the one of tasks 0096 to 0098, which it sits on (4928 passed, 7 failed and explained, 57 skipped).

---

## 5. Notes, Findings & Deviations

- **D1. The rule for new code.** What is done for a whole school at once takes a fixed number of statements: `createMany`, `createManyAndReturn`, a block of numbers, one `UPDATE`. `countSteps` in `tests/support/steps.ts` is how a test asks for it.
- **D2.** Rows saved together share their `createdAt`. A list that is paged needs a second key that no two rows share.
- **D3. Behaviour that changes.** A file in which a later row types the number that an earlier pupil would have been given is taken now; before, it was refused.
- **D4. Behaviour that changes.** A broadcast that fails has written to nobody; before, it could have written to some.
- **D5.** Promotion, marks, attendance and the report card files work on one class at a time and stay as they are.
- **D6.** Left open: the number generator gives up after fifty numbers in a row that are taken (decision P3), so a school whose own numbers look like the generated ones has to type every number (ISS-0104).

## 6. Output & Deliverables

- **Commits:** on `claude/octalve-transcripts-and-practice`
- **PR:** none yet
- **Docs:** this file, `docs/issues/README.md`, `docs/functions/school-app.md`, `docs/functions/shared.md`
