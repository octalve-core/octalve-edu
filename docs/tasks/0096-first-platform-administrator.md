# 0096: The set-up page makes the first platform administrator

- **Period / Focus:** 2026-12-24 (first account of an empty installation; `docs/DEPLOYMENT.md` 3.6)
- **Status:** Built and tested; not merged
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-setup-notices-classes` (with tasks 0097 and 0098) / no pull request yet
- **Started:** 2026-12-24 20:31:03 UTC
- **Ended:** 2026-12-25 00:19:15 UTC
- **Duration:** 3 h 48 min, with the other two tasks of the batch

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

On an empty installation for several schools, `/setup` makes the first platform administrator, once, guarded by a token in the environment.

## 2. Context & Related Docs

- The maintainer, 2026-12-24, asked how the first account should come to exist: "we can use a setup page with a setup token in the env like that of aleemaan".
- ADR 0016, amended on 2026-12-24. `docs/DEPLOYMENT.md` 3.3 and 3.6. `docs/issues/README.md`: ISS-0090.
- **One migration**, `20261224210000_first_platform_admin`: two functions and a trigger, no table changes. The code from before it keeps working on a database that has it; the set-up page does not work without it.
- **One environment variable takes on a new meaning:** `SETUP_TOKEN`, optional on a Solo install as before, is what opens `/setup` on an installation for several schools (at least 16 characters).

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Database
- [x] `platform_first_admin(name, email, password hash)`: makes the first account, marks the set-up as done and writes the platform's log row, together; refuses once a set-up is recorded or any account exists; one request at a time.
- [x] Trigger `user_platform_admin_guard`: only the owner of the tables sets or changes `User.isPlatformAdmin`.

### Module B: Server
- [x] `setupKind()`: a school (Solo), the platform (several schools, with a token), or none (404 on the page and the route).
- [x] The token is compared as digests, and before the password is looked up anywhere.
- [x] An installation counts as set up once any account exists; `/` and `/login` lead to `/setup` only until then.
- [x] A platform administrator who belongs to no school lands on `/platform` after signing in.

### Module C: Screen
- [x] The form asks for no school, says what it makes, and ends with the steps that follow; it warns when the server has no key for two-step verification.

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-24):** New: 11 unit, 7 integration and 13 API tests, and 2 browser tests on a desktop and a phone screen. On the build without the change they stop at the first step, because an installation for several schools had no set-up page. The whole suite on the branch in three lanes: 4928 passed, 7 failed, 57 skipped. Five of the seven ran out of time while the machine was overloaded (the development inbox, the quick tools, two of the sign-in screen, the hand-over after a set-up); each passes when its file is run on its own. The other two were faults of the tests, now corrected: one expected no platform administrator in a database that earlier files had used, and one, older than this work, used a module that only another file's run had loaded. Type check clean; lint without errors.

---

## 5. Notes, Findings & Deviations

- **D1.** AlEemaan's set-up page makes a school and its administrator, because AlEemaan is one school. Here a Solo install does the same as before, and an installation for several schools makes a platform administrator, who then makes the schools.
- **D2.** The page is closed by the first account, not by the token: a token left in the environment opens nothing afterwards. Removing it is still advised.
- **D3.** The first run has to be done right after the deployment. Until then, whoever holds the token can do it.
- **D4.** `pnpm platform-admin:make` is unchanged: it makes an existing account another platform administrator, and is the way back if every one is lost.
- **D5.** The server that the tests run without row-level security has no token, so it also proves that `/setup` is a 404 without one.

## 6. Output & Deliverables

- **Commits:** one commit on `claude/octalve-setup-notices-classes`
- **PR:** none yet
- **Docs:** this file, ADR 0016 (amendment), `docs/DEPLOYMENT.md`, the catalogs, `docs/issues/README.md`, `docs/HANDOVER.md`, `docs/tasks/current-tasks.md`, the progress tracker, `tests/README.md`, `.env.example`
