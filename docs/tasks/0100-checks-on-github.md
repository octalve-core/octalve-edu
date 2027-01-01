# 0100: Checks on GitHub

- **Period / Focus:** 2026-12-24 (phase 0 of the port plan)
- **Status:** Completed: written and rehearsed; its first run on GitHub is the pull request itself
- **Priority:** Medium
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-github-checks` / no pull request yet
- **Started:** 2026-12-24 21:26:00 UTC
- **Ended:** 2027-01-01 16:46:35 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

A pull request says by itself whether the types, the lint, the build and the quick tests are right, and the whole suite can run on GitHub instead of on somebody's computer.

## 2. Context & Related Docs

- `docs/PRD.md` section 7 asks for lint, typecheck and tests on every pull request. AlEemaan has had them since its task 0079; this is the same workflow, fitted to this repository.
- `docs/DEPLOYMENT.md` section 1 and section 4, step 1; `tests/README.md`, "On GitHub".
- No migration, no environment change, no secret.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

- [x] `ci.yml`: types, lint, Prettier on the changed files; the production build with the unit and integration tests.
- [x] `full-suite.yml`: every project, started by hand, in thirteen parts that run at once.
- [x] Each action is pinned to a commit.

---

## 4. Unified Verification & Quality Gates

**Test run (2027-01-01):** the steps of `ci.yml` rehearsed on a computer, in a fresh clone of `dev` with no `.env`, against new Postgres 16 and Redis 7 containers and with only the workflow's variables: install, types, lint (no errors), Prettier on the changed files, production build, and the setup, unit and integration tests, 2219 passed. Not run: either workflow on GitHub, and `full-suite.yml` at all.

---

## 5. Notes, Findings & Deviations

- **D1. No separate check of the migrations.** AlEemaan's compares the schema with the migrations and fails on any difference. Here two differences are deliberate, and `tests/integration/schema-matches-migrations.spec.ts` already knows them; it runs in `ci.yml`.
- **D2. `pnpm tasks:check` is not run there.** It reads two folders on the maintainer's computer.
- **D3. The migration workflows are not brought over.** AlEemaan applies migrations to its staging and production databases from GitHub, which takes a secret in each GitHub environment. That is the maintainer's to decide with the release.
- **D4. A failed check does not stop a merge.** That takes a branch protection rule, which is a setting of the repository.
- **D5. The part "API by post"** (`--project=api-by-post`, task 0101) was added when this was brought onto `dev`: each project is named in the matrix, so a new project must be added there.
- **D6. The first run on GitHub** (pull request 175) passed with 2215 tests and 4 skipped: the PDF tests, which need poppler and Ghostscript. Both workflows now install them.
- **D7. The runners are pinned to `ubuntu-24.04`,** the system the tests are written on. On `ubuntu-latest` (26.04, `pdftotext` 26.01) one test of `tests/unit/pdf-unicode.spec.ts` failed: the space after "ọ̀" in a Yoruba name was not in the text read back from the PDF; with `pdftotext` 24.02 it is. Whether that is the newer reader or how the PDF places the mark has not been looked into. Look at it before moving the runners up.

## 6. Output & Deliverables

- **Commits:** one commit on `claude/octalve-github-checks`
- **PR:** none yet
- **Docs:** this file, `docs/DEPLOYMENT.md`, `tests/README.md`
