@AGENTS.md

# Octalve Edu — orientation for whoever (or whatever) picks this up next

> ### 🚨 ACTIVE HANDOVER FOR NEXT AI SESSION (Updated 2026-12-31)
> - **A person can hold a role at each of several campuses of a school (tasks 0101 to 0104, ADR 0019, 2026-12-31):** built on `claude/octalve-campus-lists`, on top of the branches of 6.55 to 6.57 (**migration `20261224230000_staff_posts`**, maintainer-run). Choose people by campus with `src/lib/members/places.ts`, and look up who is asking with `src/lib/tenant/acting.ts`, never with the membership alone. Read `docs/HANDOVER.md` sections 6.55 to 6.58.
> - **A release has a new order, history tables are only added to, and work for a whole school takes a fixed number of steps (tasks 0099, 0105 and 0106, 2026-12-31):** built on `claude/octalve-transcripts-and-practice`, on top of the next entry (**migration `20261224220000_append_only_privileges`**, maintainer-run). Read `docs/HANDOVER.md` section 6.54 before changing imports, billing, broadcasts, the queue, step-up proofs or a table that is only added to.
> - **The set-up page makes the first platform administrator, a notice goes no further than its author may write, and a shared class shows a teacher their campus's pupils (tasks 0096 to 0098, 2026-12-24):** built on `claude/octalve-setup-notices-classes` (**migration `20261224210000_first_platform_admin`**, maintainer-run; `SETUP_TOKEN` opens `/setup`). Read `docs/HANDOVER.md` section 6.53 before changing set-up, notices or a list of a class's pupils. Section 6 there also has **the maintainer's answers of 2026-12-24** (the release, a role per campus, family access codes, discount approval).
> - **Three batches of fault fixes and the finance totals (tasks 0078 to 0095, 2026-12-23 and 2026-12-24) are on `dev`** (PRs #164 to #168): read `docs/HANDOVER.md` sections 6.49 to 6.52 before changing coursework, e-mail, invoices, attendance, the timetable, guardians, results, notices, invitations, forms or the Quick Tools.
> - **The whole migration history is one baseline (task 0050, 2026-11-11):** built on `claude/octalve-squash-all`. `prisma/migrations` holds ONE migration, `20260927053552_baseline` (the final schema, dumped by `pg_dump` from a database the 50 old ones were applied to), plus the lock file; same schema proved byte for byte, applied by `migrate deploy` on fresh lane databases. This supersedes the task 0049 entry and every entry below that names a migration: they are history. A database that applied any old one must be reset (`octalve_edu`, `octalve_edu_test`, lanes 6 to 8), or adopted: bring it up to the old history's last state, empty `_prisma_migrations`, `prisma migrate resolve --applied 20260927053552_baseline` (tried on local throwaway databases in task 0052; `migrate deploy` on such a database fails and leaves a failed row that blocks later runs until it is recovered from). Also: the `integration` project is not part of the usual unit and API regression, and `rls.spec.ts` was red on `dev` (fixed). Details: `docs/tasks/0050-squash-all-migrations.md`, HANDOVER 6.28.
> - **The six waiting migrations are one (task 0049, 2026-11-11):** built on `claude/octalve-squash-migrations`. No hosted database exists yet, so `20261122090000_progress_records` ... `20261127090000_exam_name` are merged into **`20261122090000_progress_promotion_results`** (same schema, proved by a schema-only dump of both paths; a fresh lane applied everything through `migrate deploy`). The older entries below that say "maintainer-run, after ..." are history. A local or test database that applied the old six must be reset. `scripts/lanes.mjs sync` now removes folders that are gone from the checkout (an empty migration folder is P3015). Details: `docs/tasks/0049-squash-pending-migrations.md`, HANDOVER 6.27.
> - **A campus administrator reaches Results (task 0046, 2026-11-11):** built on `claude/octalve-results-access` (no migration). Decision D7 of task 0031, approved by the maintainer: `CAMPUS_ADMIN` is on the results role lists and the Results page; they read their campus's pupils and the school's and enter marks, import them and write the teacher's remark only for pupils on the roll of a class of their own campus (a class of the whole school is 403, another campus's the 404 of an unknown id). **They can never approve or publish**: that needs `CAN_APPROVE_RESULTS`, which the database allows only on the two staff roles, so it stays with the school administrator and the teachers named approvers (a decision for the maintainer if that should change). Details: `docs/tasks/0046-campus-admin-results.md`, HANDOVER 6.24.
> - **The promotion screen says how many pupils have no published marks for the last term (task 0047, 2026-11-11):** built on `claude/octalve-promotion-advice` (no migration, no new route). Decision D8 of task 0031, approved by the maintainer: the final-term check stays **advice**; `previewPromotion` returns `finalTermGap` (the pupils to be rolled with no published or locked mark for the session's last period) and the promotion panel shows it in the preview and in the confirm dialog. Nothing is refused. The rule is in `src/lib/promotion/choices.ts` (no imports: the browser runs it). Details: `docs/tasks/0047-promotion-final-term-advice.md`, HANDOVER 6.25.
> - **The points left open by task 0032 (task 0048, 2026-11-11):** built on `claude/octalve-scheme-points` (**migration `20261127090000_exam_name`**, maintainer-run, after `20261126090000_promotion_undo`; additive). A school names its exam part (`AssessmentScheme.examName`; null = "Exam"; frozen with the locked scheme; in the snapshot only when set); the default grade scale locks with the first result it grades (`GRADE_SCALE_LOCKED`, one audit row); a bare score where the scheme has parts stays refused; the scheme screen says a locked scheme is replaced by a new version. Details: `docs/tasks/0048-scheme-points.md`, HANDOVER 6.26.
> - **Report-card PDFs draw every name and remark as written (task 0045, 2026-11-11):** built on `claude/octalve-pdf-unicode` (no migration; two new dependencies, `fontkit` and `bidi-js`). Text WinAnsi can write exactly is drawn as before (same bytes); any other text (Yoruba marks, Arabic, Cyrillic, Greek, the naira sign) is drawn with embedded Noto Sans / Noto Naskh Arabic subsets (`src/lib/pdf/fonts/`, SIL OFL), shaped by `fontkit`, ordered by `bidi-js`, searchable through a `ToUnicode` map; `next.config.ts` ships the fonts with the two PDF routes. A character neither font has is still `?` and counted. Never write a literal invisible character in source (use `\uXXXX`). Details: `docs/tasks/0045-pdf-unicode.md`, HANDOVER 6.23.
> - **The landing page component takes props (task 0044, 2026-11-11):** built on `claude/octalve-landing-props` (no migration; nothing visible changes in Octalve). `LandingPage` takes optional `copy`, `name`, `labels` (`ENGLISH_LABELS` by default), `lang`, `dir` and `switchTo`, and a card's icon is optional, so AlEemaan can draw a page about its school and a right-to-left Arabic page with the same component (still byte-identical in both products, with `ThemeToggle`, which takes optional `labels`). Details: `docs/tasks/0044-landing-props.md`, HANDOVER 6.22.
> - **Certificates on the public check page (task 0043, 2026-11-11):** built on `claude/octalve-certificate-verify` (no migration). `/verify/[code]` answers for a mark, a school's own certificate and a certificate of completion (`describe` in `src/lib/results/verified-view.ts`: genuine, withdrawn, does not match, nothing found, or "the check did not finish" when a lookup is limited), the QR and printed address on a certificate are `verifyLink` (`<site>/verify/<token>`, never an API path), and a browser that opens an old raw `/api/v1/verify…` address is sent to the page (`307`, relative `Location`, no attempt counted; scripts still get JSON). Details and the mutation check: `docs/tasks/0043-certificate-verify-page.md`, HANDOVER 6.21.
> - **The landing page (task 0041, 2026-11-10):** built on `claude/octalve-landing-page` (no migration). `/` shows a landing page to a signed-out visitor instead of redirecting to `/login` (a signed-in person still goes to `/dashboard`, a fresh Solo install to `/setup`, in that order). The words are `brand.landing` in `src/lib/brand.ts`, the page is the shared server component `src/components/landing/LandingPage.tsx` (AlEemaan's own landing page, a separate task, reuses it with its own words; `howRun` is optional). Only what the product does today; links to `/login` and `/verify` only (there is no sign-up page). Details and the mutation check: `docs/tasks/0041-landing-page.md`, HANDOVER 6.20.
> - **Undoing a promotion (task 0040, 2026-11-10):** built on `claude/octalve-undo-promotion` (**migration `20261126090000_promotion_undo`**, maintainer-run, after `20261125090000_report_remarks`). The school's administrator can take back a whole roll (a new append-only `PromotionReversal`; the roll is never edited): source places go back to ACTIVE, the new places become `CANCELLED`; refused, by pupil, when a new place was used or changed; the class can be rolled again. Details: `docs/HANDOVER.md` section 6.19, `docs/tasks/0040-undo-promotion.md`.
> - **Bulk mark import (task 0039, 2026-11-10):** built on `claude/octalve-mark-import` (no migration). Marks tab: download the sheet as a CSV file, fill it in, check it row by row, import it. All or nothing, through `recordStudentResults` in the same transaction (scheme rules, DRAFT-only, assignment, scheme lock); pupils by admission number among the pupils on the roll; audited without the marks. Details: `docs/HANDOVER.md` section 6.18, `docs/tasks/0039-mark-import.md`.
> - **PDF report cards and the public mark check (task 0038, 2026-11-10):** built on `claude/octalve-report-card-pdf` (no migration). A card, or a whole class (at most 100), downloads as a PDF by the card's own rules (gate, published-only for pupils and parents, remarks); audited. Also fixed: the card told people to check a mark at a raw `/api/v1/verify/<code>`; there is now a public page `/verify/[code]` and `/verify`, and full clickable links. Details: `docs/HANDOVER.md` section 6.17, `docs/tasks/0038-report-card-pdf.md`.
> - **The payment gate on report cards (task 0037, 2026-11-10):** built on `claude/octalve-report-card-gate` (no migration). Settings > Report cards: a school can hold a pupil's card from the pupil and parents while due school fees are owed (a ceiling switch `results.reportCardsOpen`, off-by-default hold; staff never held; a campus can hold, never release). Details: `docs/HANDOVER.md` section 6.16, `docs/tasks/0037-report-card-payment-gate.md`.
> - **Report remarks (task 0036, 2026-11-10):** built on `claude/octalve-report-remarks` (**migration `20261125090000_report_remarks`**, maintainer-run). The teacher's and the principal's remark on a report card (500 characters; the principal's the administrator's alone, the teacher's the administrator's or the teacher's of the pupil's arm; editable until the term's results are published). Also fixed: a pupil's card went empty when the term's results were locked. Details: `docs/HANDOVER.md` section 6.15, `docs/tasks/0036-report-remarks.md`.
> - **Streams (task 0035, 2026-11-10):** built on `claude/octalve-streams` (**migration `20261124090000_streams`**, maintainer-run). A class can carry a stream; a rolled pupil stays in their stream; when it cannot be worked out the roll asks for a class per pupil and refuses to guess. Details: `docs/HANDOVER.md` section 6.14, `docs/tasks/0035-streams.md`.
> - **A saved result is tied to the class's assessment scheme (task 0032, 2026-11-09):** built on `claude/octalve-result-scheme` (no migration). `recordStudentResults` accepts only the scheme's parts (the components, then the exam as a part out of `examMax`) and total, refuses with a sentence that says what the scheme has, and the first save locks the scheme; the Marks sheet answers `examMax` and `parts` (the exam mark could not be entered before). Details: `docs/HANDOVER.md` section 6.13, `docs/tasks/0032-result-scheme-tie.md`.
> - **Promotion and the Results screens (task 0031, 2026-11-09):** built on `claude/octalve-promotion` (the Promotion section of Academic setup: preview, overrides with reasons, a safe repeatable roll under a row lock, the history; and the page `/schools/[code]/results` with Marks, Review and Report cards; the report card now shows the class of its own period). Needs the migration `20261123090000_promotion`, run by the maintainer, never by an AI. Open: whether a campus administrator reaches Results, the final-term check as a refusal, and the items in section 8 of the task file. See `docs/HANDOVER.md` section 6.12.
> - **Programs and progress records (tasks 0027 P1 to P5 and 0030, 2026-11-09):** built on `claude/octalve-programs` (structure, people, staff roles and attendance, assessments, fees with manual payments, completion and certificates with the public check, and progress records with the Quran booklet template, the family view and the print sheet): tabs on a program's page, three levels of switches (school, campus, program), nine additive migrations. **The maintainer runs the migrations on the hosted databases, in order:** `20261114090000_tenant_settings_part_payment`, `20261115090000_standing`, `20261116090000_programs_structure`, `20261117090000_standing_participant_subject`, `20261117100000_program_people`, `20261118090000_program_attendance`, `20261119090000_program_assessments`, `20261120090000_program_fees`, `20261121090000_program_completion`, `20261122090000_progress_records`. Not built: the card gateway for program fees (and its webhook), translation while typing (R5: needs a provider and credentials), a guardian notice for a suspended child. The Arabic wording needs an Arabic reader. [`docs/HANDOVER.md`](docs/HANDOVER.md) section 6.11.
> - **Standing and the Finance page (tasks 0028 and 0029, 2026-11-08 and 2026-11-09):** suspension, expulsion and termination (rules, services, routes, the sign-in lift, the portal narrowing, the generic ceiling switch) and part payment "if allowed" are built; the standing screens, the Discipline switch, the Finance page and the refusal of an expelled pupil at sign-in (the maintainer's decision: the generic wrong-password sentence) are built on `claude/octalve-screens`. Migrations `20261114090000_tenant_settings_part_payment` and `20261115090000_standing` are the maintainer's to run. [`docs/HANDOVER.md`](docs/HANDOVER.md) sections 6.09, 6.10 and 6.11.
> - **The sidebar in sections (task 0026, 2026-11-03):** the desktop sidebar is in foldable sections (Administration, Learning), folds to a rail of icons with a round arrow on its edge, opens over the page while an icon is hovered, keeps the signed-in person pinned at its foot, and the phone More sheet has the same headings; the choices are cookies. Built, tested and merged into `dev` as PR #88 (`e5549fc`), no migration, nothing promoted. Record: `docs/tasks/0026-sidebar-sections.md` (what ran and what did not: section 7); AlEemaan's version is its task 0042.
> - **The Forms and question-bank screens (task 0025, 2026-11-03):** built, tested and merged into `dev` as PR #86 (staff Forms, a form's page, marking and the roll call, the pupil's My work, the guardian's My children, the public questionnaire page, question reports, printing and offer-back, a Video guide link); no migration, nothing promoted. What ran and what did not: `docs/tasks/0025-forms-screens.md` section 5; the state and the habits: `docs/HANDOVER.md` section 6.06.
> - **Primary Repository Handover:** [`docs/HANDOVER.md`](docs/HANDOVER.md) — **start at section 6** (current state and rules learned). Hand-offs go in this file, in each repository.
> - **Results approvers by scope (task 0020, ADR 0018, 2026-10-21):** the maintainer decided that approvers are assigned General (their whole campus), per section or per class in the school's settings, and see only what is assigned; [ADR 0018](docs/adr/0018-results-are-approved-by-assignment-generally-per-section-or-per-class.md) is on `dev` (PR #51, status Proposed: a person must accept it). Slice 1 (tables, migration `20261030090000_results_approval_scopes`, rules, list, members default) is MERGED as PR #54 (`4dd25a1`; the migration is for the maintainer to run first); slices 2 to 4 (settings API, settings screen, AlEemaan) are not started. **A failing test on `dev`** (chunked-body stall, since #47: the proxy's API matcher makes Next wait for the end of a request body) and the pushed work-in-progress branch `claude/fix-own-body-reader` (shared body reader) are in `HANDOVER.md` section 6 "Start here". Task file: [`docs/tasks/0021-proxy-api-matcher-and-shared-body-reader.md`](docs/tasks/0021-proxy-api-matcher-and-shared-body-reader.md). See [`docs/tasks/0020-results-approver-scopes.md`](docs/tasks/0020-results-approver-scopes.md) and `HANDOVER.md` section 6.0.
> - **Taking over?** [`docs/HANDOVER.md`](docs/HANDOVER.md) section 6 "Start here" (state, what is waiting on the maintainer, what to do next, in order) and section 7 (who may do what, the habits, how to run the tests on this shared machine, the clean-up checklist, where the private notes live).
> - **A request that cannot be valid is a 4xx, and two tests that failed only under load (task 0019, 2026-10-21):** merged into `dev` as PRs #47, #48 and #49 (a NUL character in a path, query string or JSON body, and broken percent-encoding in a path, are refused before any handler instead of answering a 500; the email-change timing check and the account-menu e2e test no longer fail under load); not promoted to `master`/`prod`; no migration — see [`docs/tasks/0019-a-request-that-cannot-be-valid-is-a-4xx.md`](docs/tasks/0019-a-request-that-cannot-be-valid-is-a-4xx.md) and `HANDOVER.md` section 6.1.
> - **Teacher assignments and certificates (task 0018, 2026-10-20):** merged into `dev` as PRs #45 and #46 (a teacher records and lists results only for the arms they are assigned to; certificates are verified by a token, numbered per school, and listed, issued and revoked by role and campus); not promoted to `master`/`prod`. **PR #46 ships a migration (`20261029090000_certificate_verification_token`) that the maintainer runs on the hosted database BEFORE the code is deployed there.** See [`docs/tasks/0018-teacher-assignments-for-results-and-certificate-verification.md`](docs/tasks/0018-teacher-assignments-for-results-and-certificate-verification.md) and `HANDOVER.md` section 6.2.
> - **Review fixes (task 0017, 2026-10-20):** merged into `dev` as PRs #36 to #43 (access, atomic writes, request bodies, source characters); not promoted to `master`/`prod`; the full suite on the merged `dev` has been run (2159 passed, 23 skipped, 2 failed; the two failures are repaired in task 0019) — see [`docs/tasks/0017-review-fixes-access-atomicity-and-request-bodies.md`](docs/tasks/0017-review-fixes-access-atomicity-and-request-bodies.md) and `HANDOVER.md` section 6.3. The rules they add are listed there.
> - **Operations & Admissions Architecture Blueprint:** [`docs/tasks/0016-phase-4-operations-and-admissions-blueprint.md`](docs/tasks/0016-phase-4-operations-and-admissions-blueprint.md) — Specifications for Extended HR/Payroll, Library, Transport, Inventory, NEMIS, and Admissions CRM.
> - **Retired:** `/home/rojitech/Desktop/CODEC/out/HANDOFF-FOR-NEXT-AI.md` is history only (the maintainer retired it on 2026-10-19). Do not read it for state and do not add to it.
> - **Tasks Register:** [`/home/rojitech/Desktop/CODEC/out/tasks.md`](/home/rojitech/Desktop/CODEC/out/tasks.md).

This file exists so a fresh AI session with access to this repo (and its sibling, AlEemaan) can get
productive in minutes, not hours. Read this whole file before touching code. It tells you what to
read next, in what order, which files are living documents you must keep current, and which are
stable references you can trust without re-verifying. `@AGENTS.md` above is Next.js's own
auto-generated framework-version notice — unrelated to this file, don't edit it, `next dev` rewrites
it.

## What this project actually is

Octalve Edu is a school-management platform meant to serve many different schools — **multi-tenant**
by design, with two deployment modes: **Solo** (one school, self-hosted, `DEPLOYMENT_MODE=solo`) and
**SaaS** (many schools' data in one shared database, isolated via Postgres Row-Level Security keyed
on a verified tenant ID). Both modes share the exact same schema and code paths — Solo just
short-circuits the tenant-picker UI, it does not skip the isolation machinery. Do not add anything
here that assumes there's only ever one school; that's the sibling project's job.

The canonical requirements document is `docs/PRD.md` (14 sections, synced from a Claude Doc) —
**read this before making any product-scope decision.** It includes a Security & Compliance Audit
tab cross-checked against a second independently-produced audit; findings from that audit are cited
inline throughout `domain-implementation-plan.md` as `(Audit #N)` — when you see that citation, the
decision it's attached to is not optional/aesthetic, it's closing a specific, numbered security
finding.

## The sibling project: AlEemaan — read this section, it matters

`/home/rojitech/Desktop/CODEC/NextJS/AlEemaan` is a separate but deliberately parallel project: same
stack (Next.js 16, TypeScript, Prisma 6.19.3/Postgres, hand-rolled auth against database sessions),
same architect, built alongside this one — but **single-tenant** (exactly one real school, no RLS,
no `Tenant`/`Campus` concept — `Branch` instead) where this project is multi-tenant. The two share
design decisions on purpose. As of 2026-09-30:

- **This project's auth plan (`domain-implementation-plan.md` §0.5.1–0.5.3) is canonical for both
  projects.** AlEemaan's own auth was fully rebuilt against it and is further ahead in one sense
  (actually built and verified live) while this project is further ahead in another (the design
  itself went through a deeper two-AI security review and has more hardening specified — session
  token hashing, RLS role setup, MFA pending-state flow, layered rate limiting — see
  `docs/auth-review-2026-09-29.md` for the full record). **When this project's §0.5.1 actually gets
  built, cross-check AlEemaan's `src/lib/auth/{session,password,rate-limit}.ts` first** — it's the
  working, verified reference implementation of the shared mechanism (hand-rolled login/logout
  against hashed database-session tokens); adapt it for `TenantMembership`/`Campus`, don't
  reinvent it.
- A security finding in one project's auth almost certainly applies to the other's.
- **Before starting any auth or schema work here, check whether AlEemaan's own
  `docs/development-history/domain-implementation-plan.md` has moved ahead of this one** (or vice
  versa) on a shared topic.

Two more repos show up in comments/history but are **not siblings to keep in sync with** — they're
one-off pattern sources, referenced once for a specific technique and then done:
- `/home/rojitech/Desktop/CODEC/NextJS/proplity` — source of the first-run setup-wizard pattern and
  the atomic-conditional-update bootstrap race-guard (§0.5.0, already built here). Also has its own
  real auth implementation, reviewed in detail 2026-09-30
  (`proplity/docs/auth-review-2026-09-30.md`) — worth reading for what a JWT+refresh-token
  architecture gets right (timing-safe compare, reuse-detection/rotation) and wrong (a real
  logout-doesn't-revoke bug), but **do not port its JWT+refresh model here** — database sessions were
  a deliberate, audit-driven choice (Audit #23), not an oversight.
- `/home/rojitech/Desktop/CODEC/OCTALVE/ims` — source of the multi-file Prisma schema convention
  (`prisma/schema/*.prisma` instead of one `schema.prisma`, already adopted here) and the `forTenant()`
  Prisma-extension pattern this project's §0.5.2 is built from.
- `/home/rojitech/Desktop/CODEC/NextJS/TheNiche` — source of the mobile bottom-tab-bar dashboard
  pattern used in AlEemaan's design artifact; not yet relevant to this project's own frontend.

## Read in this order, first session

1. **This file.**
2. **`/home/rojitech/Desktop/CODEC/out/tasks.md`** — the maintainer's single task tracker for both repos (outside the repos, so it is not in git). **Check that it exists and read it at the start of every session**: it says what is done, in progress, blocked, and what the maintainer has decided. If the file does not exist, **create it first** (a legend `[x] done · [~] in progress · [ ] to do · [!] blocked / needs the maintainer`, the rules in force, then one section per repo) and fill it from the progress tracker, rather than working without one. Then continue from it.
3. **`docs/development-history/octalve_edu_progress.md`** — the single source of truth for "what's
   actually built right now," checked against the real repo. Has a "What's real vs. what's
   designed-but-unbuilt" section specifically to prevent treating a written-down decision as done —
   read that section literally, it's not decoration.
4. **`docs/development-history/domain-implementation-plan.md`** — the step-by-step build plan, ~2300
   lines. Long, but organized by phase — find the current phase (check the progress tracker's "Next
   action" first) and read that section, don't read linearly front to back unless you're new to the
   whole plan.
5. **`docs/PRD.md`** — requirements + architecture decisions with reasoning. Read the sections
   relevant to what you're building; §7 (tenant trust boundary, API conventions) is referenced
   constantly elsewhere and worth reading in full early.
6. **`prisma/schema/*.prisma`** — the actual current data model. This is ground truth; if a doc and
   the schema disagree, the schema is right and the doc is stale (fix the doc).
7. **`docs/development-history/phases/*.md`** — one completion record per finished phase.
8. **`docs/auth-review-2026-09-29.md`** — before touching anything auth-related. Contains the
   adjudicated findings from a two-AI security cross-review; several plan sections cite it directly.
   Then **`docs/auth-review-2026-09-30-verification.md`** — what happened when the design was built and
   executed: the status of each finding (P0 #4, the `__Host-` cookie, is closed — verified in real
   Chromium over TLS) and the six new classes of defect the running suite found.

## Files that change constantly — update these every session that changes anything real

- **`/home/rojitech/Desktop/CODEC/out/tasks.md`** — the single task tracker for Octalve Edu *and* AlEemaan. Update it as work moves, not at the end: mark `[~]` when you start a task, `[x]` when it is done *and verified*, `[!]` when you are blocked on the maintainer; add every new task, open question and deferred item the moment it appears; record real numbers (tests passed/failed/not run), branch names and PR links. Never mark something done that was not run. Before a context compaction or hand-off, make sure it holds everything the next session needs.
- **`docs/development-history/octalve_edu_progress.md`** — update its "Last Updated" date, the
  Overall Status Summary, and "Next action" after *any* real change. This is the first file any
  future session reads.
- **`docs/development-history/domain-implementation-plan.md`** — add to it *before* writing code for
  a new phase; correct it in place with an explicit note when implementation reveals the design was
  wrong (the §0.5.1 heads-up about Auth.js's Credentials+database-session incompatibility, later
  fully rewritten in the second hardening pass, is the pattern to follow — don't silently edit past
  decisions without saying what changed and why).
- **`prisma/schema/*.prisma`** — grows one file per domain area as phases are built (`sis.prisma`,
  `finance.prisma`, `comms.prisma`, `lms.prisma` are already named in Phase 1 onward's sketches).
- **`docs/pages/`, `docs/components/`, `docs/functions/`** — the **code catalogs**: every tracked file under `src/` has exactly one row (pages: Route/File/Description; components and `lib/`: File/Description per folder; the API routes are catalogued inside `functions/`: Method/Route/File/Who/Description). Each folder's `index.md` says how it is laid out. A file added, renamed or deleted gets its row added, changed or removed in the same change.

## Files that are stable reference — read once, trust, don't expect them to move

- `docs/issues/README.md` — the **issues register** (known and suspected problems by severity and type, with an evidence level and a taxonomy of issue kinds). Add an issue the moment one is suspected, update it as it moves, link it from the task that fixes it; see its "How this register is used".
- `docs/adr/` — short ADRs (one per decision someone might reverse by mistake); read the index before changing RLS, locks, permissions, deactivation or migrations. Rules are in its README: never edit an accepted decision, supersede it.
- `docs/PRD.md` — changes only when the canonical Claude Doc is re-synced; treat as authoritative
  between syncs.
- `docs/branches-and-environments.md` — the `dev`/`main`/`prod` git convention. Note it documents the
  *intended* convention honestly alongside what actually exists yet — check its own text for which
  parts are aspirational.
- `docs/development-history/phases/*.md` — append-only history, never edited after being written.
- `docs/auth-review-2026-09-29.md` — a dated snapshot of a specific review; if you do further auth
  work and find new issues, add a new dated file rather than editing this one, same convention as the
  phase docs.

## Working rules in this repo (follow these without being asked)

**Task tracking (applies to every session, in both repos).** All tasks are organized inside `/home/rojitech/Desktop/CODEC/out/tasks/` (and mirrored in repo `out/tasks/`):
- `current-tasks.md` contains the active sequential register and execution queue.
- Every individual task file is named with a 4-digit sequential prefix: `NNNN-<kebab-name>.md` (e.g. `0001-phase-1-2-people-and-enrolment.md`), based on `template.md`.
- How to tick: change `[ ]` to `[x]`. The table shows the characters, not a clickable box.
- Always record start and end date and time in UTC (`YYYY-MM-DD HH:MM:SS UTC`).
- Update tasks as work starts, finishes, blocks or appears — it is the maintainer's view of progress, separate from in-repo progress trackers.

1. **Design before code.** Extend the relevant phase section in `domain-implementation-plan.md`
   first. This phase (0.5) exists specifically because the security audit found two *architectural*
   Critical findings (tenant-trust boundary, session revocability) that nothing in Phase 1 onward is
   safe to build on top of until closed — this isn't a generic best-practice, it's the literal reason
   this phase is sequenced first and separately from feature work.
2. **Verify live, not just "it compiles."** Phase 0 and 0.5.0 were both verified against a real local
   Postgres (`docker compose up -d`, port 5433) with actual requests, not just a clean build. Truncate
   test data afterward so the dev DB starts clean for the next session.
3. **The RLS verification bar is explicit and higher than usual**: "the code compiles" is *not*
   sufficient evidence Phase 0.5.2/0.5.3 are done — a negative-test suite (wrong tenant in the URL, no
   membership, session revoked mid-request) must actually fail closed, run as the **`app_user`** role,
   not the migration-owner role (RLS policies are silently inert against an owner/BYPASSRLS
   connection — a test that runs as the owner can pass while protecting nothing).
4. **Always update docs in the same pass as the code change.**
5. **Cite reasoning, not just conclusions** — `(PRD §N)` / `(Audit #N)` citations throughout the plan
   doc exist so a decision never has to be re-derived or re-justified from scratch.
6. **Multi-file Prisma schema** (`prisma/schema/*.prisma`, `prisma.config.ts` points the CLI at the
   folder) — add new files per domain area, don't grow one file indefinitely.
7. **Tests ship with the change, and a security test must be seen to fail.** Every security-relevant
   assertion in `tests/` was mutation-checked: inject the bug it claims to catch, confirm the suite goes
   red, restore. Do the same for any new one — a test that has never failed has not been shown to test
   anything. Drive UI changes in a real browser and read the screenshots; the verification pass for 0.5.1
   found ten defects (lost keyboard focus, a password leaking into the URL on a no-JS submit, bcrypt's
   silent 72-byte truncation, low contrast, …) that reading the code had not.
8. **UI is tokens, not colours.** Components name semantic tokens (`bg-surface`, `text-fg-muted`,
   `border-line`, `bg-brand-strong`, `text-brand-fg`, …) and never palette classes (`slate-400`,
   `indigo-600`). Exactly two files are brand-specific — `src/app/brand.css` (colours) and
   `src/lib/brand.ts` (words) — and everything in `src/components/ui` and `src/components/auth` stays
   **code-identical with AlEemaan's** (`drift.py`-style normalised comparison; a difference needs a
   reason in the plan doc). Light/dark is a `theme` cookie read on the server (`<html data-theme>`), not
   an inline script — the nonce-based CSP (plan §0.5.B) depends on there being none. New UI must pass
   axe in **both** themes, be ≥ 44 px on phones, and be added to `responsive-and-a11y.spec.ts`. Design
   and numbers: plan §0.5.A; work log: `docs/development-history/phases/phase-0.5.A-design-language.md`.
   **Porting to/from AlEemaan: product-specific constants are not shared** — the cookie names in
   `session.ts`, the brand files, the membership model's name. Copying a "shared" file wholesale once
   carried this repo's cookie name into AlEemaan (58 tests failed at once — on its live school it would have
   signed everyone out), and the normalised drift comparison had hidden it. After a port, read the *raw* diff.
9. **A campus administrator acts on their own campus only; a platform administrator reads no school's data (ADR 0016).**
   `CAMPUS_ADMIN` is a role value with a campus required. `withAuth({ roles })` only says "a role was listed", so every route that lets a campus
   administrator write calls a helper from `lib/auth/campus-scope.ts` (or the rule lives in the service: members, invitations, invoices, announcements)
   — another campus or an unknown id is the same 404, a school-wide row is a 403, a new row defaults to their campus — and
   `tests/unit/route-role-guard.spec.ts` fails a route that forgets. The helpers answer 403 to any non-administrating role, so routes shared with
   teachers call them only when `role === "CAMPUS_ADMIN"`. School-only (never list `CAMPUS_ADMIN`): settings, campuses, fee structures, discounts,
   invoice generation, subjects, grade scales, assessment schemes, results. The platform surface (`/api/v1/platform/*`, `lib/platform/`) goes only
   through the `platform_*` definer functions, needs two-step verification and the password again for every change, and has **no RLS bypass and no
   "act as a school" mode**; `pnpm platform-admin:make` is the only way to make one. A migration that makes an append-only table REVOKEs the
   rights itself and adds the table to the list in `app_grant_runtime_privileges()` (task 0105), which gives every right first and takes these back.
   **The one exception to "no act as a school" is a support view the SCHOOL grants (ADR 0017):** read-only, time-limited, limited to areas
   (settings, academics, people, attendance, results — never finance), recorded in both audit logs. Every school GET route declares
   `area: "…"` in its `withAuth` options or is on the out-of-reach list with a reason in `tests/unit/route-area-guard.spec.ts`; a route with no
   area is unreachable from a support view; a state-changing handler never declares one. New school pages call `requireTenantPage(code, area)`.

## Current state, as of 2026-10-06 (verify against `octalve_edu_progress.md` — it may have moved since)

- Phase 0 (scaffold) and Phase 0.5.0 (setup wizard, Solo-only) are done and verified live.
- **Phase 0.5.1 (auth) is BUILT, VERIFIED AND MERGED** — it started on branch `claude/auth-0.5.1-port` of the
  maintainer's fork `roji-tech/octalve-edu-fork` (the Claude GitHub App isn't installed on `octalve-core`, so work
  reaches `master` by the maintainer's PR; the maintainer merges, and both masters are kept identical). The design went through a full two-AI security review
  (`docs/auth-review-2026-09-29.md`) and a second hardening pass, and was built by porting
  **AlEemaan's already-verified implementation** (a spike into adopting Better Auth instead was run and
  rejected — see "Known open items," resolved, below), with the deliberate divergences recorded in the
  plan doc's §0.5.1 "Build design for the port". **Read `docs/development-history/phases/phase-0.5.1-auth.md`
  first** — it is the work log, the list of defects the verification found, and the mutation-testing
  record. Shared file/function names with AlEemaan are intentional (table in the plan doc); keep them in
  sync.
- **There is a real test suite: `pnpm test`** (build + Playwright: unit, integration, API, browser at
  desktop and phone sizes, axe accessibility, and a real-HTTPS cookie run). Read `tests/README.md`
  before changing anything under `src/lib/auth`, `src/app/api/v1/auth`, `/login`, `/dashboard` or
  `/setup`, and run it before opening a PR. It needs a Postgres (`docker compose up -d db`), Chromium
  (`pnpm exec playwright install chromium`) and `openssl`.
- **Phase 0.5.A (shared UI design language) is BUILT AND VERIFIED, stacked on the auth branch**: branch
  `claude/design-tokens-theme` of the same fork (based on `claude/auth-0.5.1-port` — merge that first).
  Design-artifact colours and layout as semantic tokens with an Octalve-indigo brand, a server-rendered
  light/dark theme, the re-skinned shared components, and a *real* "Keep me signed in" (unchecked →
  session cookie + 12-hour server cap; ticked → the 30 d / 90 d policy, 7 d for admins). AlEemaan has the
  same, in its own green, plus the admin shell. Still to come in this series, each designed in the plan
  first: **0.5.B** nonce-based CSP, **0.5.C** password reset/change, **0.5.D** TOTP MFA.
- **Phase 0.5.3 (shared API infrastructure) is BUILT AND VERIFIED** — same branch. **Rules that follow:** (1) new routes use `ok`/`fail`, `parseOffsetPagination` /
  `parseCursorPagination` and `validate({ body, query }, …)` *inside* `withAuth` — a bad parameter is a **400 naming the field**, never clamped, never first-wins;
  unknown body keys are stripped, never passed on; (2) `X-Forwarded-Host` is **never** trusted unless `TRUST_FORWARDED_HOST=true` (set only behind a proxy that
  overwrites it); CSRF also refuses `Sec-Fetch-Site: cross-site|same-site`; (3) rate limits go through `reserveAttempt`/`refundAttempt`/`checkRateLimit` — the
  store (`memory` | `redis`) is a deployment choice; **more than one instance needs `RATE_LIMIT_STORE=redis`**; Redis down degrades to memory, never to "no limit";
  (4) never put an `await` inside the memory store's `reserve` (the atomicity argument); (5) a new password is checked with `checkNewPasswordOnServer` (shape, then
  breach, fail-open); (6) audit sign-in events carry a device *kind*, never an IP or a raw user agent. Test prerequisite: `redis-server` on `PATH`. Record:
  `docs/development-history/phases/phase-0.5.3-api-infrastructure.md`.
- **Phase 0.5.2 (tenant trust boundary — application layer AND row-level security) is BUILT AND VERIFIED** — branches `claude/tenant-trust-boundary` (app layer, 0.5.3)
  and `claude/tenant-rls` (the database half). **Rules that follow:** (1) the URL's `[code]` is a lookup key — every school route is
  `withAuth(…, { tenant: true })` and every school page `requireTenantPage(code)`; **never read a school's data from a code, an id in the
  URL or the body**; (2) data is reached only through `auth.tenant.run` / `forTenant(VerifiedTenantId)` — ESLint forbids the raw `prisma`
  client and `trustedTenantId` under `src/app/(app)/schools/**` and `src/app/api/v1/schools/**`; (3) **queries inside the tenant context still
  name the tenant** (`where: { tenantId }`): RLS is the net under the code, not a reason to write unscoped queries; (4) "no such school",
  "malformed", "not a member" and "role not allowed" are **one 403 body**; (5) `roles` is checked against the role **in that school**,
  never any membership; (6) `DEPLOYMENT_MODE=solo` asserts exactly one tenant and fails closed (500); multi-school tests use the **SaaS-mode
  server** and clean up their schools; (7) new tenant routes need no new test to be guarded — the file-system-discovered route test hits them
  cross-tenant. **RLS rules:** (8) the app connects as **`app_user`** (`DATABASE_URL`), never the table owner — `DIRECT_URL` is the migrator and is for `prisma migrate` only; create the
  role with the docker init script or **`pnpm db:roles`**; (9) **every table with a `tenantId` ships, in the SAME migration that creates it,
  `ENABLE` + `FORCE ROW LEVEL SECURITY` and a policy with BOTH `USING` and `WITH CHECK` on `"tenantId" = app_tenant_id()`** — the catalog guard in `tests/integration/rls.spec.ts` fails the build otherwise
  (and you must add the table to its expected list); a table with **no** `tenantId` must be added to the reviewed identity-table list *on purpose*; a table that must be append-only gets no
  UPDATE/DELETE policy, a `REVOKE UPDATE, DELETE, TRUNCATE` in that migration **and** a place in the list of `app_grant_runtime_privileges()` (replace the function in the same migration; `tests/integration/runtime-privileges.spec.ts` names a table that is missing); (10) the **test admin must bypass RLS** and fixtures go through `db`, never the runtime role — a negative test run as
  the owner passes vacuously; (11) a bypassing role in production is refused by `assertRlsEnforced()` (set `ALLOW_RLS_BYPASS=true` only knowingly) — **never memoise a failure**. Records:
  `docs/development-history/phases/phase-0.5.2-tenant-boundary.md`; map: `docs/development-history/roadmap-breakdown.md`. **Next:** Phase 1 (academic structure, designed first — see the plan).
- **The app shell (0.5.2-H) is BUILT AND VERIFIED** — branch `claude/app-shell-users` (stacked on `claude/tenant-rls`). **Rules that follow:** (1) every signed-in page lives in `src/app/(app)/` (no URL change) and renders
  inside `AppShell`; the layout only **displays** — **each page still guards itself** (`requirePageSession()` / `requireTenantPage(code)`, both `cache`d per request), because a layout is not re-rendered on client navigation;
  (2) the shell learns "which school is this path in" from the person's **own** memberships (`schoolFromPath`, `ShellProvider`) — display only; a path naming a school they are not in matches nothing; (3) navigation is
  **data** (`navFor(school)` in `components/shell/nav.ts`) — sidebar, tab bar and sheet derive from it; an entry whose page is not built has `href: null` and renders as visible "Soon" text, **never a link to nothing**;
  role-hiding is a courtesy, the page and API decide; (4) a new disclosure uses `useDisclosure`; (5) in tests, `getByText` also matches the closed phone `<dialog>` — scope to `main`/`header`/a named group, and test an
  outside-click handler by clicking **inert** space (a focusable ancestor's blur path masks it). Record: `docs/development-history/phases/phase-0.5.2H-app-shell.md`.
- **Phase 1.0 (foundations) is BUILT** — branch `claude/phase-1-0-1-1`; record `docs/development-history/phases/phase-1.0-foundations.md`; **full gate and mutation pass pending** (the maintainer deferred all mutation passes to the end of Phase 2). **Rules that follow:**
  (1) **every school has exactly one `SchoolSettings` row, made by the database** (trigger on `Tenant`) — never insert one from application code, and read it only through `getSchoolSettings(tx, id)`, which throws when it is missing (never a fallback default);
  (2) **permissions are checked with `withAuth({ tenant: true, permissions: [...] })`**, never by reading `auth.tenant.permissions` in a handler: the rule is `lib/auth/authorize.ts` (role OR permission; an ADMIN implies every permission **for the `permissions` option only** — never for `roles`);
  (3) permissions live on the **membership in that school** and are read on every request — a grant takes effect on the next request, a deactivated member holds none; (4) **only an ADMIN of the school may grant or revoke them, and that power is never delegable** (not even by `CAN_MANAGE_USERS`);
  (5) permissions exist only on `TEACHING_STAFF` / `NON_TEACHING_STAFF` — a CHECK constraint says so; a role change to anything else must clear them **in the same transaction**; (6) `Tenant.schoolType` defaults to K12 and decides the kind of academic period — read it, don't assume K12;
  (7) a new tenant-scoped table is added to the catalog guard's expected list in `tests/integration/rls.spec.ts` (that friction is on purpose). Gate for every change: `pnpm typecheck` → `pnpm lint` → `pnpm format:check` → `pnpm build` → tests.
- **Phase 1.1 (academic structure) is BUILT** — branch `claude/phase-1-0-1-1`; record `docs/development-history/phases/phase-1.1-academic-structure.md`; **mutation pass pending** (end of Phase 2). **Rules that follow:**
  (1) **a refusal that can follow a write must roll back** — never `return refuse(...)` after the first write in a `tenant.run` (it commits); check before writing, or use `refuseAndRollBack` inside `rollingBack(...)` (`lib/academics/sessions.ts`);
  (2) every academic row names its school and points at its parents by **composite FK `(tenantId, parentId)`**; create parents then `createMany` children (Prisma cannot nest a composite tenant key); (3) **one writer per scope**: take the scope's `pg_advisory_xact_lock` before any check-then-write, and let a **conditional `updateMany` row count** decide transitions;
  (4) **nothing academic is deleted** — archive (partial unique indexes over non-archived rows let a name be reused); the only deletes are `SubjectOffering`, an unlocked scheme's components and a scale's bands; (5) a **locked** scheme/scale (a result references it — Phase 1.4 calls `lockScheme`/`lockScale`) is immutable **in the database**; a change is `new-version`, which archives the predecessor and links `supersedesId`;
  (6) marks and score bands are compared as **integers of hundredths** (`toHundredths`) — never floats; a grade is `gradeFor(bands, score)` only; the period kind comes from `Tenant.schoolType`, never from the client; (7) reads are ADMIN + staff (staff see school-wide rows and their own campus's), writes ADMIN only; an unknown, foreign or other-campus id is the **same 404**;
  (8) the "Academic setup" dialogs stay mounted after closing (`useDialog`) so focus returns to the opener; remount on the next open. API and browser tests run the **production build** — `pnpm build` after changing a route or screen. Gate: `pnpm typecheck` → `pnpm lint` → `pnpm format:check` → `pnpm build` → tests.
- **Closing a session takes time (added to the Phase 1.1 branch 2026-10-07; ADR 0008).** Rules: (1) `close` only **schedules** (`closeAt` = now + 24 h, or + 1 min with the administrator's own password); until then the session is fully `ACTIVE`; (2) **always read a session's status through `effectiveStatus`** (or `SessionView.status`, which uses it) — never trust `row.status === "ACTIVE"` for a session that may be past its `closeAt`; every session read/write goes through `findVisible`, which first runs `settleDueClosings`; (3) the password proof is `proveOwnPassword` (`lib/auth/reauth.ts`, 5 failures per account, success refunded, never logged) — use it for any new "are you sure it is you" action; (4) a closed session reopens only with a typed reason and only if nothing else in its scope is active; the reopen path uses the rollback helpers (rule 1 of Phase 1.1); (5) `activate … closeCurrent` needs the password. Mutation pass pending.
- **Phase 1.2 (people and enrolment) is BUILT** — branch `claude/phase-1-2-people` (stacked on `claude/phase-1-0-1-1`); record `docs/development-history/phases/phase-1.2-people.md`; **mutation pass pending** (end of Phase 2). **Rules that follow:**
  (1) people are **read** by administrators and staff (campus-scoped) and **written by administrators only**; students and parents get the same 403 as a stranger; unknown, foreign and other-campus ids answer one 404; (2) **enrolment is per session** (unique student+session); capacity is shown, never enforced; withdrawing needs a typed reason; (3) admission numbers are generated by `UPDATE … RETURNING` on `AdmissionCounter` **in the insert's transaction** (a failed insert burns none); (4) guardian links are created only by an administrator, `APPROVED`; **no parent-facing read may skip `status = 'APPROVED'`**; (5) a staff record's account must be a member of the same school (composite FK); linking is a conditional `WHERE userId IS NULL`; an invitation carrying `staffRecordId` links on acceptance **in the same transaction**;
  (6) CSV import is **all or nothing** in one transaction under the school's lock; a dry run is the same code followed by a rollback; the confirm step re-validates; names are looked up by name inside the school; export uses the import's columns, neutralises `= + - @ tab CR` cells, is capped, audited, administrators only; (7) **the audit log holds ids and field names for people, never a date of birth, phone or email value**; (8) `Tenant.schoolType` comes from the server setting `DEFAULT_SCHOOL_TYPE` — the browser never sends it and a school's administrator cannot change it; (9) **every `useDialog` dialog is keyed by its name plus `n`** (`key={`archiving-${archiving.n}`}`) — a bare `n` collides with the next dialog's and leaves the first open; (10) a route that needs more than the 1 MiB body takes `maxBodyBytes` in `validate()`, the default stays global; (11) the default Next 404 page violates the CSP — keep `src/app/(app)/not-found.tsx`.
- **Phase 0.5.4 (Users pages and invitations) is BUILT AND VERIFIED** — branch `claude/app-shell-users`. A school's administrator lists members, invites by email, changes
  role/campus, deactivates and reactivates; an invitee accepts at `/accept-invite`. **Rules that follow:** (1) an invitation token is 256-bit, travels in the URL **fragment**, and only
  its SHA-256 is stored; the page **never acts on arrival** (scanners open links) — the person clicks; (2) **single use is a conditional `updateMany` whose row count decides** (a read then a
  write lets two clicks both win); (3) the unauthenticated accept path reaches its one row through `forInvitation(hash)` (`app_invitation_hash()`, read-only RLS) — never widen it to a
  `tenantId` lookup by email; (4) an existing account is attached to a school **only by its owner** (signed in as themselves) — an administrator can never set someone else's password or
  attach an account for them; (5) the **last active ADMIN of a school can be neither deactivated nor demoted** (guarded with `SELECT … FOR UPDATE` on the school's admin rows), and nobody can
  change, deactivate or reactivate **themselves** (`SELF`) — only an ADMIN of that school may use any of these routes; (6) one live invitation per (school, address): inviting is serialised by an advisory
  lock on the pair and a partial unique index is the guarantee — re-inviting revokes the earlier open one (audited), and an address that is already a member (active or deactivated) is refused with
  its own reason; (7) search terms go through `escapeLike()`
  (a `%` or `_` is a character, not a wildcard); lists are paginated with the shared helpers; (8) deactivation revokes the person's sessions **in the same transaction** and keeps
  their history; (9) no audit row carries a token, a hash or a password — every write is audited in the same transaction as the change. Test notes: `tests/support/outbox.ts` **throws** on a corrupt outbox (it used to return "no mail") and
  the setup project empties it each run; a parallel mutation runner lives in `docs/development-history/handoff/tools/`. Record: `docs/development-history/phases/phase-0.5.4-users-invitations.md`.
- **Phase 0.5.E (account self-service) is BUILT AND VERIFIED** — branch `claude/account-self-service`, stacked on the
  dev-inbox branch. A signed-in person can edit their name, change their email (confirmed by a link to the **new**
  address) and see / end the places they are signed in. **Rules that follow:** (1) the change-email request gives the
  **same answer whatever the address is** (status, body, headers, timing) — the lookup, the token and every mail run in
  `after()`, and an address that already has an account gets a notice instead of a link; (2) confirming an email change is
  **one transaction** that sets the address *and* deletes every session, password-reset link, sign-in challenge and other
  change request of that person — if you add another credential-like table keyed by user, it goes in that transaction;
  (3) a page opened from an emailed link **must not act on arrival** (scanners open links) — the person clicks; (4) read a
  one-time token from the URL fragment with `useFragmentToken()` (it copes with a second link opened in the same tab) —
  don't re-implement it; (5) a session id that isn't the caller's answers **exactly like one that doesn't exist**, and no
  IP address is stored for sessions — don't add one without a design; (6) names go through `checkName()` (no control or
  bidi-override characters; ZWJ allowed); (7) the per-account request limit counts only *verified* requests — keep guess
  limits and volume limits separate. *Invite & activate* and deactivation wait for the Users pages. Record:
  `docs/development-history/phases/phase-0.5.E-account-self-service.md`.
- **Phase 0.5.F (dev email inbox) is BUILT AND VERIFIED** — branch `claude/dev-email-inbox`, stacked on the
  TOTP branch. A fourth email transport, `inbox`, keeps the last 50 messages in process memory and an in-app
  widget (bottom-right launcher, unread badge, text bodies, clickable links) shows them — so reset links and
  security notices are readable locally and on a staging deploy with no mail provider. **Rules that follow:**
  (1) **`devToolsAccess()` in `lib/dev-tools.ts` is the only decision** about whether any dev affordance exists
  (`off` | `open` | `{token}`) — never test `NODE_ENV` or `VERCEL_ENV` yourself, and never mount, route or run a dev
  tool without it; production is *never* on, a mistyped `APP_ENV` is production, staging needs `DEV_TOOLS=true`
  **and** `DEV_TOOLS_TOKEN`; (2) message bodies are rendered as **text**, never HTML; (3) `EMAIL_TRANSPORT=inbox`
  where the tools are off must fail loudly, and the log line never carries the body; (4) the inbox is per process —
  do not rely on it across serverless instances. Env: `APP_ENV`, `DEV_TOOLS`, `DEV_TOOLS_TOKEN`. The Paystack half
  of the maintainer's guide waits for Finance (plan §0.5.F says what must change in it first). Record:
  `docs/development-history/phases/phase-0.5.F-dev-email-inbox.md`.
- **Phase 0.5.D (TOTP two-step verification) is BUILT AND VERIFIED** — branch `claude/totp-mfa`, stacked on the
  password-reset branch. Password → (if the account has an *active* second factor) a short-lived, attempt-limited
  **challenge and no session** → `POST /api/v1/auth/login/mfa` with a code or a recovery code → session. TOTP is
  our own RFC 6238 (`lib/auth/mfa/`), secrets AES-256-GCM-encrypted under `MFA_ENCRYPTION_KEY` (required — no key,
  no MFA; **never add a development fallback key**), recovery codes keyed-hashed. **Rules that follow:** (1) a
  session from a sign-in is created in **`completeSignIn()` only**; (2) every "use it once" rule (a TOTP step, a
  recovery code, a challenge, a confirmation) is a **conditional UPDATE whose row count decides**, never a read
  then a write; (3) `lib/auth/mfa/codes.ts` is imported by client components — keep it free of `node:crypto`;
  (4) the enrolment secret lives in component state only, and the QR is drawn in the browser, never by an online
  service; (5) a password reset/change kills pending challenges but a reset **never** turns MFA off. Lost both
  factors: `pnpm mfa:reset -- <email>`. Record: `docs/development-history/phases/phase-0.5.D-totp-mfa.md`;
  next: 0.5.E (self-service built — see above; invite/deactivate wait for the Users pages), then the §0.5.2 work.
- **Phase 0.5.C (password reset and change) is BUILT AND VERIFIED** — branch `claude/password-reset`, stacked on
  the CSP branch. Forgot → emailed single-use link (token in the URL *fragment*, hashed at rest, 30 min) → reset
  deletes all the person's sessions; change-password re-verifies the current password and keeps only this
  session. One shared rule for new passwords: `checkNewPassword()`. Email via `lib/email` (`EMAIL_TRANSPORT`
  = resend | console | file; production needs `RESEND_API_KEY` + `EMAIL_FROM`). **Never make the forgot-password
  response depend on whether the account exists** (content or timing). Record:
  `docs/development-history/phases/phase-0.5.C-password-reset.md`; next: 0.5.D (TOTP — built, see above), then 0.5.E extras (plan).
- **Phase 0.5.B (nonce-based script CSP) is BUILT AND VERIFIED** — branch `claude/csp-nonce`, stacked on the
  0.5.A branch. `src/proxy.ts` mints a nonce per page request and sets the policy (`src/lib/security/csp.ts`);
  `CSP_REPORT_ONLY=true` is the live-deployment valve; the API has a static `default-src 'none'` policy. **Rules
  that follow:** no inline `<script>` and no `style=""`/`<style>` in our markup; every page stays dynamic; new
  third-party origins are a CSP change, not a convenience. The `csp` test fixture fails any browser test that
  triggers a violation. Record: `docs/development-history/phases/phase-0.5.B-csp.md`.
- Phase 1 onward (Core SIS + Finance, Communication, LMS, Operations, Expansion) have schema sketches
  in the plan doc but no migrations, no API routes, no UI — 0% built.

## Known open items (not forgotten, deliberately not yet done)

- ~~Evaluate Better Auth vs hand-rolling §0.5.1~~ **Resolved 2026-09-30**: hand-roll, mirroring
  AlEemaan. A research spike found Better Auth's session model fits well but its **hashed-token-at-rest
  requirement is not shipped** (only an unmerged draft PR, better-auth/better-auth#11444) — that's the
  one non-negotiable, audit-driven requirement AlEemaan's build already proves out standalone. Its
  `organization`/`teams` plugin also doesn't map as cleanly onto `Tenant`→`Campus` (optional anchor)
  as the schema already built here. Worth revisiting only if Better Auth's `storeTokenHash` option
  ships and stabilizes, or if TOTP MFA gets built (Better Auth's `twoFactor` plugin is worth using as
  a *reference implementation*, not a dependency to adopt wholesale).
- ~~`app_user` Postgres role~~ **Resolved 2026-10-05** — created by `docker/postgres/init/01-roles.sql` / `pnpm db:roles`; the suite runs as it (see §0.5.2 above).
  Still open: a **production role runbook / installer step** (create the roles, set `DIRECT_URL`) and a check against a managed Postgres whose "superuser" is not a real superuser.
- No branches-and-environments reality yet beyond the documented convention — see that file's own
  honest note on what's aspirational.
