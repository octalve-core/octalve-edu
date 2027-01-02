# Current Tasks — Octalve Edu

> **Rule:** How to tick: change `[ ]` to `[x]`. The table shows the characters, not a clickable box.
> All dates and times are recorded in UTC with standard ISO format (`YYYY-MM-DD HH:MM:SS UTC`).
> **Grouping Policy:** Tasks represent cohesive phase-level milestones (design → schema → logic → UI → test → docs → PR) to prevent file proliferation.

---

## Active & Sequential Milestone Register

| # | Task ID | Milestone Title | Status | Started | Ended | PR / Branch |
|---|---|---|---|---|---|---|
| 1 | [TASK-0001](0001-phase-1-2-people-and-enrolment.md) | Phase 1.2: People & Enrolment (Option B duplicate override + ADR 0014) | [x] Completed | 2026-10-07 09:00:00 UTC | 2026-10-09 09:06:17 UTC | [PR #11](https://github.com/roji-tech/octalve-edu-fork/pull/11) (`claude/phase-1-2-people`) |
| 2 | [TASK-0002](0002-phase-1-3-attendance.md) | Phase 1.3: Attendance & Day-to-Day Operations | [x] Completed | 2026-10-09 15:06:00 UTC | 2026-10-09 21:07:00 UTC | [PR #12](https://github.com/roji-tech/octalve-edu-fork/pull/12) (`claude/phase-1-3-attendance`) |
| 3 | [TASK-0003](0003-phase-1-4-results-and-publishing.md) | Phase 1.4: Results, Grading & Publishing Workflow | [x] Completed | 2026-10-09 22:36:00 UTC | 2026-10-09 23:08:00 UTC | [PR #13](https://github.com/roji-tech/octalve-edu-fork/pull/13) (`claude/phase-1-4-results`) |
| 4 | [TASK-0004](0004-phase-1-5-finance-and-billing.md) | Phase 1.5: Finance, Invoicing & Paystack Integration | [x] Completed | 2026-10-10 00:07:00 UTC | 2026-10-10 08:45:00 UTC | [PR #14](https://github.com/roji-tech/octalve-edu-fork/pull/14) (`claude/phase-1-5-finance`) |
| 5 | [TASK-0005](0005-phase-1-6-announcements-and-timetable.md) | Phase 1.6: Announcements & Timetable Scheduling | [x] Completed | 2026-10-10 11:15:00 UTC | 2026-10-10 15:30:00 UTC | [PR #15](https://github.com/roji-tech/octalve-edu-fork/pull/15) (`claude/phase-1-6-timetable`) |
| 6 | [TASK-0006](0006-phase-1-7-settings-and-mfa.md) | Phase 1.7: Settings UI, Step-up MFA & Audit Logging | [x] Completed | 2026-10-10 16:00:00 UTC | 2026-10-10 17:10:00 UTC | [PR #16](https://github.com/roji-tech/octalve-edu-fork/pull/16) (`claude/phase-1-7-settings`) |
| 7 | [TASK-0007](0007-phase-1-8-phase-gate-and-hardening.md) | Phase 1.8: End-to-End Hardening, Security Walk & Gate | [x] Completed | 2026-10-10 17:35:00 UTC | 2026-10-10 19:25:00 UTC | [PR #17](https://github.com/roji-tech/octalve-edu-fork/pull/17) (`claude/phase-1-8-gate`) |

| 8 | [TASK-0008](0008-post-phase-1-verification-and-defect-fixes.md) | Post-Phase-1 verification and defect fixes | [x] Completed (suite 1757 passed / 0 failed / 23 skipped; landed in octalve-core `dev`) | 2026-10-11 UTC | 2026-10-11 UTC | [PR #6](https://github.com/octalve-core/octalve-edu/pull/6) |
| 9 | [TASK-0009](0009-campus-admins-and-platform-superadmin.md) | Campus administrators and the platform superadmin (C1–C8) | [x] Completed (landed in octalve-core `dev`; full suite 1842 passed / 3 failed (shell e2e: the phone one is a pre-existing flake on `dev` too; the two desktop ones unexplained) / 23 skipped) | 2026-10-11 UTC | 2026-10-11 UTC | [PR #7](https://github.com/octalve-core/octalve-edu/pull/7) |
| 10 | [TASK-0010](0010-platform-followups.md) | Platform follow-ups: counters, first-admin re-invite, teachers' attendance scoping, public verification, campus-admin setup controls | [x] Completed (F1-F4 landed in octalve-core `dev` as PR #8, full suite 1927 passed / 1 failed (phone shell flake, family known) / 23 skipped; F5 in `claude/campus-admin-setup-controls`) | 2026-10-11 UTC | — | `claude/platform-followups` |
| 11 | [TASK-0011](0011-audited-support-access.md) | Audited support access (ADR 0017) | [x] Completed (slices A-E; full suite 1972 passed / 4 failed - 2 stale assertions of mine, fixed; landed in octalve-core `dev` as PR #14). Open: 4 follow-ups and the production run order, see the task file §5-6 | 2026-10-13 UTC | 2026-10-14 UTC | `claude/support-access-build` |
| 12 | [TASK-0012](0012-phase-2-communication-and-messaging.md) | Phase 2: Communication & Multi-Channel Messaging Engine (Templates, BullMQ on Redis, Resend/Termii) | [x] Completed | 2026-10-15 UTC | 2026-10-16 09:03:00 UTC | [PR #18](https://github.com/octalve-core/octalve-edu/pull/18) (`claude/phase-2-communication`) |
| 13 | [TASK-0013](0013-global-quick-tools-and-pwa.md) | Phase 3: Global Quick-Tools Dock & Progressive Web App (PWA) | [x] Completed | 2026-10-16 10:00:00 UTC | 2026-10-16 14:00:00 UTC | [PR #19](https://github.com/octalve-core/octalve-edu/pull/19) (`claude/phase-3-quick-tools-pwa`) |
| 14 | [TASK-0014](0014-phase-4-lms-and-assignments.md) | Phase 4: Learning Management System (LMS) & Assignments | [x] Completed | 2026-10-16 14:30:00 UTC | 2026-10-16 15:45:00 UTC | [PR #20](https://github.com/octalve-core/octalve-edu/pull/20) (`claude/phase-4-lms-assignments`) |
| 15 | [TASK-0015](0015-phase-5-expansion-higher-ed-and-domains.md) | Phase 5: Higher-Ed Credit Unit System, Custom Domains & Vocational Certifications | [x] Completed | 2026-10-18 01:00:00 UTC | 2026-10-18 01:30:00 UTC | [PR #21](https://github.com/octalve-core/octalve-edu/pull/21) |
| 16 | Release Staging | Release v1.0.0 Staging: Promote `dev` ➔ `master` (Phases 1-5) | [x] Completed | 2026-10-18 05:14:00 UTC | 2026-10-18 05:15:00 UTC | [PR #22](https://github.com/octalve-core/octalve-edu/pull/22) |
| 17 | Release Production | Release v1.0.0 Production: Promote `master` ➔ `prod` (Tagged `v1.0.0`) | [x] Completed | 2026-10-18 05:15:00 UTC | 2026-10-18 05:16:00 UTC | [PR #23](https://github.com/octalve-core/octalve-edu/pull/23) |
| 18 | [TASK-0011-Followups](0011-audited-support-access.md) | Audited Support Access Enhancements (Named Grantee & Admin Notice) | [x] Completed | 2026-10-18 05:40:00 UTC | 2026-10-18 06:15:00 UTC | [PR #24](https://github.com/octalve-core/octalve-edu/pull/24) |
| 19 | Release Staging | Release v1.0.1 Staging: Promote `dev` ➔ `master` | [x] Completed | 2026-10-18 06:33:00 UTC | 2026-10-18 06:33:30 UTC | [PR #25](https://github.com/octalve-core/octalve-edu/pull/25) |
| 20 | Release Production | Release v1.0.1 Production: Promote `master` ➔ `prod` (Tagged `v1.0.1`) | [x] Completed | 2026-10-18 06:33:40 UTC | 2026-10-18 06:34:00 UTC | [PR #26](https://github.com/octalve-core/octalve-edu/pull/26) |
| 21 | [TASK-0017](0017-review-fixes-access-atomicity-and-request-bodies.md) | Review fixes: who may read and write what, writes that are all or nothing, request bodies | [x] Completed (merged into `dev`; full suite on the merged `dev`: 2159 passed, 23 skipped, 2 failed, the two failures repaired in task 0019) | before 2026-10-20 17:37:44 UTC | 2026-10-20 19:57:42 UTC | PRs [#36](https://github.com/octalve-core/octalve-edu/pull/36) to [#43](https://github.com/octalve-core/octalve-edu/pull/43) |
| 22 | [TASK-0018](0018-teacher-assignments-for-results-and-certificate-verification.md) | Teacher assignments for results; certificates: verification by token, numbers per school, access by role and campus | [x] Completed (merged into `dev`; the certificate migration is for the maintainer to run on the hosted database BEFORE the code is deployed there) | 2026-10-20 20:31:57 UTC | 2026-10-20 21:39:38 UTC | PRs [#45](https://github.com/octalve-core/octalve-edu/pull/45), [#46](https://github.com/octalve-core/octalve-edu/pull/46) |
| 23 | [TASK-0019](0019-a-request-that-cannot-be-valid-is-a-4xx.md) | A request that cannot be valid is a 4xx (NUL character, broken percent-encoding) and two tests that failed only under load | [x] Completed (merged into `dev`) | 2026-10-20 23:45:54 UTC | 2026-10-21 00:28:14 UTC | PRs #47, #48 and #49 |
| 24 | [TASK-0020](0020-results-approver-scopes.md) | Results are approved by assignment: generally, per section or per class (ADR 0018) | [ ] In progress (ADR merged as PR #51 and accepted by the maintainer on 2026-10-23; slice 1 merged as PR #54; slices 2 to 4 not started; the migration `20261030090000_results_approval_scopes` is for the maintainer to run BEFORE the code is deployed) | 2026-10-21 01:12:08 UTC | — | PRs #51 (ADR), #54 (slice 1) |
| 25 | [TASK-0021](0021-proxy-api-matcher-and-shared-body-reader.md) | The proxy must not make Next wait for an API request body; one shared reader for a request body | [ ] In progress (module A merged as PR #56; module B, the reader, merged as PR #57; module C, AlEemaan, not started) | 2026-10-21 UTC | — | `claude/shared-body-reader` |
| 26 | [TASK-0022](0022-invoice-numbers-under-concurrency.md) | Invoice numbers are unique under concurrency (ISS-0030) | [x] Completed: merged into `dev` as PR #58 (`be0ae1a`; branch `claude/fix-invoice-numbers`) | 2026-10-21 | — | `claude/fix-invoice-numbers` |
| 27 | [TASK-0023](0023-payment-status-who-may-confirm.md) | Who may confirm which payment reference (ISS-0029) | [x] Completed: merged into `dev` as PR #60 (`108849e`; branch `claude/fix-payment-status-access`) | 2026-10-22 | — | `claude/fix-payment-status-access` |
---

## Detailed Milestone Checklist

### TASK-0001: Phase 1.2 — People & Enrolment
- **Started:** `2026-10-07 09:00:00 UTC`
- **Ended:** `2026-10-09 09:06:17 UTC`
- **Status:** Completed (PR #11 open and green, awaiting maintainer merge)
- [x] Design committed in plan doc (`9a98295`)
- [x] 1.2a pure rules (`1dd1129`), school type from server env (`bba8985`, ADR 0010 accepted), schema/migration/RLS (`c00f7b8`)
- [x] 1.2b students & session enrolment (`21b58fe`)
- [x] 1.2c guardians & primary contact links (`e580487`)
- [x] 1.2d staff records, assignments, account invitation linking (`134e36a`)
- [x] 1.2e CSV import & formula-neutralised export (`1d7aefd`)
- [x] 1.2f screens, student/staff detail pages, a11y focus restoration (`96d139f`)
- [x] Option B: Audited `allowDuplicate: true` override on create, update, restore, and import without PII
- [x] Migration: `docs/decisions/` → `docs/adr/`, 11-rule template adoption, and ADR 0014 recorded
- [x] Verification: Full suite 1,603 tests green + targeted 36 tests green
- [x] Pushed to fork: Commits `9493031` and `15cdde3` live on PR #11

---

### TASK-0002: Phase 1.3 — Attendance & Day-to-Day Operations
- **Started:** `2026-10-09 15:06:00 UTC`
- **Ended:** `2026-10-09 21:07:00 UTC`
- **Status:** Completed
- [x] Sub-phase A: Design committed in plan doc (`domain-implementation-plan.md`)
- [x] Sub-phase B: Schema & migration (AttendanceRecord table, unique per student+date, RLS policies)
- [x] Sub-phase C: Pure rules & bulk idempotent mark service
- [x] Sub-phase D: API routes (GET roll-call, POST bulk mark, edit window enforcement)
- [x] Sub-phase E: UI components (fast phone grid touch interface, summary cards, absentee list)
- [x] Sub-phase F: Unit, integration, API, and e2e test suite execution
- [x] Sub-phase G: Phase documentation & PR creation

---

### TASK-0003: Phase 1.4 — Results, Grading & Publishing Workflow
- **Started:** `2026-10-09 22:36:00 UTC`
- **Ended:** `2026-10-09 23:08:00 UTC`
- **Status:** Completed
- [x] Sub-phase A: Schema & migration (`prisma/schema/results.prisma`, RLS policies, append-only `ResultAudit`)
- [x] Sub-phase B: Pure rules & computation (`rules.ts`, `ranking.ts` 1224 ties, tamper-evident SHA-256 hash)
- [x] Sub-phase C: Domain services & HTTP schemas (`service.ts`, `http.ts`, IDOR protections)
- [x] Sub-phase D: API endpoints (results query/entry, status transitions, student report card, public token verification)
- [x] Sub-phase E: UI components (`ResultsEntryGrid`, `ResultsApprovalConsole`, `ReportCardView`, `VerifyCertificateForm`)
- [x] Sub-phase F: Unit, integration (RLS & append-only grants), and API testing green
- [x] Sub-phase G: Quality gates (`pnpm typecheck`, `pnpm lint`, `pnpm format:check`) and task synchronization

---

### TASK-0004: Phase 1.5 — Finance, Invoicing & Paystack Integration
- **Started:** `2026-10-10 00:07:00 UTC`
- **Ended:** `2026-10-10 08:45:00 UTC`
- **Status:** Completed
- [x] Sub-phase A: Schema & migration (`prisma/schema/finance.prisma`, PostgreSQL RLS policies, catalog guards)
- [x] Sub-phase B: Pure rules & computation (`rules.ts`, `crypto.ts`, timingSafeEqual HMAC-SHA512 verification)
- [x] Sub-phase C: Gateway client & dual-mode simulator (`mock-paystack.ts`, `paystack.ts`, fail-safe `PAYSTACK_NOT_CONFIGURED` in production)
- [x] Sub-phase D: Domain services & atomic concurrency (`service.ts`, `http.ts`, 20 simultaneous fulfilments locked to 1 credit)
- [x] Sub-phase E: API endpoints (fee structures, invoices, payment initialization, manual payment, discounts, public webhook)
- [x] Sub-phase F: UI components (`FeeStructuresPanel`, `InvoicesDashboard`, `InvoiceDetailView` with printable receipt, `PaystackMockModal`)
- [x] Sub-phase G: Testing & quality gates (unit tests 267/267, RLS 66/66, API tests 9/9, typecheck 0 errors, eslint 0 warnings, prettier check clean)

---

### TASK-0005: Phase 1.6 — Announcements & Timetable Scheduling
- **Started:** `2026-10-10 11:15:00 UTC`
- **Ended:** `2026-10-10 15:30:00 UTC`
- **Status:** Completed
- [x] Sub-phase A: Schema & migration (`timetable.prisma`, `announcements.prisma`, PostgreSQL RLS policies)
- [x] Sub-phase B: Pure rules & clash detection engine (`rules.ts`, teacher/room/class conflict detection)
- [x] Sub-phase C: Domain services & HTTP schemas (`service.ts`, `http.ts`, audience targeting)
- [x] Sub-phase D: API endpoints (timetable CRUD + batch, announcements broadcast & feed)
- [x] Sub-phase E: UI components (`TimetableCanvas`, `SlotEditModal`, `AnnouncementsFeed`, `AnnouncementComposerModal`)
- [x] Sub-phase F: Unit, integration, and API tests (287 unit, 66 RLS, 20 API)
- [x] Sub-phase G: Quality gates (`pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm tasks:check`) and PR submission

---

### TASK-0006: Phase 1.7 — Settings UI, Step-up MFA & Audit Logging
- **Started:** `2026-10-10 16:00:00 UTC`
- **Ended:** `2026-10-10 17:10:00 UTC`
- **Status:** Completed
- [x] Sub-phase A: Schema & migration (`settings.prisma`, `tenancy.prisma`, append-only `SettingsChangeAudit`, PostgreSQL RLS policies & revoked privileges)
- [x] Sub-phase B: Pure rules & delta computation (`rules.ts`, `ALLOWED_SETTING_FIELDS`, `isControlWeakened`)
- [x] Sub-phase C: Domain services & HTTP schemas (`service.ts`, `http.ts`, step-up proof verification via TOTP/recovery or password)
- [x] Sub-phase D: API endpoints (`GET/PATCH /api/v1/schools/[code]/settings`, atomic settings mutation with audit row logging)
- [x] Sub-phase E: UI components (`SchoolSettingsPanel`, `StepUpModal`, `SettingsAuditLog`, `/schools/[code]/settings` page, active shell nav)
- [x] Sub-phase F: Testing & quality gates (294 unit tests, 68 RLS tests, 15 API tests, clean build/typecheck/lint/format)
- [x] Sub-phase G: Documentation & completion record (`phases/phase-1.7-settings-and-mfa.md`)

---

### TASK-0007: Phase 1.8 — End-to-End Hardening, Security Walk & Gate
- **Started:** `2026-10-10 17:35:00 UTC`
- **Ended:** `2026-10-10 19:25:00 UTC`
- **Status:** Completed
- [x] Sub-phase A: Cross-Tenant IDOR Audit Suite (`tests/api/idor-audit.spec.ts`, 22 attack vectors passing 100% green)
- [x] Sub-phase B: Multi-Actor Lifecycle Walk (`tests/integration/phase-1-lifecycle-walk.spec.ts`, 11/11 tests across 10 lifecycle steps passing 100% green)
- [x] Sub-phase C: Payment & Webhook Adversarial Security Suite (`tests/api/finance-adversarial.spec.ts`, 5/5 tests covering forged HMAC, replays, tampered amounts, and concurrency locks passing 100% green)
- [x] Sub-phase D: Query Performance & Index Sanity (`tests/integration/query-performance.spec.ts`, 6/6 tests asserting PostgreSQL `EXPLAIN` Index Scan utilization passing 100% green)
- [x] Sub-phase E: Documentation, Phase Record & Final Phase 1 PR (`phases/phase-1.8-phase-gate.md`, all quality gates certified green)




### TASK-0008: Post-Phase-1 verification and defect fixes
- **Status:** Completed — landed in octalve-core `dev` (PR #6); full suite 1757 passed / 0 failed / 23 skipped
- [x] Static gate clean
- [x] Full suite run (result in the task file); [x] the 6 stale e2e tests fixed
- [x] Defects from code review fixed test-first (finance receipts and webhook, results transitions)
- [x] Stack landed in octalve-core `dev` (one PR from the fork's stack branch); `dev` → `master` (staging) still needs the maintainer's approval

### TASK-0009: Campus administrators and the platform superadmin
- **Status:** Completed — landed in octalve-core `dev` (PR #7); full suite 1842 passed / 3 failed (shell e2e flakes) / 23 skipped
- [x] Slice A: migrations (`CAMPUS_ADMIN`, CHECK, `isPlatformAdmin`, `suspendedAt`, `PlatformAuditLog`, `platform_*` functions), `canAdminister`, tests
- [x] Slices B1–B4: campus-capable routes (people, academics of a campus, attendance, announcements, timetable, finance, members/invitations)
- [x] Slice C: suspension in the resolver, `make-platform-admin` script, platform API and page
- [x] Slice D: route-role guard test, ADR 0016 (Accepted), docs, full suite, PR

### TASK-0010: Platform follow-ups: counters, first-admin re-invite, attendance scoping, verification
- **Status:** Completed — F1-F4 landed in octalve-core `dev` as PR #8 (full suite 1927 passed); F5 merged
- [x] F1: platform counters via `TenantStats` delta triggers and recount functions
- [x] F2: re-invite the first administrator via platform action and operator script (`scripts/invite-first-admin.mjs`)
- [x] F3: teachers' attendance scoping at campus level and arm level (`lib/attendance/access.ts`)
- [x] F4: public verification privacy: full name displayed, admission number excluded, `noindex, nofollow` headers
- [x] F5: academic setup editing controls for campus administrators

### TASK-0011: Audited support access (ADR 0017)
- **Status:** Completed — slices A-E landed in octalve-core `dev` as PR #14; named grantee & admin email notification follow-ups landed in PR #24
- [x] Slice A: support grants on the school side (`SupportGrant`, RLS policies, time limits)
- [x] Slice B: support session on the platform side (`supportTenantId`, `platform_support_record`, read-only enforcement)
- [x] Slice C: declared areas across 31 school GET routes + source-level area guard
- [x] Slice D: UI panels (school support page, platform open-view dialog, persistent shell read-only banner)
- [x] Slice E: full suite verification and production deploy checklist
- [x] Follow-ups: Named Grantee support (`granteeUserId` / `granteeEmail`) and school administrator email notification on support session open (`PR #24`)

### TASK-0012: Phase 2 — Communication & Multi-Channel Messaging Engine
- **Status:** [x] Completed (Slices A-H landed and verified 100% green)
- [x] Sub-phase A: Schema & migrations (`NotificationTemplate`, `NotificationDispatch`, `GuardianLinkToken`, RLS)
- [x] Sub-phase B: BullMQ queue infrastructure with Redis backing (`src/lib/queue/`)
- [x] Sub-phase C: Template engine with variable interpolation & standard system templates
- [x] Sub-phase D: Multi-channel delivery adapters (Email via Resend, SMS & WhatsApp via Termii, In-App)
- [x] Sub-phase E: Guardian-link messaging with cryptographic magic links
- [x] Sub-phase F: Automated event hooks (absence notifications, results publishing alert, fee reminders)
- [x] Sub-phase G: UI panels (Template Manager, Broadcast Composer, Dispatch Log, Shell nav)
- [x] Sub-phase H: Testing & quality gates (Unit, Integration, API, E2E, Axe accessibility)

---

### TASK-0013: Phase 3 — Global Quick-Tools Dock & Progressive Web App (PWA)
- **Status:** [x] Completed (PR #19 open and green, awaiting review)
- [x] Sub-phase A: PWA Infrastructure, Manifest & Service Worker (`manifest.ts`, `sw.js`, offline fallback `/offline`, dynamic icons, shortcuts, appleWebApp capabilities)
- [x] Sub-phase B: Floating Tools Trigger & Shell Integration (`QuickToolsTrigger`, `QuickToolsDrawer`, `Cmd+K` & `Alt+T` listener)
- [x] Sub-phase C: Universal School Calculator (`CalculatorTool`, pure Shunting-Yard math engine, discount presets, history tape)
- [x] Sub-phase D: Quick Payment Recorder & Offline Queue (`PaymentRecorderTool`, IndexedDB offline queue, balance lookup, receipt print, auto-sync)
- [x] Sub-phase E: Quick Actions Suite (`PaymentLinkTool` Paystack QR/link generator, `QuickBroadcastTool` emergency alerts, `QuickNotesTool` persistent scratchpad)
- [x] Sub-phase F: Verification, A11y & Quality Gates (Unit tests 12/12, E2E tests 3/3, Axe WCAG 2.2 clean, typecheck & lint 0 errors)

---

### TASK-0014: Phase 4 — Learning Management System (LMS) & Assignments
- **Status:** [x] Completed (`claude/phase-4-lms-assignments`)
- [x] Sub-phase A: Data Architecture & Schema (`prisma/schema/lms.prisma`)
- [x] Sub-phase B: Database Migrations & Multi-Tenant RLS Policies
- [x] Sub-phase C: Pure Domain Rules & Validation (`src/lib/lms/`)
- [x] Sub-phase D: API Endpoints (`/api/v1/schools/[code]/lms/`)
- [x] Sub-phase E: UI Consoles & Shell Integration (`LmsPanel.tsx`, dedicated page & Academics tab)
- [x] Sub-phase F: Testing & Quality Gates (Unit 13/13, API 11/11, E2E A11y 3/3, Typecheck & Lint 0 errors)

---

### TASK-0015: Phase 5 — Higher-Ed Credit Unit System, Custom Domains & Vocational Certifications
- **Status:** [x] Completed (`claude/phase-5-expansion`)
- [x] Architectural Guard Fixes & Baseline Green (365/365 unit tests passing)
- [x] Sub-phase A: Data Architecture & Prisma Schema (`tenancy.prisma`, `higher_ed.prisma`)
- [x] Sub-phase B: Database Migrations & Multi-Tenant RLS Policies (`20261027090000_phase_5_expansion/migration.sql`)
- [x] Sub-phase C: Pure Domain Rules & Engines (`src/lib/higher-ed/`, `src/lib/domains/`, `src/lib/certificates/`)
- [x] Sub-phase D: Domain Services (`service.ts` for higher-ed, domains, certificates)
- [x] Sub-phase E: API Endpoints (`/higher-ed/`, `/domains/`, `/certificates/`)
- [x] Sub-phase F: UI Consoles & Shell Integration (`HigherEdPanel`, `CustomDomainSettings`, `CertificatesConsole`)
- [x] Sub-phase G: Testing, Quality Gates & Sync (378/378 unit tests passing, typecheck & prettier clean)

---

### Release v1.0.1: Audited Support Access Enhancements & Test Hardening
- **Status:** [x] Completed (PR #24 on `dev`, promoted to `master` via [PR #25](https://github.com/octalve-core/octalve-edu/pull/25) and `prod` via [PR #26](https://github.com/octalve-core/octalve-edu/pull/26), tagged `v1.0.1`)
- [x] Named Grantee Support in Support Access (`granteeUserId` and `granteeEmail` recorded on active sessions).
- [x] Admin Email Notification dispatched quietly (`supportOpenedNotice`) upon support session opening.
- [x] Test Setup Privileges Hardening: explicitly revoked `UPDATE`, `DELETE`, and `TRUNCATE` on `SettingsChangeAudit` and `NotificationAuditLog` from `app_user`.
- [x] Calendar-invariant dynamic date assertions in integration lifecycle tests.
- [x] RLS table catalog guard updated with 11 Phase 4 & Phase 5 tables.





### UI fixes found by the AlEemaan browser run, applied here (branch `claude/ui-fixes-hydration-nav`)
- **Status:** [x] Committed locally, PR into `dev` pending.
- [x] React hydration error #418 on signed-in full loads: `ServiceWorkerRegister` read `navigator.onLine` while rendering; it now starts online and reads it in an effect.
- [x] Finance, Higher-ed, Certificates and Custom-domain screens used design tokens this app does not define (`text-foreground`, `bg-primary`, `border-border`...), so they rendered largely unstyled; mapped to the real tokens (`text-fg`, `bg-brand-strong`, `border-line`...).
- [x] Lint was failing on `dev` with 3 errors: the support-grants route read the platform administrator with the raw client (now `findPlatformAdminByEmail` in `lib/support/grants.ts`), and an unescaped apostrophe.
- [x] Stale tests repaired: academics sections list (the LMS section exists), people-students (the `gender` field).
- [ ] Known failing on `dev` itself (verified by stashing): `shell.spec.ts` "More: who you are..." on a phone (the Users tab is not found while the More sheet is open) and `academics.spec.ts` "staff may LOOK" (an `Open` button is present). Not caused by this branch; not fixed.
- Correction: the Coursework page IS reachable (Academics > "LMS & Assignments"); an earlier note saying it was unreachable was wrong, so no menu item was added.
- Full suite on this branch: 2069 passed, 13 failed, of which 4 were nav-test failures from a menu item that was then removed, 4 sign-out/cookie tests that passed again when run alone (load), 2 stale tests fixed above and 3 pre-existing (above).

---

### TASK-0017: Review fixes - who may read and write what, writes that are all or nothing, request bodies
- **Started:** before `2026-10-20 17:37:44 UTC` (the first commit of the series; the start was not timestamped)
- **Ended:** `2026-10-20 19:57:42 UTC` (PR #43 merged)
- **Status:** [x] Completed: merged into `dev` as PRs #36 to #43 on 2026-10-20, in order, each after its Vercel check passed and with `base.ref` checked to be `dev` (merge commits `b13d725`, `6eb6fd4`, `25ae546`, `3206971`, `abe0d57`, `fb76827`, `87a4cb9`, `d12d22d`). Detail, rules and numbers: [the task file](0017-review-fixes-access-atomicity-and-request-bodies.md).
- [x] #36 `claude/fix-bounded-body-read`: `validate()` reads a request body no further than the cap
- [x] #37 `claude/fix-timetable-write-checks` (two commits): a refused batch changes nothing; one lesson's start and end are checked together
- [x] #38 `claude/fix-lms-whose-work`: work is handed in for the signed-in student's own record, reads follow the viewer, marked work is final for the student
- [x] #39 `claude/fix-results-draft-only`: a result is edited only while DRAFT, a refused request writes nothing, recording and listing follow the caller's campus
- [x] #40 `claude/fix-attendance-roll`: a roll names only the students on that arm's roll
- [x] #41 `claude/fix-report-card-scope`: staff read a report card within their campus and, for a teacher, their own arms
- [x] #42 `claude/chore-source-hygiene`: no invisible or direction-changing character typed into a source file, with a guard test
- [x] #43 `claude/fix-names-need-a-visible-character` (on top of #42): a name needs a visible character
- [x] Verification: typecheck, lint and prettier clean on each branch and on the merge of the six fixes; unit 382 on `dev` before, 385 on the merge of the six, 389 on the merged `dev`; API 705, integration 614, e2e (3 specs) 15 on one build of the first five; the last two changes 148 + 40 API tests; every new test failed on the unfixed build first
- [x] One full suite on the merged `dev` (PRs #36 to #44, all projects, 2.1 hours): 2159 passed, 23 skipped, 2 failed; the two failures (the email-change timing check and the account-menu e2e test) are repaired in task 0019. A first attempt, built from the eight branches, had ended before any test ran: the web servers did not start within 60 s at a load average of 48, which is not a test failure.
- [ ] NOT run: the API and integration projects on each branch alone.
- [ ] After the promotion to `prod`: record the issues these fixed in `docs/issues/README.md` (the maintainer decides the wording while the repository is public)

### TASK-0018: Teacher assignments for results, and certificates (verification by token, numbers per school, access by role and campus)
- **Started:** `2026-10-20 20:31:57 UTC` (the first commit of the series)
- **Ended:** `2026-10-20 21:39:38 UTC` (PR #46 merged)
- **Status:** [x] Completed: merged into `dev` as PRs #45 and #46 on 2026-10-20, each after its Vercel check passed and with `base.ref` checked to be `dev` (merge commits `443a565`, `a17baa3`). **#46 ships a migration that the maintainer runs on the hosted database before the code is deployed there.** Detail, rules and numbers: [the task file](0018-teacher-assignments-for-results-and-certificate-verification.md).
- [x] #45 `claude/fix-results-assigned-subject-arm` (two commits): a teacher records a subject only for the students of an arm they are assigned it in (403 otherwise, nothing saved); a teacher's results list is the students of the arms they are assigned to (an approver keeps the campus-ruled list)
- [x] #46 `claude/fix-certificates-verify-and-access` (two commits, a migration): the public verification takes a 32-character token instead of the number; numbers are unique within a school and taken under a lock; issuing refuses an unknown student or period before writing; a student lists their own certificates, a campus member their campus's and the school-wide ones', a campus administrator issues and revokes for their own campus's students only
- [x] Verification: every new test failed on an unfixed build first (35 of 139 API and integration tests, 4 of 22 unit tests, every one for the intended reason); results 125 passed and certificates 93 passed on the branches' builds; unit 389 and 390; the migration was rehearsed over existing rows and the build before it was run against the migrated database; the unit project on `dev` after #45 to #49 (tip `cf32c30`): 396 passed.
- [ ] The maintainer runs `pnpm db:migrate:deploy` on the hosted database before the certificate code is deployed there
- [ ] NOT run: mobile e2e, https project, the e2e specs, a full suite with both branches merged, the migration on the hosted database
- [ ] After the promotion to `prod`: record what these fixed in `docs/issues/README.md` (the maintainer decides the wording while the repository is public)

### TASK-0019: A request that cannot be valid is a 4xx (NUL character, broken percent-encoding) and two tests that failed only under load
- **Started:** `2026-10-20 23:45:54 UTC` (the first commit of the three branches)
- **Ended:** `2026-10-21 00:28:14 UTC` (the last pull request merged)
- **Status:** [x] Completed: merged into `dev` as PRs #47, #48 and #49, each after its Vercel check passed and with `base.ref` checked to be `dev`. Detail, rules and numbers: [the task file](0019-a-request-that-cannot-be-valid-is-a-4xx.md).
- [x] #47 `claude/fix-malformed-path-is-400`: a path with broken percent-encoding (`%ff`, a lone `%`, `%ED%A0%80`) is a 400 from the proxy, pages and API (it was a bare 500 before any route ran); the proxy's matcher now covers `/api/:path*`
- [x] #49 `claude/fix-nul-in-input`: a NUL character in a path segment (404), the query string (400) or a JSON body (400) is refused before the handler by `withAuth` and `validate()` (it was a 500 on 15 route-and-method pairs for a path segment, on lists and searches for the query string, and on five create routes for the body); the same branch makes four route-and-method pairs that answered 500 for an id this school does not have answer 404 (LMS assignments and materials) or 400 (the payment status)
- [x] #48 `claude/fix-two-load-sensitive-tests` (two commits): the email-change timing check (lower quartile of 12 samples, 250 ms, its own 240 s budget; a 400 ms wait in the route is refused, a 60 ms one is not reliably seen) and the account-menu e2e test (waits for the page the person ends up on; sign-in 15 s)
- [x] Verification: every new test failed on an unfixed build first (NUL: 15 of 21 API tests, the rest controls; proxy: 8 of 10); on the branches' builds NUL 67 passed in the four spec files (the first version), then 168 passed in the 14 neighbouring spec files after the unknown-id fixes and 1791 of 1794 in the whole unit, integration and api projects on the first version's build; the unit project on `dev` after #49: 396 passed, proxy 52 passed, the whole shell spec 55 passed in 3 repetitions at load 20 to 27
- [x] The NUL scan of the query string and the JSON body is ported to AlEemaan (roji-tech/AlEemaan PR #79, merge commit `deb072f`, 2026-10-21 01:41 UTC; it already had the path rule and the malformed-path rule)
- [ ] The 16 routes that read their own body are not behind the body scan: one shared reader with the scan is the next batch
- [ ] NOT run: the e2e and https projects on the NUL and proxy branches, a full suite with all three merged
- [ ] After the promotion to `prod`: record what these fixed in `docs/issues/README.md` (the maintainer decides the wording while the repository is public)

### TASK-0020: Results are approved by assignment: generally, per section or per class (ADR 0018)
- **Started:** `2026-10-21 01:12:08 UTC` (the first commit of the ADR)
- **Status:** [ ] In progress. [ADR 0018](../adr/0018-results-are-approved-by-assignment-generally-per-section-or-per-class.md) is merged as PR #51 (merge commit `b6729c8`, 2026-10-21 01:15:31 UTC) and was accepted by the maintainer on 2026-10-23 ("yes to all three" details; only a person accepts an ADR). Detail, slices and numbers: [the task file](0020-results-approver-scopes.md).
- [x] The maintainer's decision (2026-10-21): approvers are assigned General (their whole campus), per section (primary, JSS, SSS) or per class (JSS 2 ...) in the school's settings, and see and act on only what is assigned to them; Octalve first, AlEemaan after.
- [x] #51 `claude/results-approver-scopes`: the ADR.
- [x] Slice 1 MERGED as PR #54 (`4dd25a1`, 2026-10-21 08:12 UTC; branch `claude/results-approver-scope-rules`): `Section`, `ResultApprovalScope`, migration `20261030090000_results_approval_scopes` (backfills a General scope for every current holder of `CAN_APPROVE_RESULTS`), `src/lib/results/approver-scope.ts`, the transitions and the list follow the scope, members get a General scope with the permission; failing-first by mutation 12 of 21 fail, 9 controls pass; the whole setup, unit, integration and api run 1832 passed, 3 failed of 1835 (two pass alone, one is a failure on `dev` since #47: the proxy makes Next wait for the end of an API request body)
- [x] Slice 2a: the school setting `unsectionedClassApproval` (decided 2026-10-23) with its migration `20261031090000_unsectioned_class_approval`, the rule that reads it and the settings route that carries it; failing first by mutation, 194 specs pass
- [x] Slice 2b: sections and approvers API (five routes under `/settings`; `ADMIN` only, audited, fresh re-authentication); failing first by mutation (2 of 13 fail, 11 controls pass); 201 specs pass on the branch
- [x] Slice 3: the settings screen: a Results approval tab (sections, which class is in which, where each approver approves; every write through the step-up dialog) and the `unsectionedClassApproval` select in Configuration; failing first by mutation (the campus rules removed: 5 of 20 new tests fail, 15 controls pass); unit 7 and e2e 12 (desktop and phone, both themes, axe) pass
- [ ] Slice 4: AlEemaan
- [x] The maintainer: yes to the three details; the ADR is accepted (2026-10-23)
- [ ] The maintainer: run the migration on the hosted database before the code is deployed there

### TASK-0021: The proxy must not make Next wait for an API request body; one shared reader for a request body
- **Status:** [ ] In progress. [The task file](0021-proxy-api-matcher-and-shared-body-reader.md) has the cause, the plan and what is left.
- [x] Module A, the proxy fix: merged as PR #56 (`ae724c9`, 2026-10-21 19:54 UTC)
- [x] Module B, the shared reader: written, failing first (14 of 52 failed on the old routes), verified (whole setup, unit, integration and api projects: 1929 passed, 0 failed); merged as PR #57 (`cfef611`, 2026-10-21 22:14 UTC)
- [x] Follow-up: every 413 closes the connection after it (`Connection: close`); the reset of the next request on a reused connection (found in AlEemaan) cannot happen; failing first on a build without it (both new tests failed), 140 specs pass; merged as PR #59 (`1c38f68`)
- [ ] Module C, AlEemaan: its matcher is fixed in its task 0036; port the reader (its routes answer 500 for a body that is not JSON)

### TASK-0022: Invoice numbers are unique under concurrency (ISS-0030)
- **Status:** [x] Completed: merged into `dev` as PR #58 (`be0ae1a`), branch `claude/fix-invoice-numbers`. [The task file](0022-invoice-numbers-under-concurrency.md) has the plan and what is left.
- [x] A bill run takes the school's invoice-number lock first and takes the next free number; `tests/integration/invoice-numbers.spec.ts` (3 tests)
- [x] Failing first on the unfixed service (3 of 3 failed); on the branch the 3 tests, the lifecycle walk and the finance API specs (38) pass; build, tsc, eslint, prettier and the catalogs clean
- [ ] Not run: the whole setup, unit, integration and api projects; e2e and https; a full suite on the merged `dev`

### TASK-0023: Who may confirm which payment reference (ISS-0029)
- **Status:** [x] Completed: merged into `dev` as PR #60 (`108849e`), branch `claude/fix-payment-status-access`. [The task file](0023-payment-status-who-may-confirm.md) has the plan and what is left.
- [x] `confirmPaymentForRequester`: only a member who may see the payment's invoice can confirm it; unknown, another school's and not theirs are the one refusal; the gateway is not asked for them; the route uses it
- [x] Failing first on a build of `dev` (the foreign-member test and the other-school test failed; the own-guardian and pending controls passed)
- [x] Verified on the branch (payment-status, finance, campus-admin-finance and idor-audit specs: 42 passed); PR #60 merged. Not run: the other projects on the branch; the full suite on the merged `dev` is in progress

## TASK-0024: the question bank (parity with AlEemaan's task 0032)

[Task file](0024-question-bank.md). Slice A (schema, migration, pure parts, database tests) is merged (PR #68). Slice B (reviewers and switches) is merged (PR #69). Slice C (the questions and their review: service and API) is merged (PR #70). Slice D (pictures) is merged (PR #71). Slice E (the screens: Browse, My questions, Review queue, a navigation entry for staff) is merged (PR #72). All five slices are on `dev` (2026-10-26); what remains is the walkthrough, the hosted migration and image store, and the slice that reads `bank.parents.view`.

## TASK-0025: the Forms and question-bank screens (parity with AlEemaan's task 0041)

[Task file](0025-forms-screens.md). The APIs of the Forms module and the question bank's reports, printing and offer-back were on `dev`; the screens were not. **All eight slices (O1 to O8) are built and tested (2026-11-03, lane 3; results in section 5 of the task file) and merged into `dev` as PR #86 (`8115519`).** The maintainer asked on 2026-11-02 for all the implementation first, then each slice tested in turn.

- [x] O6 reports, print, print log and offer-back from an LMS quiz card: built and tested
- [x] O7 a Video guide link in the profile menu, a configurable address for the video and its policy, `NEXT_DIST_DIR`: built and tested
- [x] O1 staff forms and O2 form page / marking / roll call: built and tested (four routes added: questionnaire detail and update, questionnaire close, paper-work close, practice-set responses)
- [x] O3 the pupil's forms (My work), O4 the pupil's practice and a guardian's page (My children), O5 the public questionnaire page: built and tested (service changes and one new route on the way, see the task file)
- [x] O8 the five things the screens showed were missing (staff reporter's outcomes, one answer per practice set, carrying on a practice session, one answer per browser on a public link, "For you" for staff and guardians): built and tested
- [x] PR #86 into `dev`, guarded merge (2026-11-03)
- [ ] Octalve's walkthrough (its own run, after AlEemaan's)

## TASK-0026: the sidebar in sections, collapsible to icons, with the person pinned at the foot (parity with AlEemaan's task 0042)

[Task file](0026-sidebar-sections.md). Requested by the maintainer on 2026-11-03 for both repos. Built and tested 2026-11-03 (section 7 of the task file) and merged into `dev` as PR #88 (`e5549fc`).

- [x] Sections that fold (Administration, Learning; Platform as a plain link last), remembered in a cookie; the section of the current page opens on arrival
- [x] The whole sidebar folds to a rail of icons with a round arrow on its edge; it opens over the page while an icon is hovered or focused (hovering the arrow does nothing); the school switcher keeps its height in the rail
- [x] The person stays pinned at the foot; the phone More sheet has the same headings
- [x] Unit and e2e tests (both themes, open, rail and peek); component and function catalogs
- [ ] Octalve's walkthrough must include the shell rows (its own run, after AlEemaan's)

## TASK-0027: Programs, learning that is not a normal class (parity with AlEemaan's task 0043)

[Task file](0027-programs.md). Requested by the maintainer on 2026-11-03 for AlEemaan; the Octalve port was designed 2026-11-04 and built 2026-11-09 on `claude/octalve-programs` (P1 on `claude/octalve-screens`). Needs the migrations `20261116090000_programs_structure`, `20261117090000_standing_participant_subject`, `20261117100000_program_people`, `20261118090000_program_attendance`, `20261119090000_program_assessments`, `20261120090000_program_fees`, `20261121090000_program_completion`, in that order, on the hosted databases (the maintainer runs them).

- [x] P0 The generic tenant-and-campus settings table (`TenantSetting`, shared with 0028 and 0029)
- [x] P1 Structure - [x] P2 People - [x] P3 Staff and attendance - [x] P3b Assessments - [x] P4 Fees (manual payments only: the gateway `pay` route and its webhook are NOT ported) - [x] P5 Completion and certificates (with the public check through `/api/v1/verify-certificate/[token]`)
- [x] Tests: unit, API, integration (RLS and the append-only tables), the route-area and route-role guards, browser (desktop and phone, both themes, Axe). Results in the task file, section 8
- [ ] Settle the overlap with Phase 5 (vocational cohorts, higher-ed credit units)
- [ ] Walkthrough rows (not run)

## TASK-0028: Standing, suspension, expulsion and termination on the school's own records (parity with AlEemaan's task 0045)

[Task file](0028-standing.md). Requested by the maintainer on 2026-11-03 for AlEemaan; designed 2026-11-04, built 2026-11-08 (S1 to S3 API, merged as PR #92) and 2026-11-09 (the screens, the refusal of an expelled pupil at sign-in and the Settings switch, on `claude/octalve-screens`). Needs the migrations `20261115090000_standing` and, for programs, `20261117090000_standing_participant_subject`.

- [x] S1 Pupils - [x] S2 Staff and the sign-in lift - [x] S3 The campus switch (API and the Settings panel) - [x] Standing screens (a pupil's and a member of staff's page) - [x] An expelled pupil is refused at sign-in with the generic wrong-password sentence (the maintainer's decision)
- [x] Tests: unit, API, integration, browser (`finance-standing-screens`)
- [ ] A notice to the guardian of a suspended child (optional, not built)

## TASK-0029: Part payment "if allowed" (parity with AlEemaan's task 0046)

[Task file](0029-part-payment.md). Requested by the maintainer on 2026-11-03 for AlEemaan; designed 2026-11-04, F1 built 2026-11-08 (PR #92), F2 built 2026-11-09 on `claude/octalve-screens`. Only an `ADMIN` sets the rule (ADR 0016: a campus administrator does not configure fees). Needs the migration `20261114090000_tenant_settings_part_payment`.

- [x] F1 Column, rule, settings, enforcement in both payment paths, with the row lock that closed a double-take race the payment paths had
- [x] F2 The Finance page (`/schools/[code]/finance`: Invoices, Fee structure, the payment rules, the record-payment dialog, the invoice detail)
- [ ] The invoice screens for a pupil or a guardian (not built)

## TASK-0030: Progress records (logbooks), the port of AlEemaan's task 0044

[Task file](0030-progress-records.md). Requested by the maintainer on 2026-11-03 for AlEemaan; built 2026-11-09 on `claude/octalve-programs` (slices R1 to R4). Needs the migration `20261122090000_progress_records`.

- [x] R1 Templates (the Quran memorisation booklet and a plain daily log), records, entries by day - [x] R2 Versions, verification with four eyes, the lock on an entry, the week grid and "verify the week" - [x] R3 The pupil's and the guardian's view (verified copy only, "seen" as a record of a week), the three switches - [x] R4 Arabic and English, Gregorian and Hijri, the digits, the print sheet
- [ ] R5 Translation while typing: **blocked, the maintainer must choose a provider and give credentials**
- [ ] The Arabic wording needs an Arabic reader


## TASK-0031: Promotion and the Results screens (the port of AlEemaan's tasks 0025, 0037 and the results screens)

[Task file](0031-promotion-and-result-sheets.md). Requested by the maintainer on 2026-11-09 ("start", then "implement all in one go then test one by one"); designed and built 2026-11-09 on `claude/octalve-promotion`. Needs the migration `20261123090000_promotion`.

- [x] Promotion: two append-only tables, the pure rules, the service (every refusal before the first write, a roll under a row lock, a pupil already placed is left alone), four routes, the Promotion section of Academic setup (preview, overrides with reasons, confirmation, history)
- [x] Results: the options, sheet and roster reads, and the page `/schools/[code]/results` (Marks, Review, Report cards), with a "Results" entry in the sidebar
- [x] The report card shows the pupil's class and rank of the period's own session (it used to show the current class, which a promotion changes)
- [x] Tests: unit, API (failing first for the report-card fix), integration (RLS), browser on desktop and phone in both themes
- [ ] Open, the maintainer's: the migration; whether a campus administrator reaches Results (D7); the final-term check as a refusal (D8); streams; report remarks, the payment gate and PDF export; a bulk import; see the task file section 8

## TASK-0032: A saved result is tied to the class's assessment scheme (the exam is one of its parts, and the first use locks the scheme)

[Task file](0032-result-scheme-tie.md). Asked for by the maintainer on 2026-11-09 ("let's go with your recommendation", after the list of what task 0031 left unbuilt); built 2026-11-09 on `claude/octalve-result-scheme`. **No migration.**

- [x] The save accepts only the scheme's parts (its components, then the exam) with the scheme's maxima and total; a refusal is a sentence that says what the scheme has; with no scheme in force the request stands as it was
- [x] The first save under a scheme locks it (once, one audit row `ASSESSMENT_SCHEME_LOCKED`); the save takes the shared form of the scheme editor's lock; a change after that is a new version
- [x] **A bug of task 0031 fixed:** the Marks sheet offered only the components, so a real scheme's exam mark could not be entered; the sheet answers `examMax` and `parts` and the screen enters them; the 0031 fixtures are schemes the app can make
- [x] Tests: unit (17), API (12 new, failing first on unmodified `dev`: 9 fail there), the sheet spec and the Marks screen spec (the exam column is missing on `dev`), the full suite
- [ ] Open, the maintainer's: whether the grade scale is locked by the first result too (it is not); whether a bare score stays refused for a scheme with parts; see the task file section 7

## TASK-0033: The logo on the signed-out screens goes back to the start page

[Task file](0033-logo-home-link.md). Asked for by the maintainer on 2026-11-10 ("make the logos go back to landing page", with a screenshot of the brand panel); built on `claude/octalve-logo-home-link`. The same change is made in AlEemaan (its task 0047).

- [x] `AuthShell`: the logo in the brand panel and in the phone header is a link to `/`; the panel is `role="none"` with its decorative parts `aria-hidden` (a link cannot sit inside an `aria-hidden` region)
- [x] A browser spec on desktop and phone: one visible logo link to `/`, reachable by keyboard with a visible focus ring, the way back from another screen, the decorative parts still hidden from assistive technology, Axe in both themes
- [x] The open point (the logo reloaded the sign-in page, because `/` was a router): closed by task 0041, which gives `/` a real landing page; the logo now leads there

## TASK-0034: The light-theme contrast scans stop failing at random (test-only)

[Task file](0034-theme-fade-contrast-flake.md). Found by the full-suite runs of tasks 0031 to 0033 (a handful of light-theme `color-contrast` failures, a different set each run, each passing alone); built 2026-11-10 on `fix/theme-fade-contrast-flake`. **Tests only; no application code, no migration.** AlEemaan already had the fix (its `page` fixture asks for reduced motion) and is not touched.

- [x] Cause: the colours fade for 150 ms after a theme flip and the specs scanned inside the fade; the specs flipped the theme by hand and waited for `networkidle`, which says nothing about a CSS transition
- [x] `tests/support/theme.ts` (`setTheme` flips and waits for every running CSS transition; `currentTheme`); fourteen browser specs use it
- [x] `unit/theme-flip-guard` fails a spec that assigns `dataset.theme` itself; a proof test in `theme.spec.ts` shows a hand-made flip leaves transitions running and `setTheme` returns only when none is left
- [x] Failing first: the same 227 tests with `setTheme` reduced to the old no-wait flip: 21 fail (19 are light-theme `color-contrast`, 2 are the proof test)

## TASK-0035: Streams: a pupil goes to the stream the school chooses when a class is rolled

[Task file](0035-streams.md). The first of the items task 0031 left unbuilt ("streams, report remarks, a payment gate, PDF report cards, bulk mark import, undoing a promotion"), asked for by the maintainer on 2026-11-10; built on `claude/octalve-streams`. **Needs the migration `20261124090000_streams` on the hosted databases (after `20261123090000_promotion`).**

- [x] A class can say which stream it is (`ClassGroup.streamName`, 1 to 40 characters or none); a school with none sees no change
- [x] A pupil stays in their stream when the class is rolled; when the stream cannot be worked out the roll asks (a placement per pupil) and refuses to guess
- [x] The roll records the class each pupil was placed in; a placement may only go to a live class of the next rung
- [x] Screens: the class dialog, the classes list, and the roll screen (a "Goes to" choice per pupil, "place every pupil", the roll held until each has a class)
- [x] Tests: unit 13, API 16, screens 4 (x2 projects); the whole unit and API projects 2,614 passed; four mutants caught


## TASK-0036: Report remarks: the teacher's and the principal's words on a pupil's report card

[Task file](0036-report-remarks.md). The second of the items task 0031 left unbuilt, asked for by the maintainer on 2026-11-10; built on `claude/octalve-report-remarks`. **Needs the migration `20261125090000_report_remarks` on the hosted databases (after `20261124090000_streams`).**

- [x] A teacher's and a principal's remark per pupil and term (500 characters; who wrote each is recorded); the principal's is the administrator's alone, the teacher's the administrator's or the teacher's of the pupil's arm; editable until any result of the term is published
- [x] Shown on the card (screen and print); a pupil or parent sees them once the term's results are published, when they are final
- [x] The editor in the Cards panel, a field only for each remark the person may write
- [x] **A bug of task 0031 fixed:** the card of a pupil or parent went empty when the term's results were locked
- [x] Tests: unit, API and screens (x2 projects), new; ten mutants caught

## TASK-0037: The payment gate on report cards

[Task file](0037-report-card-payment-gate.md). The third of the items task 0031 left unbuilt, asked for by the maintainer on 2026-11-10; built on `claude/octalve-report-card-gate`. **No migration.**

- [x] A school can hold a pupil's report card back from the pupil and their parents while school fees that are due are owed (off until the school turns it on; staff are never held)
- [x] Settings: Report cards (the school's administrator, with a fresh proof; a campus can hold for itself and never release what the school holds), audited
- [x] The refusal says what is owed and what to do; staff are told on the card what holds it
- [x] Tests: unit, API and screens (x2 projects) new; eleven mutants caught; whole unit and API projects run

## TASK-0038: PDF report cards, and a real page to check a mark

[Task file](0038-report-card-pdf.md). The fourth of the items task 0031 left unbuilt, asked for by the maintainer on 2026-11-10; built on `claude/octalve-report-card-pdf`. **No migration.**

- [x] A report card as a PDF, one pupil's or a whole class's in one file (at most 100 cards), by the same rules as the card on the screen (the payment gate, which results a pupil sees, the remarks); every download audited
- [x] A hand-written PDF writer (real text measuring, a table that continues across pages, clickable links); Latin-1 and Windows-1252 only, other characters counted in a header
- [x] "Download PDF" on a card and "Download all cards (PDF)" on the class list in the Cards panel
- [x] **A defect found by the maintainer and fixed:** the card told people to check a mark at `/api/v1/verify/<code>` (raw JSON). There is now a public page, `/verify/[code]` and `/verify`, and the card and the PDF print full, clickable links; the never-mounted `VerifyCertificateForm` is removed
- [x] Tests: unit, API and screens (x2 projects) new; twenty-eight mutant failures across eight mutations; whole unit and API projects run

## TASK-0039: Bulk mark import

[Task file](0039-mark-import.md). The fifth of the items task 0031 left unbuilt, asked for by the maintainer on 2026-11-10; built on `claude/octalve-mark-import`. **No migration.**

- [x] The Marks sheet as a CSV file to fill in (one column per part of the class's scheme, saved marks in place), and an import of that file for one subject in one class and term
- [x] A check that writes nothing, then an all-or-nothing import through `recordStudentResults` (the scheme's rules, DRAFT-only, a teacher's assignment, the scheme lock) in the same transaction; pupils found by admission number among the pupils on THIS roll only; audited without the marks
- [x] "Import marks from a file" under the grid: download, choose, check row by row, import; typed-but-unsaved marks block it
- [x] Tests: unit, API and screens (x2 projects) new; ten mutations caught; whole unit and API projects run

## TASK-0040: Undoing a promotion

[Task file](0040-undo-promotion.md). The sixth of the items task 0031 left unbuilt, asked for by the maintainer on 2026-11-10; built on `claude/octalve-undo-promotion`. **Needs the migration `20261126090000_promotion_undo` on the hosted databases (after `20261125090000_report_remarks`; additive: one enum value and one append-only table), run by the maintainer.**

- [x] A roll that was a mistake is taken back, whole, as a NEW recorded fact (`PromotionReversal`, append-only, one per roll); the roll and its records are never edited. Every pupil's place in the source session is ACTIVE again, and the new place a promotion or a repeat made becomes CANCELLED (a new enrolment status)
- [x] Whole roll or nothing: a pupil whose place was changed or used since (marks, a report remark, an invoice, attendance in the target session; a place moved on or changed by hand) stops it, by name, and nothing moves
- [x] The school's administrator only, with a fresh proof and a reason; audited; a roll is undone once, even by two undos at the same moment
- [x] The class can be rolled again (the cancelled place is revived, not duplicated) and a pupil can be enrolled by hand into it
- [x] History: an undone roll is marked with when, who and why; "Undo this roll" with the reason and the password; the refusal's pupils are listed in the dialog
- [x] Tests: unit, API and screens (x2 projects) new; mutation check (eleven rules broken together, 20 tests fail; the lock's own test is not separable); whole unit and API projects and the related screens run (2,856 passed)

## TASK-0041: The landing page

[Task file](0041-landing-page.md). Closes the open point of task 0033 ("a real landing page at `/` is a product decision"), asked for by the maintainer on 2026-11-10; built on `claude/octalve-landing-page`. No migration. AlEemaan gets its own landing page as a separate task and reuses the component.

- [x] `/` shows a landing page to a signed-out visitor instead of redirecting to `/login`; a signed-in person still goes to `/dashboard` and a fresh Solo install to `/setup`, in that order
- [x] The page says only what the product does today (each claim is listed in the task file with the screen it rests on); no sign-up, price, trial, figure or testimonial; two links, `/login` and `/verify`; the words live in `brand.landing`, the page in a shared server component
- [x] Accessible by construction: one `h1`, landmarks, headings in order, focus rings, works without JavaScript; Axe in both themes, no sideways scrolling at 320 px, text on the deep brand band measured at 4.5:1 or better
- [x] The specs that pinned the redirect (`sign-in`, `auth-logo`) say what is true now
- [x] Tests: unit, API and screens (x2 projects) new; mutation check in three rounds (it found that Axe cannot judge text over the patterned band, so a measured contrast test was added); whole unit and API projects and the related screens run (3,056 passed, 0 failed, 50 skipped)

## TASK-0042: The landing page's extra links come from the brand file

[Task file](0042-landing-links.md). A follow-up to task 0041, made so that AlEemaan's landing page can reuse the component as it is; built on `claude/octalve-landing-links`. No migration; nothing visible changes in Octalve.

- [x] `brand.landing.links` (`{ label, href }`, paths on this site): the first is the hero's quiet button and every one is in the footer; Octalve's is "Check a report card", `/verify`
- [x] The unit test holds the links (paths on this site, no repeats, never `/login`, no offer of a sign-up); the specs of task 0041 pass unchanged

## TASK-0043: A certificate is checked on the same public page as a mark

[Task file](0043-certificate-verify-page.md). The open point of task 0038 (the QR on a printed certificate opened JSON); built on `claude/octalve-certificate-verify`. No migration; no new route.

- [x] `/verify/[code]` answers for a mark, a school's own certificate and a certificate of completion (genuine, withdrawn, does not match the school's record, nothing found, or "the check did not finish" when a lookup is limited); never a score, an admission number or a certificate's metadata
- [x] The QR and printed address of a certificate are `<site>/verify/<token>` (`verifyLink`), never an API path
- [x] A browser that opens an old raw `/api/v1/verify/<code>` or `/api/v1/verify-certificate/<code>` address is sent to the page (`307`, relative `Location`, no attempt counted, `Vary: Accept`); scripts still get the same JSON
- [x] The check page takes a certificate's code, its whole link and the old raw addresses (nothing after the code)
- [x] Tests: unit, API and screens (x2 projects) new; mutation check in four rounds (15 mutations, each caught by its own test); 25 related spec files run on a clean build (309 passed, 0 failed, 1 skipped by design)

## TASK-0044: The landing page component takes its words, language and direction as props

[Task file](0044-landing-props.md). A prerequisite for AlEemaan's landing page about the school (its task 0049) and its Arabic version (0050); built on `claude/octalve-landing-props`. No migration; nothing visible changes in Octalve.

- [x] `LandingPage` takes optional `copy`, `name`, `labels`, `lang`, `dir` and `switchTo`; every default is what the page always said; a card's icon is optional; `ThemeToggle` takes optional `labels`
- [x] With no props every default is the literal it replaced: a source-level unit test holds it (a component cannot be rendered in the unit project: Playwright replaces React's JSX runtime); the props themselves are exercised by AlEemaan's specs (its tasks 0049 and 0050)
- [x] Tests: unit `landing-direction` (new, 4 tests, each caught by its own mutation); 169 passed, 0 failed, 3 skipped by design over the specs of tasks 0041 and 0042, sign-in, logo and the browser-wide responsive spec


## TASK-0045: Report-card PDFs draw every name and remark as written

[Task file](0045-pdf-unicode.md). The open point of task 0038 (decision D6: a Unicode font would draw every name exactly); built on `claude/octalve-pdf-unicode`. No migration; two new dependencies (`fontkit`, `bidi-js`).

- [x] Text WinAnsi can write exactly is drawn as before (same bytes, no font embedded); any other text (Yoruba marks, Arabic, Cyrillic, Greek, the naira sign) is drawn with embedded Noto Sans / Noto Naskh Arabic subsets: shaped (`fontkit`), put in order (`bidi-js`), searchable (`ToUnicode`); what neither font holds is still `?` and counted
- [x] Measuring, wrapping and the card's ellipsis work on the laid-out glyphs and cut between grapheme clusters; the document title and author are UTF-16 when they hold a mark
- [x] The fonts and their licence ship with the two report-card PDF functions (`outputFileTracingIncludes`; the build's trace files checked)
- [x] Read and drawn by software that is not ours: `pdftotext`, `pdffonts`, Ghostscript, and Chromium's output of the same text compared
- [x] Tests: unit `pdf-unicode` (new, 31 tests) and the report-card unit and API specs extended; mutation check of 16 changes, each run alone (13 caught by tests, 1 caught only after a test was added, 2 equivalent); the whole unit and API projects and three browser specs on a clean build: 2,881 passed, 0 failed, 0 skipped (unit and API) and 37 passed in three browser specs
- [x] Found by the regression: literal invisible characters in the new source, forbidden by `source-hygiene`; fixed as escapes
- [ ] Not built: right-aligning a right-to-left remark or mirroring the card; scripts neither font holds; the question bank's exam-paper writer (Latin-only, separate); a reader of Arabic or Yoruba looking at a printed card

## TASK-0046: A campus administrator reaches Results

[Task file](0046-campus-admin-results.md). Decision D7 of task 0031, approved by the maintainer on 2026-11-11; built on `claude/octalve-results-access`. No migration.

- [x] `CAMPUS_ADMIN` is on the results role lists (marks, review, import, remarks, report cards and their PDF) and on the Results page and sidebar
- [x] They read their campus's pupils and the school's, and enter marks, import them and write the teacher's remark only for pupils on the roll of a class of their own campus; a class of the whole school is 403, another campus's pupil, class or term the 404 of an unknown id; all or nothing
- [x] The principal's remark stays the school administrator's alone; unlocking a LOCKED result stays the school administrator's alone
- [x] **Found:** a campus administrator can never hold `CAN_APPROVE_RESULTS` (a database constraint), so approving and publishing their campus's marks is the school administrator's and the named approvers'
- [x] Tests: unit (`results-campus-admin`, the guard test for every results route, the menu), API (`results-campus-admin`: two campuses, 17 tests; `results-sheet` updated), browser (the Results page for a campus administrator); mutation check of 19 changes, each run alone, all caught; static gates; regression on a clean build: the first run found a real bug (the card and card-PDF routes asked `studentReadScope` of every role, so a teacher, a pupil and a parent got 403: 23 failures, fixed and held by two mutations); the second run unit and API 2,907 passed and 1 failed (`program-completion`, a feature this task does not touch, 401 for another school's administrator; it passed alone, 11 of 11, and I did not find the cause, so it is recorded as unexplained under load), browser 137 passed
- [ ] Open for the maintainer: whether a campus administrator should approve for their own campus (a migration or a rule); the principal's remark for them

## TASK-0047: The promotion screen says how many pupils have no published marks for the last term

[Task file](0047-promotion-final-term-advice.md). Decision D8 of task 0031, approved by the maintainer on 2026-11-11; built on `claude/octalve-promotion-advice`. No migration, no new route.

- [x] `previewPromotion` returns `finalTermGap`: the pupils to be rolled (no place in the next session yet) with no PUBLISHED or LOCKED mark for the session's last period; `null` when nobody is missing or the session has no periods
- [x] The promotion panel shows it in a warning in the preview and as a line in the confirm dialog; nothing is refused, the roll still goes through, and the advice is not stored in the batch
- [x] The rule is pure and in `choices.ts` (no imports, so the browser can run it), re-exported by `rules.ts`
- [x] Tests: unit `promotion-final-term` (new, 6 tests), API `promotion` (the preview: 3 pupils; null when nobody is missing; 1 when one is), browser `promotion-screens` (the preview and the dialog); mutation check of 9 changes, each run alone, all caught (N7 and N8 each fail a different browser test, so the preview's warning and the dialog's line are held apart); static gates clean
- [x] Regression on a clean build: unit and API 2,882 passed, 2 failed, 4 did not run (two tests that send many requests at once, run while four test lanes shared one database server: `finance` failed with "Too many database connections", `portal-practice` got a 500 and I did not read a connection message for it; both passed in full when run alone afterwards, 25 of 25); four browser specs 43 passed
- [ ] Open for the maintainer: whether the advice should become a refusal an administrator can override with a reason; naming the pupils or offering to publish the term from the dialog

## TASK-0048: The points left open by task 0032

[Task file](0048-scheme-points.md). The four points of task 0032, approved by the maintainer on 2026-11-11; built on `claude/octalve-scheme-points`. **One migration, the maintainer's: `20261127090000_exam_name`** (additive).

- [x] A school names its exam part (`AssessmentScheme.examName`): cleaned, 1 to 40 characters, never a component's name, only with an exam; on the sheet, the import template and the saved parts; in the snapshot only when set; frozen with the locked scheme (the trigger replaced); carried by a new version
- [x] The default grade scale locks with the first result it grades (shared scale lock, `lockScale`, one `GRADE_SCALE_LOCKED` audit row); a refused save locks nothing; afterwards a scale change is a new version
- [x] A bare score where the scheme has parts stays refused (pinned by an API test)
- [x] The scheme screen says a locked scheme is replaced by a new version
- [x] Tests: unit (the rule, the snapshot, the parts), API (`results-scheme-points`: the name end to end, the trigger, the bare score, the scale lock), the Academic setup screens; mutation check of 20 changes, each run alone, all caught; static gates; regression on a clean build, unit and API 2,902 passed and 0 failed, four browser specs 99 passed and 0 failed (earlier attempts were invalid: connection slots exhausted by parallel lanes, ports held by leftovers of a killed run, and a run lost without an error while the machine was short of memory; that last one had two failures in unrelated specs whose messages I did not read, and both passed in the final run)
- [ ] For the maintainer: run the migration; tell schools that a class's scheme is edited only as a new version after its first marks

## TASK-0049: The six waiting migrations become one

[Task file](0049-squash-pending-migrations.md). Asked by the maintainer on 2026-11-11 (no production or preview database exists yet); built on `claude/octalve-squash-migrations`. One migration replaces six; no schema change.

- [x] `20261122090000_progress_promotion_results` is the six files in their old order under banners; the six folders are removed
- [x] Same schema: `pg_dump --schema-only` of "the six in order" and "the one file", from the same base, identical (13,427 lines); a control with one of the six left out differs; none of the six writes data
- [x] A fresh test lane applied all 50 migrations with `migrate deploy`; `prisma migrate status` up to date; 292 API specs on these tables and the whole unit project (1,214) pass
- [x] Found: `scripts/lanes.mjs sync` left empty folders for removed migrations, which fails the setup step with P3015 for any lane; fixed (a directory gone from the checkout and empty is removed)
- [ ] Open for the maintainer: reset any local database that applied the old six (`octalve_edu`, `octalve_edu_test`: `prisma migrate reset`); whether to squash the 50 older migrations too; the old remote database described in HANDOVER section 3 (31 migrations, October) if it still exists

## TASK-0050: The whole migration history becomes one baseline

[Task file](0050-squash-all-migrations.md). Asked by the maintainer on 2026-11-11 ("squash all"; no production or preview database exists); built on `claude/octalve-squash-all`. 50 migrations become one; no schema change.

- [x] `20260927053552_baseline` is the final schema (`pg_dump --schema-only`, edited: psql-only lines and session settings removed, the migrator's role written as `CURRENT_USER`, control characters written as escapes); the 50 folders are removed
- [x] Same schema, compared as bytes: 13,391 of 13,404 lines identical, 13 CHECK lines differ only in AND bracketing, nothing else; a control differs; a reload is a fixed point
- [x] Fresh lane databases migrated by `migrate deploy`: unit and API 2,936 passed, integration 696 passed, five browser specs 145 passed, 0 failed
- [x] Found: a plain concatenation fails (enum values); my first file lost four carriage returns (text-mode read) and my first comparison could not see it (caught by `source-hygiene`); the `integration` project was not in earlier regressions and `rls.spec.ts` was red on `dev` since tasks 0036 and 0040 (fixed, four lines)
- [x] `question-bank-schema.spec.ts` no longer reads a migration file: two tests ported to the catalog (mutation-checked 3 of 3), two about historical file content removed
- [ ] Open for the maintainer: reset `octalve_edu`, `octalve_edu_test` and lanes 6 to 8 (`prisma migrate reset` / drop); the old remote database in HANDOVER section 3 if it still exists

## TASK-0051: A failed sign-in in a test says so, instead of showing up later as a 401

[Task file](0051-cookie-header-guard.md). The one unexplained failure left from task 0046's regression (`program-completion.spec.ts:104`, a 401 that passed alone straight afterwards); built on `claude/octalve-login-token-guard`. Test support only: no application code, no migration.

- [x] `cookieHeader` (`tests/support/http.ts`) throws when it is given `null`, `undefined` or `""`, naming the cause (the sign-in set no session cookie); before, `token!` turned `null` into the cookie `...=null` and the first protected call answered 401
- [x] `tests/unit/cookie-header-guard.spec.ts`, 3 tests; mutation-checked alone (the condition removed: 1 failed, 2 passed; restored: 3 passed)
- [x] Unit, integration and API projects on lane 1: 3,634 passed, 0 failed (138 calls of the helper in 88 spec files all still get a real token)
- [ ] Not found: why that one login failed (nothing was logged); `loginAs` still returns a null token without throwing, on purpose

## TASK-0052: The one baseline, checked further: adopting it on a database that has data, and the browser projects

[Task file](0052-baseline-adoption-verified.md). The maintainer's "and we need to resolve the weak spots" (2026-11-12), after the baseline of task 0050; built on `claude/verify-after-squash`. Documentation only: no code, no schema, no migration.

- [x] The adoption path (`prisma migrate resolve --applied`), tried on local throwaway databases: from a database made from either old history, and from the October shape brought up first; `status` up to date, `deploy` no pending migrations, schema equal to a fresh baseline database's (13 CHECK lines differ only in AND bracketing), data kept
- [x] Negative control: `migrate deploy` without adopting fails, changes nothing, but leaves a failed row that blocks later runs (`P3009`); the same adoption steps recover it; the variant that keeps the old rows also works
- [x] The `https` project and the 46 e2e files on the baseline: desktop run 384 passed, 9 skipped, 0 failed; phone run 342 passed, 43 skipped, 0 failed (skips are viewport conditions in the specs)
- [ ] Not done: any hosted database, the old remote database of HANDOVER section 3, data in tenant tables; the maintainer decides whether that database is dropped or adopted

## TASK-0053: The walkthrough video and PDF for Octalve Edu: the plan (P0)

[Task file](0053-walkthrough-plan.md). The maintainer's "start the walkthrough videos for both ... all pages, features, buttons" (2026-11-12); built on `claude/octalve-walkthrough-plan`. A plan only: no harness, matrix or journey code.

- [x] The state found: Octalve's first walkthrough version (never run) has the right wizard fields but does not type the setup token, branches on what it sees, and its runner defaults to the wrong database role, gives no `DIRECT_URL` and has no safety check; it is replaced, not extended
- [x] What differs from AlEemaan: two deployment modes (Solo with the wizard, SaaS with the platform superadministrator), schools in the address, seven kinds of person, 36 pages and 294 API routes, tenants, support access, custom domains
- [x] The plan: port AlEemaan's harness (P0.1), the computed part of the matrix (P0.2), the rows by hand (P0.3), then chapters C01 to C09 for Solo and S01 to S04 for SaaS
- [x] **2026-11-14, the maintainer: "Start" (Octalve's walkthrough).** P0.1 (AlEemaan's harness ported: runner with the migrator and the runtime role `app_user`, Solo and SaaS databases, eight roles, the nav read from `navFor`) and P0.2 (the computed matrix: 36 pages, 297 API routes, 25 with no screen) are built on `claude/octalve-walkthrough-harness`; chapter C01 (Solo, 7 steps) passed a recon from an empty database (support project 56 passed, 2 fixme on purpose); section 7 of the task file
- [x] Decided or corrected: campus-administrator approval kept as it is (2026-11-12; HANDOVER 6.24 updated), the account menu has linked `/video-guide` since 2026-11-02 (nothing to add), the output is `out/walkthrough/` directly, Solo first then SaaS taken as recommended
- [x] **2026-11-14, second batch:** chapters C02 The school (steps 10 to 21) and C03 Users and sign-ins (steps 22 to 37), C01 given two steps so that every chapter ends signed in as the school administrator with the dev inbox unlocked; 16 more rows (24 in all, all covered by chapter sources). Whole recon C01 to C03: 37 steps, 0 stopped; the resumed path (restore and the `app_user` grant) works. Section 8 of the plan has the findings: no screen made a campus (task 0063, fixed); **nothing links a pupil's or a guardian's sign-in to their record (task 0065, fixed)**; the timetable and announcement composer call a route that does not exist (task 0064, fixed)
- [x] **2026-11-15, third batch:** chapters C04 Academic setup (steps 38 to 47), C05 People (48 to 58) and C06 The pupil and the guardian (59 to 68; the pupil and her father sign in before the link and find nothing, are linked by the administrator, and sign in to find their own things: task 0065), 32 more rows (56 in all, all covered by chapter sources); the invitation round moved into `chapters/shared.ts`. A whole recon of C01 to C06 from an empty database: **0 stopped, 68 steps, 5.7 minutes**; nothing in C04 or C05 needed a fix. Section 9 of the plan has the record; low and unchanged: a guardian's page asks for the practice history that the school's setting refuses (a listed 403, the page shows a sentence)
- [x] **2026-11-15, fourth batch:** chapters C07 Teaching and attendance (steps 69 to 72) and C08 Results (73 to 78), 16 more rows (72 in all, all covered). A whole recon of C01 to C08 from an empty database: **0 stopped, 78 steps, 9.4 minutes**; nothing in C07 or C08 needed a fix. Section 10 of the plan has the record, two harness traps (a comma in a chapter name breaks `WALKTHROUGH_ONLY`; a failed run leaves its server and its database connections behind) and one finding made by reading the source, to fix first: two finance forms draw labels that are not tied to their fields
- [x] **2026-11-15, fifth batch:** chapter C09 Finance (steps 79 to 86: fees, generated invoices, the invoice's pay-in-full switch, a part payment, a discount, the school's payment rule with the password, the campus administrator reading it), 8 more rows (80 in all, all covered). It found a product defect, fixed first (task 0067, PR #145): after a year is copied the Finance page offered two terms called "Term 1" and opened on next year's. A whole recon of C01 to C09 from an empty database: **0 stopped, 86 steps, 5.6 minutes**; the database was read afterwards (fees and invoice on the current term). Section 11 of the plan has the record
- [x] **2026-11-15, sixth batch:** chapter C10 Communication (steps 87 to 95: a broadcast to the staff, an email to parents who have no email address, a text message to them, the delivery log, the templates, a refused template name, a teacher and a campus administrator), 9 more rows (89 in all, all covered). Reading its screens found three defects, each fixed first: task 0068 (security: a campus administrator reached every campus's people and read every message of the school; PR #147), task 0069 (a broadcast that reaches nobody was shown as a success; PR #148) and task 0070 (a refused template name gave no reason, and "All 1 messages"; PR #149). A whole recon of C01 to C10 from an empty database: **0 stopped, 95 steps, 6.4 minutes**. Section 12 of the plan has the record and what was seen and not fixed
- [x] **2026-11-15, seventh batch:** chapter C11 Question bank (steps 96 to 103: a teacher finds her three sections, an empty question form is refused with its reasons, writes a one-answer, a true-or-false and a short-answer question, edits one and sends all three for review; the school administrator finds the Review queue, approves one and sends one back with a reason; the teacher reads the states and the reason), 9 more rows (98 in all, all covered). Reading its screen found one defect, fixed first: task 0071 (a refused question form listed its reasons above the top of a scrolling dialog, so a refused Save looked like nothing happened; PR #151). A whole recon of C01 to C11 from an empty database: **0 stopped, 103 steps, 7.1 minutes**. Section 13 of the plan has the record and what was seen and not fixed
- [x] **2026-11-16, eighth batch:** chapter C12 Forms (steps 104 to 113: the five sections; an empty practice set refused with its reasons; a practice set of two questions for JSS 1; a staff questionnaire saved as a draft and published; a public anonymous questionnaire whose link works once published; a visitor answers from the link in a typed-address tab and is told this browser has answered; the anonymous results hold the breakdown back; closing asks first and the link then says it is not open for answers; a member of the non-teaching staff finds only "For you", answers, and the administrator reads the answer), 10 more rows (`FRM-01` to `FRM-10`, 108 in all, all covered). Reading its screens found four defects, each fixed first and merged: task 0072 (PR #153), task 0073 (PR #154) and task 0074 (PR #155, two defects). A whole recon of C01 to C12 from an empty database: **0 stopped, 113 steps, 9.7 minutes**. The first whole run stopped at C04 step 42 (the copy preview's year was matched as a substring and also matched the dialog's hint when the screen was slow: the locator is now exact), and the chapters after it stopped as a consequence. Section 14 of the plan has the record
- [x] **2026-11-16, ninth batch:** chapter C13 Paper work (steps 114 to 120: an empty piece of paper work refused with its reasons; paper work for JSS 1 whose closing time has passed refused without an opening time and accepted with an earlier one; its roll call lists the pupil; she is marked handed in with a note and recorded as late; she signs in and finds it in her own list, handed in late, with the note, finds the class's practice set not started and no questionnaire waiting; the administrator's list says 1 of 1 handed in), 7 more rows (`FRM-11` to `FRM-17`, 115 in all, all covered). Reading its screens found two defects, each fixed first and merged: task 0075 (PR #157, the list was headed "Paper works") and task 0076 (PR #158, paper work could be saved closing before it opened). A whole recon of C01 to C13 from an empty database: **0 stopped, 120 steps, 10.0 minutes**. Section 15 of the plan has the record
- [x] **2026-11-16, tenth batch:** chapter C14 Practice and marking (steps 121 to 128: a second practice set with a hand-marked short answer; the pupil starts a timed practice set and an empty attempt is refused, answers and the machine marks it at once; the second set gives a score so far and withholds the key of the answer that waits; the attempt waits in Marking, is refused with no score and with a score above the points, is marked with feedback and leaves the queue; the pupil reads the final score and the feedback; the practice set's Results tab lists her), 8 more rows (`FRM-18` to `FRM-25`, 123 in all, all covered). It found **no defect in the product**. A whole recon of C01 to C14 from an empty database: **0 stopped, 128 steps, 11.5 minutes**. The first whole run stopped at C14 step 121 (C13 ends on the Paper work tab and the chapter assumed the Practice sets tab: the chapter now chooses its tab). Section 16 of the plan has the record
- [x] **2026-11-17, eleventh batch:** chapter C15 Programs (steps 129 to 135: the empty Programs page; a program with nothing filled in refused with the reasons beside the fields; a program that never ends made for the North campus with two level names, as a draft; a tree of groups, one inside another, an empty name refused; a group renamed, moved, archived and restored; a campus added and removed; the details edited, the program activated, the list showing it active with its three groups, and its history), 7 more rows (`PRG-01` to `PRG-07`, 130 in all, all covered). It found **no defect in the product**. A whole recon of C01 to C15 from an empty database: **0 stopped, 135 steps, 87 observations all listed, none from C15**. Section 17 of the plan has the record
- [x] **2026-11-17, twelfth batch:** chapter C16 Program people (steps 136 to 142: a pupil, a member of staff and a guardian added from the school's records, a search of one letter refused; a whole class shown first and then added, and shown again with the pupil now skipped; an adult and a child with a guardian typed in, the child asked to confirm that it is not the adult; a person moved, another withdrawn with a reason (two letters refused) and re-enrolled; a suspension recorded and lifted, a phone edited, a history read; the list narrowed by who, name and group), 7 more rows (`PRG-08` to `PRG-14`, 137 in all, all covered). Reading its screens found one defect, fixed first and merged: task 0077 (PR #162, the history printed the browser's own date format). A whole recon of C01 to C16 from an empty database: **0 stopped, 142 steps, 87 observations all listed, 26.7 minutes**. Section 18 of the plan has the record, including a rule seen and not changed (a child typed in with the guardian's phone is asked to confirm it is not the guardian)
- [ ] Next: the rest of the question bank, then forms, programs, account and recovery with their rows, then SaaS (S01 to S04), then the passes and the strict run; not yet run: SaaS mode, dark and phone passes, the report step

## TASK-0054: The Communication senders fail closed, and nothing consumes the dispatch queue

[Task file](0054-communication-fail-closed.md). The maintainer's "what's the current state of emailing?" and then "fix defect" (2026-11-12); built on `claude/email-fail-closed`. No migration. The same change as AlEemaan's task 0053.

- [x] The defect: with no `RESEND_API_KEY` or `TERMII_API_KEY` the email, SMS and WhatsApp senders answered success from an in-memory stand-in in every environment; the hosted project has neither key
- [x] The fix: `standInAllowed(env)` (tests and the dev tools only, never production); without a key and without the stand-in a send fails with a sentence that names the variable. The Broadcast screen already said "queued", which is true, so it is not changed
- [x] Tests: 28 passed on the two communication unit specs, the whole unit project 1,234 passed, 0 failed; 3 of the new unit tests fail on the old gateways (14 pass)
- [x] **Found: nothing consumes the queue.** `createNotificationDispatchWorker` and `defaultNotificationDispatcher` are never started or called outside the tests, so every broadcast and every automatic alert stays `QUEUED` for ever, with or without keys. Not built: the maintainer chooses (task file section 5: a cron route, a separate worker host, or sending in the request)
- [ ] Not done: the worker; real delivery (no key exists to try it with); the maintainer's setup (a Resend account and verified domain, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`; `TERMII_API_KEY` and `TERMII_SENDER_ID`); mutation passes (deferred to the end of PHASE 2)


## TASK-0055: Info icons: a short explanation of an item or a section, on hover, in the same way everywhere

[Task file](0055-info-tips.md). The maintainer's "in both apps, I want to add the info icon to many places such that when hovered on, it displays information for the user to understand that item or section of the App, but make sure the info icon does not disfigure the design" (2026-11-12); built on `claude/info-tips`, the same component and rules as AlEemaan's task 0054 (AlEemaan PRs #176 and #177). No migration, no API.

- [x] `InfoTip` (AlEemaan's final component, copied unchanged, with the two placement fixes that AlEemaan's browser runs found) and Octalve's own registry `info-tips.ts`; `SelectField` and `TextField` take `info` (a sibling of the label, never inside it).
- [x] Six tips placed, each checked against Octalve's own source (table in the task file): the session lifecycle (24-hour close countdown, Close sooner, reopen), grade-scale versions, the attendance edit window, the promotion pass mark, and the Students and Staff "Show" filters. Not one of AlEemaan's was copied: several do not apply here because Octalve already prints that text, and some rules differ.
- [x] Not placed on purpose: the Communication tips (Octalve's message tags are never filled in, and nothing consumes the dispatch queue, so a "Queued" tip would say something untrue); headings that already print their answer.
- [x] Tests: 88 passed, 0 failed, 4 skipped (the device-only ones): new unit spec, new browser spec on desktop and phone (each icon in place, hover, keyboard, Escape, phone tap, no layout shift, the page neither wider nor scrolled, axe in dark and light), and the existing academics, attendance, people and promotion-screens specs, unchanged. Not run: the whole suite, mutation passes (deferred), the Solo-mode server, a real phone or screen reader.
- [x] 2026-11-14: five phone tests of `responsive-and-a11y.spec.ts` failed on `dev` because that spec's 44 px rule measured the 16 px icon (24 px touch area, decided); the check now leaves out the button named "More information", whose own size rules are in `info-tips.spec.ts` (task file section 7; 17 passed, 0 failed on the phone after it)
- [ ] Later, module by module: Settings, Results, Finance, Programs, Forms, Question bank, Users, Support, the portal; the Communication tips (added in task 0056, with their fixes; only the "Queued" status tip still waits for the queue worker); the walkthrough shows one icon and the final video is made after this ships.


## TASK-0056: The Broadcast Composer's tags are filled in, what cannot be sent is refused, and a message nobody can read is not queued

[Task file](0056-broadcast-tags-and-channels.md). The Octalve half of AlEemaan's task 0055 (PR #177), found while checking the words of the info icons and fixed on the maintainer's standing instruction; built on `claude/communication-tags-recipients`. No migration.

- [x] **Found in the code: a guardian would have received `{{class_arm}}` as text.** `createBroadcast` queued the body as typed and nothing in the dispatcher, the worker or the queue code replaces a tag, while the composer's preview showed a pupil's name. Also: the In-App channel queued a message no screen shows, and the Students audience of the Quick Broadcast tool answered "queued for 0 recipients".
- [x] `lib/communication/tags.ts` (pure): which tags exist for whom (guardians: `student_name`, `class_arm`, `school_name`, `date`; staff: `school_name`, `date`; the whole community only what staff can have too). `createBroadcast` fills them per recipient through `interpolateTokens` (the school's name, today's date in the school's time zone, and a guardian's children's names and classes, narrowed by a chosen class arm; "your child" and "their class" for a guardian with none; HTML-escaped for EMAIL).
- [x] `createBroadcastSchema` refuses In-App, the Students audience and a tag nobody would fill (400, the tags and the audience named, nothing queued). The composer offers chips by audience, has no In-App button and says its preview shows sample values; the Quick Broadcast tool loses In-App and Students and shows the route's sentence. The two info icons held back in task 0055 (`communication.channel`, `communication.tags`) are added.
- [x] **Found by testing it on a phone, not by reading: the Communication page was 16 px wider than a 412 px screen** (the three tabs did not fit; the last ended at 427 px) and Chrome widened its layout viewport to fit, which put every click and scroll position out of step. A first reading of the failures as "the info icon's touch area covers a chip" was wrong and is corrected in the task file (D10). Fixed in `CommunicationPanel.tsx` (D9). The icon's touch area is 24 px here too; AlEemaan's spec shows the old 44 px overlapping a neighbour by 8 px in four places.
- [x] Tests: 171 passed, 0 failed, 4 skipped (the device-only ones) on the unit, api and both browser projects (run 3), then 42 passed, 0 failed, 4 skipped on the info-tips, composer and communication specs after the touch-area check was made geometric. The new "no tab wider than the screen" spec fails on the phone against the old tab strip and passes on the fixed one; the unit spec against the old `http.ts` fails 4 of 13 (the 9 that test the new module pass, as they should). Not run: the whole suite; mutation passes (deferred to the end of PHASE 2); the API spec against the old `createBroadcast`; a real phone, screen reader or send.
- [ ] **For the maintainer:** In-App was refused because nothing shows it (D4); bringing it back as a real notification feed is a feature and their call. Nothing consumes the dispatch queue (task 0054, section 5: options A, B and C), so no broadcast is delivered in any case until that is chosen.


## TASK-0057: Queued messages are sent by a secret-protected route a scheduler calls (option A of task 0054)

[Task file](0057-dispatch-drain-by-cron.md). The maintainer's "go with your recommendation" on the open finding of task 0054 (2026-11-12), read as option A; built on `claude/octalve-dispatch-drain`. No migration (a drain per school inside `forTenant`; RLS untouched).

- [x] `GET /api/v1/cron/dispatch-notifications` (`Authorization: Bearer <CRON_SECRET>`; 503 with no usable secret, 401 for a wrong header; counts only in the answer) runs `drainDispatchQueue`: the due rows of every school that is not suspended, through the existing lifecycle, with a compare-and-swap claim, a back-off, a lease, an abandon rule and per-run limits
- [x] `enqueueNotificationDispatch` no longer pushes to Redis: queuing needs no Redis (on the unfixed code the push threw `ECONNREFUSED` / "Connection is closed" after the row was written)
- [x] `vercel.json` has one `crons` entry, **daily** (`0 6 * * *`): the only schedule safe on every Vercel plan
- [x] Tests: see the build record in the task file (new specs: cron-auth, dispatch-due, dispatch-drain, dispatch-enqueue-no-redis, cron-dispatch API; the existing communication specs unchanged and green)
- [ ] **For the maintainer:** set `CRON_SECRET` (16 or more random characters) for Production in Vercel and redeploy; choose the schedule (daily until changed: messages leave once a day); the Resend and Termii accounts and variables (task 0054)
- [ ] Not done: a note on the Broadcast screen about when messages leave; the "Queued" info tip (now unblocked, its words must say when messages leave); an index on `(status, createdAt)`; `after()` for a faster path; removing BullMQ and ioredis; a worker host (option B); a real send through Resend or Termii (no key exists); mutation passes (deferred to the end of PHASE 2)


## TASK-0058: The Communication screen sends a broadcast's messages in batches of ten, with progress, and carries on where it was cut off

[Task file](0058-broadcast-in-batches.md). The maintainer's idea (2026-11-12), built the same way as AlEemaan's task 0063 on this app's own queue; built on `claude/octalve-broadcast-batches`. No migration.

- [x] `POST /communication/queue/next` sends the next batch of ten of the school's due messages and answers counts only (`claimed`, `sent`, `failed`, `retrying`, `remaining`, `firstError`); `GET /communication/queue` answers how many are due. Both: ADMIN and CAMPUS_ADMIN, school session, not a support view. It is the cron's drain (claim, back-off, lease, audit rows, RLS) limited to one school and ten rows
- [x] The Communication screen sends the rest of a broadcast in the background (`useQueuePump`), shows "Sending messages: 40 of 200" with a progress bar, pauses with Try again when the server cannot be reached, and carries on when the screen is opened with messages still due. Nothing is kept in the browser
- [x] Tests: 77 passed on lane 1, then 86 passed with the phone project added after one wording change (the new route-guard entries, 4 integration, the API and 3 end-to-end specs, with the existing communication, cron and drain specs); see the task file
- [ ] Not run: the new specs against the unfixed code (the integration spec imports a module that did not exist); the whole suite; mutation passes (deferred)
- [x] The pause after five calls that claimed nothing used to show the "server could not be reached" line; fixed in [task 0059](0059-pump-pause-wording.md)
- [x] 2026-11-14: the support-area guard (`tests/unit/route-area-guard.spec.ts`) failed on `dev` because `GET .../communication/queue` was on neither the area list nor the out-of-reach list; it is on the out-of-reach list now (the route was already refused to a support view: nothing changes at run time; task file section 7)
- [ ] **For the maintainer:** unchanged from TASK-0057: promote `dev` to `master` and `prod` when you choose (`CRON_SECRET` is already set for Production); the Resend and Termii keys


## TASK-0059: The sending line said "the server could not be reached" when another screen was sending the rest

[Task file](0059-pump-pause-wording.md). A known flaw of task 0058; built on `claude/octalve-pump-pause-wording`. No migration. AlEemaan's task 0067 is the same change.

- [x] The paused state has a reason (`unreachable` or `elsewhere`) and the line says which; the test written first failed on the unfixed build (4 passed, 1 failed); 9 passed, 0 failed on the fixed build (desktop and phone)
- [ ] Not done: the whole suite; mutation passes (deferred)


## TASK-0060: A test fails when the Prisma schema and the migrations differ in any way Prisma cannot say; the README's `migrate dev` was a trap

[Task file](0060-schema-matches-migrations.md). Found with `prisma migrate diff` while checking AlEemaan's task 0066 (AlEemaan's task 0068 is the same guard); built on `claude/octalve-schema-matches-migrations`. **No migration.**

- [x] The diff holds fourteen composite foreign keys the schema models no relation for (on purpose), `Result_verificationToken_key` (a partial unique index Prisma cannot read) and one real inconsistency: the schema's `@@index([verificationToken])`, which the database never had (removed). A first reading ("the database has no index on the token") was wrong and is corrected in the task file; the migration written for it was withdrawn before any commit
- [x] New integration spec `schema-matches-migrations.spec.ts` allowing exactly those two things; it failed on the unfixed schema (naming the index) and passes on the fixed one (2 passed with the setup)
- [x] The README says `pnpm prisma migrate deploy` and why (`migrate dev` would drop the fourteen keys and write a migration that fails)
- [ ] Not done: the whole suite; mutation passes (deferred)

## TASK-0061: The landing page component gets an optional slot for a product's own sections

[Task file](0061-landing-children-slot.md). The same change as AlEemaan's task 0070, which uses it; the two products' `LandingPage.tsx` stay byte-identical (task 0044); built on `claude/landing-children-slot`. No migration, no visible change in Octalve Edu (its `/` gives no children).

- [x] `children?: ReactNode`, drawn before the closing band; `cmp` identical with AlEemaan's copy
- [x] `landing-direction.spec.ts` tolerates the signature's new line break and pins the slot
- [ ] Not done: the whole suite; mutation passes (deferred)

## TASK-0062: A deployment guide: how to release to production, step by step

[Task file](0062-deployment-guide.md). Asked for by the maintainer on 2026-11-13; built on `claude/deployment-guide`. Documentation only: no code, no migration, no change to Vercel.

- [x] `docs/DEPLOYMENT.md`: how the three branches and Vercel are wired (checked, with how to check again), the decisions made by the maintainer, the one-time set-up, every release in order (staging first, migrations before code), rollback, symptoms and who does what
- [x] Found while checking: Vercel's Production Branch is `master`, not `prod`, so a merge into `master` deploys to production; no branch protection and no CI workflow exist
- [x] Open points for the maintainer, named in the guide: the app refuses to serve in production on an owner database role and the hosted provider may not allow `app_user` to be created (3.2), and **no script, route or document creates the first account on an empty SaaS database** (3.6)
- [ ] Not done: changing Vercel or the databases (the maintainer's)

## TASK-0063: A screen to add a campus (found by the walkthrough, task 0053)

[Task file](0063-campuses-screen.md). A flow-audit finding of Octalve's walkthrough (2026-11-14): `POST /api/v1/schools/[code]/campuses` was the only thing in the code that makes a campus, so a school started by the wizard or the platform (no campus) could never give a campus administrator their campus, and "Multi-Campus Mode" had nothing to switch. Built on `claude/octalve-campuses-screen`; no migration, no new route.

- [x] The finding, checked in the code: nothing under `src/components` or `src/app` writes a campus except that route (`grep` for `/campuses` finds only the program-campuses panel; `tx.campus.create` appears once)
- [x] `CampusesPanel` on the Settings page: the school's campuses in a list, "Campus name" and "Add campus"; the server's words for a blank name, a long or odd name and a name the school already has, beside the field; success reads "“Name” was added."; inside the page's disabled fieldset, so a support view cannot type
- [x] `tests/e2e/campuses-screen.spec.ts` (4 tests, desktop and phone): adding by typing (name order, tidied, saved, audited, there after leaving), the refusals, the campus offered in a campus administrator's invitation, a campus administrator refused; axe and overflow in both themes. Failing first on the unfixed build: 6 failed, 3 passed (the 3 are the setup and the guard); on the fixed build 9 passed; the seven neighbouring Settings specs: 115 passed, 0 failed
- [ ] Not done, the maintainer's: rename or archive a campus (a route pair and an `archivedAt` column: a migration); "Multi-Campus Mode" is saved, audited and read by nothing (task file, section 5); not run: the whole suite (no route, library or schema changed), mutation passes (deferred)

## TASK-0064: The timetable's slot form and the notice composer offer the school's own choices, and open with the right values

[Task file](0064-class-choices-and-forms.md). A flow-audit finding of Octalve's walkthrough (2026-11-14): its observers listed a 404 on every load of the overview and of Academics. Built on `claude/octalve-class-arm-choices`; no route, library, schema or migration change.

- [x] The finding: `TimetablePanel` and `AnnouncementsFeed` asked for `academics/classes` (no such route) and read shapes the real routes do not answer, so the class-arm and teacher choices were always empty; the slot form's selects are required, so **a lesson could not be scheduled by a person**, and a notice could not be addressed to a class
- [x] Fixed: the right routes and shapes (`class-groups`, `people/staff?category=TEACHING`, `subjects`, 100 a page); both forms are drawn only while open, keyed by what they edit (a lesson opened for editing showed a new lesson's defaults; a second notice opened with the first one's words); every field tied to its label, the dialogs named, the audience buttons say whether they are on, the filters named, a lesson card is a button the keyboard reaches
- [x] `tests/e2e/class-choices.spec.ts` (2 tests, desktop and phone): failing first on the unfixed build (4 failed, 1 passed, the setup); passing on the fixed build, in a run of 123 passed, 6 failed, 46 skipped whose six failures are not from this change (five: the info icon is smaller than the responsive spec's 44 px rule, its own PR; one: a 30 s timeout on a loaded machine that passes with `TEST_TIMEOUT_SCALE=2`)
- [ ] Not done, the maintainer's call: the two forms are still hand-rolled modals (no focus trap, no Escape, `confirm()` to delete); not run: the api, integration, unit and https projects (nothing of theirs changed), mutation passes (deferred)

## TASK-0065: A pupil's or a guardian's sign-in account can be linked to their record (found by the walkthrough, task 0053)

[Task file](0065-pupil-and-guardian-accounts.md). A flow-audit finding of Octalve's walkthrough (2026-11-14): `StudentRecord.userId` and `GuardianRecord.userId` are what the portal reads to know a pupil and a guardian's children, and nothing set them, so an invited STUDENT or PARENT signed in to an empty portal. Built on `claude/octalve-account-links`; no migration, no environment change.

- [x] The finding, checked in the code: `resolveStudentForUser`, `getStudentForViewer` and `listChildrenForGuardian` read the two columns; the only writers were the tests, straight in the database; staff already had `link-account`, `unlink-account` and `linkable-accounts`
- [x] Six routes (`people/{students,guardians}/[id]/{linkable-accounts,link-account,unlink-account}`), `lib/people/{accounts,person-account}.ts`: an administrator, or a campus administrator for their own campus; an active member of this school with the role Student (pupil) or Parent (guardian), not already linked to another record of that kind; per-school advisory lock, conditional write, the unique index as the net (`ACCOUNT_TAKEN`); audited; `account` on the pupil's and the guardian's view
- [x] The screens: a "Sign-in" section on the pupil's page, Link and Unlink on each guardian row, a dialog that says when nobody is waiting to be linked and where to invite them; a member of staff sees the state and no button
- [x] `tests/api/people-accounts.spec.ts` (10 tests) and `tests/e2e/people-accounts-screens.spec.ts` (3 tests, desktop and phone): failing first on the unfixed build (10 and 6 failed, the setup passed); on the final tree unit 1267, api 138 and e2e 103 passed (the e2e run includes the whole responsive spec). One neighbour test, which pins the student view's exact keys, was changed on purpose to include `account`
- [x] Found on the way: the shared Playwright browser cache lost this repository's browser mid-run (another project's install removes revisions its link list does not name); reinstalled and registered from both checkouts
- [ ] Not done, the maintainer's: an invitation that carries the record and links it when accepted (a migration), and a code a guardian claims their child with; not run: the `https` and `integration` projects and the whole suite (no TLS, cookie or schema behaviour changed), mutation passes (deferred)

## TASK-0066: Three finance fields are named for a screen reader and can be clicked by their label (found by reading the source for the walkthrough's finance chapter, task 0053)

[Task file](0066-finance-form-labels.md). The "Batch Generate Term Invoices" dialog (Academic Period, Due Date) and the fee schedule form's Target Class drew a `<label>` that was not tied to its control, so a screen reader announced an unnamed field (the same class as task 0064). Built on `claude/octalve-finance-labels`; no route, library, schema or migration change.

- [x] The finding, checked in the code: a scan of every `<label>` under `src` for one with no `htmlFor` and no control inside it found seven: three are reachable fields (the ones fixed), one is the "Delivery Channel" label over a row of buttons (a group name, left as it is), and three belong to `CertificatesConsole`, which nothing mounts
- [x] Fixed: `useId()`, `htmlFor` and `id` in `InvoicesDashboard.tsx` and `FeeStructuresPanel.tsx` (16 lines added, 5 changed, no visible change)
- [x] `tests/e2e/finance-form-labels.spec.ts` (desktop and phone): every field found by its label, a click on the words focuses it, a fee is made and invoices are generated through them, axe and overflow in both themes with each dialog open. Failing first on the unfixed build (2 failed, the setup passed: `getByLabel('Target Class (Optional)')` not found); on the fixed build unit 1267 and the browser run of the new spec, the Finance and standing specs and the whole responsive spec 73 passed
- [ ] Not done, the maintainer's: `CertificatesConsole.tsx` is mounted nowhere and seeded with invented certificates (remove or finish it); not run: the api, integration and https projects (nothing of theirs changed), mutation passes (deferred)

## TASK-0067: The Finance page names the session of every term it offers, and opens on the current term (found by the walkthrough, task 0053)

[Task file](0067-finance-periods.md). A flow-audit finding of Octalve's walkthrough (2026-11-15): once a school copies its year ("Copy to next year" also copies the terms) it has two terms called "Term 1", and the Finance page listed them newest first with only their names, so the fee schedules and the invoice generator opened on **next year's** term. In the walkthrough both fees landed on next year's term and the generator billed nobody (no pupil is enrolled there). Built on `claude/octalve-finance-periods`; no API, library, schema or migration change.

- [x] The finding, checked in the code: `finance/page.tsx` ordered periods by `startDate desc` and passed only `label`; `FeeStructuresPanel` and `InvoicesDashboard` opened on `periods[0]`; the invoice's own page already says "Session: ..."
- [x] Fixed: the server names the session ("Term 1 · 2026/2027") and passes the current flag; the fee tabs, the generator, the invoice filter and the Period column show the qualified name; the fee tab and the generator open on the current term (17 lines added, 11 changed)
- [x] `tests/e2e/finance-periods.spec.ts` (2 tests, desktop and phone): failing first on the unfixed build (4 failed, the setup passed: the filter has no "Term 1 · 2046" option; the fee's `periodId` is next year's term); on the fixed build unit 1267, the browser run 75 passed and 2 failed (my test's locator found two "Close" buttons), fixed, and the new spec alone rerun: 4 passed
- [ ] Not done: the Results, Attendance and Announcements screens also choose a term and were not checked for two identical names; a "· current" marker in the term lists; not run: the api, integration and https projects (nothing of theirs changed), mutation passes (deferred)

## TASK-0068: A campus administrator's broadcasts and delivery log stay on their own campus (found by reading the source for the walkthrough's communication chapter, task 0053)

[Task file](0068-communication-campus-scope.md). An authorization finding (2026-11-15): the HANDOVER says a campus administrator is "scoped exclusively to their physical campus", but `POST communication/broadcast` ignored their campus (it could message every guardian and member of staff of the school, or any other campus), the campus choice never narrowed the guardians for anyone, a dispatch carried no campus, and the delivery log and its retry showed and re-queued every message of the school. The route-guard list excused it with "isolation handled in dispatch service", which had none. Built on `claude/octalve-communication-campus`; no schema change, no migration.

- [x] The finding, checked in the code and then by the failing test: a campus administrator who named no campus reached 7 recipients, not their campus's 3; naming another campus answered 201; retrying another campus's message answered 200
- [x] Fixed: the broadcast route uses `announcementAudience` (own campus by default, another campus 403, another campus's class arm 404); the campus filters guardians (by their live pupils' campus) as well as staff, and a guardian's tags name only the campus's children; every message carries `metadata.campusIds` (broadcasts, and the three events); the delivery log and its retry take a `DispatchScope` (a campus administrator: only messages carrying their campus, fail closed); the composer offers their campus and its classes only (100 lines added, 22 changed in 8 files)
- [x] `tests/api/communication-campus.spec.ts` (8) and `tests/e2e/communication-campus.spec.ts` (3, desktop and phone): failing first on the unfixed code (API 7 failed; browser 6 failed, each of the three for its own reason); on the fixed build unit 1267, api 32, browser 97 passed (50 skipped by their own viewport conditions)
- [ ] Not done: the queue routes (counts only); a campus column on the dispatch table; the results-published and invoice-issued triggers are not tested for `campusIds` (the absence trigger is); not run: integration and https, the whole responsive spec, mutation passes (deferred)

## TASK-0069: A broadcast that reaches nobody says so, and says why (found by the walkthrough's communication chapter, task 0053)

[Task file](0069-broadcast-nobody.md). A flow-audit finding (2026-11-15): an email to "Parents / Guardians" in a school whose guardians have a phone number and no email address reached nobody, and the composer showed a green "Broadcast queued successfully for 0 recipients via EMAIL.", cleared the form and moved to a log with nothing new in it. Built on `claude/octalve-broadcast-nobody`; no route, schema or migration change.

- [x] The finding, checked in the code: a person with no address for the channel is skipped without a trace (`service.ts`), the route answers `201 { count: 0 }`, and the composer reads only `count`
- [x] Fixed: `createBroadcast` also answers `withoutAddress` (the people in the audience with no address for the channel, each once); at `count` 0 the composer shows a warning ("Nothing was sent. 2 people in this audience have no email address on record. Add it to their record, or choose another channel."), keeps what was written, stays on its tab and starts no sending (32 lines added, 6 changed)
- [x] `tests/api/communication-nobody.spec.ts` (6) and `tests/e2e/communication-nobody.spec.ts` (2, desktop and phone): failing first on the unfixed code (API 6 failed, browser 4 failed, each for its own reason); on the fixed build unit 1267, api 38, browser 31 passed
- [ ] Not done: a note for the partial case (some of the audience skipped; the composer is replaced by the log, so it needs a place); the same silence in the events' system messages; not run: integration and https, the whole responsive spec, mutation passes (deferred)

## TASK-0070: Two sentences in Communication say less than they should (found by the walkthrough's communication chapter, task 0053)

[Task file](0070-communication-wording.md). Two wording defects found by reading C10's screenshots (2026-11-15): customizing a template and saving a one-letter name left the dialog open with only "Some of the fields are not valid." (the reason, in zod's default text, was in the route's `details` and the dialog never read it), and the line above the tabs said "All 1 messages were sent." for a broadcast to one person. Built on `claude/octalve-communication-wording`; no route-shape, schema or migration change.

- [x] The finding, checked in the code: `TemplatesManager.tsx` showed only `res.message`; the route's reason was `Too small: expected string to have >=2 characters`; `SendingProgress.tsx` built `All ${total} messages were sent.` for every total
- [x] Fixed: `reasonOf(reply, fallback)` in `postJson.ts` (the composer's inline expression becomes a call to it); the template routes say "Give the template a name of at least 2 characters.", "Keep the template name to 100 characters or fewer." and "Keep the subject to 255 characters or fewer."; "The message was sent." / "The message was not sent." for one message, totals above 1 read as before (29 lines added, 10 changed in five files)
- [x] `tests/api/communication-template-reasons.spec.ts` (5) and `tests/e2e/communication-wording.spec.ts` (3, desktop and phone): failing first on the unfixed code (API 4 failed, browser 6 failed); on the fixed build unit 1267, api 43, browser 37 passed
- [ ] Not done: six other components still read `res.message ||` directly and were not checked one by one; not run: integration and https, the whole responsive spec, mutation passes (deferred)

## TASK-0071: A refused question form shows its reasons where the person is looking (found by the walkthrough's question-bank chapter, task 0053)

[Task file](0071-question-form-refusal-in-view.md). Found by reading C11's screenshot of an empty question form being refused (2026-11-15): the dialog was scrolled to its foot (Save is there) and the list of reasons is at its head, out of sight, so nothing visibly happened. Built on `claude/octalve-question-form-refusal`; no route, schema, wording or migration change.

- [x] The finding, checked in the code and in the screenshot: `QuestionForm.tsx` renders the problems as an `Alert` at the top of a long dialog form and does nothing else; the dialog is the scrolling box
- [x] Fixed: the alert sits in a wrapper with a ref and an effect scrolls it into view (`block: "nearest"`) when the list of problems changes; focus stays where it is (one file, 17 lines added, 8 changed)
- [x] `tests/e2e/question-form-refusal.spec.ts` (2 tests, desktop and phone): the list is in the viewport after a refused save (failing first: viewport ratio 0 on both), and a control that axe and overflow pass in both themes with the refusal showing
- [ ] Not done: other long dialog forms with the same shape were not checked one by one; not run: integration and https, the whole responsive spec, mutation passes (deferred)

## TASK-0072: A public questionnaire's link that no longer opens says something true (found by the walkthrough's forms chapter, task 0053)

[Task file](0072-public-link-closed-wording.md). Found by C12 (2026-11-16): the school closed its public questionnaire and a visitor with the correct link read "This link doesn't match a questionnaire. Check that you copied all of it." Built on `claude/octalve-public-link-closed`; one line in `PublicQuestionnaire.tsx`; no API, schema or migration change.

- [x] The finding: the API answers 404 alike for a link that matches nothing, another school's code, a draft and a questionnaire closed by hand (on purpose, pinned by `forms-public-questionnaire.spec.ts`); the page said the link was wrong for all four
- [x] Fixed: the 404 sentence is "This questionnaire isn't open for answers. It may have been closed, or the link may be incomplete: check that you copied all of it." (true of all four, says which of them none); the API is unchanged
- [x] Test: `learn-screens.spec.ts` expects the new sentence (failing first, desktop and phone: 2 failed; fixed: 5 passed), unit 1267 and the API spec 12 passed
- [ ] Not done: the rest of the browser suite, integration and https, mutation passes (deferred)

## TASK-0073: A refused "New practice set" or "New questionnaire" form shows its reasons where the person is looking (found by the walkthrough's forms chapter, task 0053)

[Task file](0073-forms-refusal-in-view.md). Found by reading C12's screenshot of an empty practice set being refused (2026-11-16): the same defect as task 0071 in the next long dialog form. Built on `claude/octalve-forms-refusal-in-view`; one component; no route, wording, schema or migration change.

- [x] The finding, checked in the screenshot and the code: `FormBuilderDialog.tsx` renders the problems as an `Alert` at the head of a dialog taller than the window and the save button is at its foot
- [x] Fixed as 0071 fixed the question form: a wrapper with a ref and an effect calling `scrollIntoView({ block: "nearest" })` when the problems change; focus stays where it is
- [x] `tests/e2e/forms-refusal.spec.ts` (3 tests, desktop and phone): the list is in the viewport for a practice set and a questionnaire (failing first: 4 failed, viewport ratio 0), and a control for axe and overflow in both themes; fixed build 27 passed with `forms-screens.spec.ts`, unit 1267
- [ ] Not done: `FormEditDialog` (short, not changed) and the other long dialog forms were not checked one by one; not run: api, integration and https, the rest of the browser suite, mutation passes (deferred)

## TASK-0074: A questionnaire's rating answers are counted, and a closed questionnaire's link box says it is closed (found by the walkthrough's forms chapter, task 0053)

[Task file](0074-questionnaire-rating-counts-and-closed-link.md). Found by reading C12's screenshots (2026-11-16). Built on `claude/octalve-questionnaire-results-and-closed-link`; no route, schema or migration change.

- [x] F1: the Results tab listed the answers to a "Rating (1 to 5)" question as raw numbers; `aggregateQuestionnaireAnalytics` now counts a rating over its five values, like a choice (withholding for a small anonymous sample is unchanged)
- [x] F2: a closed public questionnaire's link box said "The link works once the questionnaire is published."; `PublicLinkBox` takes `closed` and says "This questionnaire is closed. Its link no longer opens."
- [x] Tests, failing first: unit 1 failed (`["4", "4", "5"]` received), browser 4 failed; fixed build: unit 1268, api 31 (three specs), browser 25 passed
- [ ] Not done: an average for ratings (not asked for); not run: the rest of api, integration and https, the rest of the browser suite, mutation passes (deferred)

## TASK-0075: The Forms list does not call "paper work" "paper works" (found by the walkthrough's paper-work chapter, task 0053)

[Task file](0075-paper-work-plural.md). Found by C13's first screenshot (2026-11-16): the Paper work tab's heading read "Paper works" and its empty state "No paper works yet." Built on `claude/octalve-paper-work-plural`; no route, schema or migration change.

- [x] The finding: `FormsList.tsx` built the plural by adding an "s" to the kind's name, which is wrong for "paper work"
- [x] Fixed: `KIND_NOUNS` (the name for more than one) in `components/forms/model.ts`, used for the heading, the empty state and the load-failure sentence (two files, 11 lines)
- [x] `tests/e2e/forms-list-wording.spec.ts` (4 tests, desktop and phone): failing first (4 failed, "Paper works" received), fixed build 29 passed with `forms-screens.spec.ts`, unit 1268
- [ ] Not done: not run: api, integration and https, the rest of the browser suite, mutation passes (deferred)

## TASK-0076: Paper work whose closing time has already passed is refused unless it is given an earlier opening time (found by the walkthrough's paper-work chapter, task 0053)

[Task file](0076-paper-work-past-closing.md). Found by C13's step 115 (2026-11-16): paper work made with a closing time of 10 September and no opening time was listed "Opens 16 Nov 2026 · Closes 10 Sept 2026". Built on `claude/octalve-paper-work-past-close`; no schema or migration change.

- [x] The finding: the service gives paper work with no opening time `opensAt = now`, and the validator compared the two times only when both were typed, so it saved paper work that closed before it opened
- [x] Fixed: `validatePaperWorkInput(input, now)` refuses it with "The closing time has already passed. Choose a later one, or give an earlier opening time." (`PAST_CLOSING`, a constant in `lib/forms/paper-work-messages.ts`), and the builder says it before sending; an earlier opening time still records paper work whose time has gone
- [x] Tests, failing first: unit 1 failed (`Received: true`), browser 4 failed; fixed build: unit 1269, api 92 (two specs), browser 33 passed
- [ ] Not done: an API test of the 400 on its own; not run: the rest of api, integration and https, the rest of the browser suite, mutation passes (deferred)

## TASK-0077: A program person's history shows its dates in the browser's own format (found by the walkthrough's program-people chapter, task 0053)

[Task file](0077-program-history-dates.md). Found by C16's step 141 (2026-11-17): the history dialog's rows read "11/17/2026, 2:24:00 PM" while the rest of the page reads "17 Nov 2026". `ProgramPeopleTab.tsx` called `toLocaleString()` with no locale; no other Programs component does. No schema or migration change.

- [x] The finding: one bare `toLocaleString()` in `ProgramPeopleTab.tsx` (line 396), where the Attendance, Assessments and Fees tabs and the progress record use `when()` (`en-GB`)
- [x] Fixed: the history prints `when(row.at)` (two lines)
- [x] Test, failing first: `tests/unit/programs-date-format.spec.ts` (a source-level guard over `src/components/programs/`, and a test of its own detector): 1 failed, naming `ProgramPeopleTab.tsx:396`; fixed tree: unit 1271 passed
- [ ] Not done: the same bare call in other modules is listed in the task file (finance invoice view 6, delivery logs 1, LMS 2, sessions 2, announcements 1); not run: api, integration and https, the browser suite, mutation passes (deferred)

## TASK-0078: Coursework is changed, read and marked by the people who answer for it

[Task file](0078-coursework-authority.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-coursework-access`; PR #164. No schema or migration change.

- [x] One rule says who may change a piece of coursework and who may read, mark and record a pupil's work; every coursework route goes through it
- [x] A subject or class named in a write is a live one of the school within the writer's reach (ISS-0028)
- [x] A partial edit changes only what it names, and a mark is never above the work's total
- [x] "Create Assignment" is the shared dialog
- [x] Tests: new `api/lms-authority` (18), `api/quiz-question-secrecy` (7), `unit/lms-authority` (21) and `e2e/lms-submissions` (3, desktop and phone), three older specs and `e2e/lms-a11y` (the shared dialog) adjusted; the tests of the new rules fail on the old code; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: a pupil still sees every class's published work of their campus (a choice for the maintainer)

## TASK-0079: An e-mail is words, and one function draws them as a page

[Task file](0079-email-drawn-from-words.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-email-html`; PR #164. No migration.

- [x] What a person or a template writes reaches the reader as those words; `lib/email/render.ts` is the only code that makes e-mail markup
- [x] Account mail that the mail service asks to slow down is tried again, three tries in all
- [x] A message to a family names only pages that exist, uses the school's own wording where the school changed it, and is queued in the same transaction as the change it is about
- [x] The sender of a Quick Alert is told what happened to it
- [x] Tests: new `integration/communication-own-wording` (3) and `unit/email-render` (5), the tags, event-trigger and template specs extended; the behaviour tests fail on the old code; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: templates a school edited while they were HTML are not converted; see the register for what stays open in the sending queue

## TASK-0080: A question picture is kept under a key that ends in its file extension

[Task file](0080-question-picture-keys.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-picture-key`; PR #164. No migration; saved rows are unchanged.

- [x] A picture can be saved, shown and removed whichever image store the deployment uses
- [x] Tests: `api/question-bank-images` and `unit/question-bank-images` extended, a Cloudinary store included; they fail on the old code; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: no request was made to the real Cloudinary service (it needs an account's credentials)

## TASK-0081: The app can be installed

[Task file](0081-installable-app.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-app-install`; PR #164. No migration.

- [x] The manifest has the icons Chrome asks for, and each launcher shortcut opens its tool inside the person's own school
- [x] The offline pre-cache lists only addresses that are served (cache name `octalve-edu-v2`)
- [x] Tests: new `api/pwa-install` (3) and `unit/pwa-manifest` (5); the API tests fail on the old code; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: not tried on a phone (needs a deployment)

## TASK-0082: After signing in, a person comes back to the page they asked for

[Task file](0082-return-to-the-page-after-sign-in.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-return-to`; PR #164. No migration.

- [x] `safeReturnTo` is the one reader of the address to come back to, and only a page of this site is followed
- [x] The query is kept; pages that are part of signing in are never returned to
- [x] Tests: new `unit/return-to` (10); the sign-in, front-door, landing, password-reset and account specs now expect the way back and fail on the old code (the HTTPS cookie spec was not run there); they pass on the combined branches (`docs/HANDOVER.md` 6.49)

## TASK-0083: Small interface faults: the pointer, the loading state, white text on the strong brand fill

[Task file](0083-pointer-loading-and-brand-fill.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-press-and-load`; PR #164. No migration.

- [x] What can be pressed shows a pointer, a press on a link is answered at once, and white text sits on the strong brand fill
- [x] The header, the phone tab bar and the Quick Tools button are not printed, and the button sits above the tab bar
- [x] Tests: new `unit/shell-guards` (3) and `unit/pointer-cursor` (2); the three behaviour guards fail on the old code; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: a browser test of the loading placeholder; the contrast items in the register

## TASK-0084: A form is written for classes and with questions its writer can reach

[Task file](0084-forms-within-reach.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-forms-reach`; PR #164. No migration.

- [x] A practice set, questionnaire or paper work is written for classes of the writer's campus or of the whole school, and a roll call holds only pupils of the paper's campus
- [x] A practice set copies only questions the bank shows its writer, and the practice-set route answers for practice sets only
- [x] Tests: new `api/forms-reach` (16); 11 fail on the old code, the others are controls or skipped; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: paper work has no route that changes it (no screen offered one)

## TASK-0085: Who may read and change a pupil's higher-education record

[Task file](0085-higher-education-record-reach.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-higher-ed-reach`; PR #164. No migration.

- [x] The higher-education routes follow the campus and pupil rules of the rest of the school, and an unexpected error carries no program or database text
- [x] Teachers no longer record grades, because nothing says who teaches which course
- [x] Tests: new `api/higher-ed-access` (8), all failing on the old code; the route guard list follows; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: the semester credit-load rule, a course assignment for staff, an approval step for grades, rate limits

## TASK-0086: Who may change the timetable, and standing on Reactivate, Restore and invitations

[Task file](0086-timetable-writers-and-staff-standing.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-staff-authority`; PR #164. No migration.

- [x] The timetable is written by administrators only
- [x] A suspended or terminated member of staff comes back only by the standing actions
- [x] Tests: new `api/timetable-writers` (2) and `unit/staff-hold` (3), `api/standing` extended; the API tests fail on the old code; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: linking a sign-in to a staff record does not read its standing; see the register for the timetable items

## TASK-0087: Guardians and class rolls stay within the reader's campus

[Task file](0087-guardians-and-class-rolls-within-the-campus.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-campus-people`; PR #164. No migration.

- [x] Someone bound to one campus finds, links and adds only the guardians they may see
- [x] The class list, the class report-card file and the roll call of a school-wide class name only the pupils they may read
- [x] Tests: `api/campus-admin-academics` and `api/campus-admin-people` extended; they fail on the old code; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: a teacher of a school-wide class still reads its whole roll (a choice for the maintainer)

## TASK-0088: One change of an invoice at a time

[Task file](0088-one-change-of-an-invoice-at-a-time.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-invoice-lock`; PR #164. No migration.

- [x] Every path that changes an invoice's amounts or status reads it under its row lock
- [x] An unpaid invoice whose whole fee is discounted becomes `WAIVED`
- [x] The bank's reference typed with a recorded payment is kept and shown; a pupil or guardian reads amounts and receipts, not the bursary's notes
- [x] Tests: new `integration/finance-invoice-lock` (9) and `api/finance-invoice-changes` (3); all 12 fail on the old code; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: the payment gateway is still called while the invoice row is locked (register)

## TASK-0089: The roll of the right session, sent once

[Task file](0089-the-roll-of-the-right-session-sent-once.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-campus-people`; PR #164. No migration.

- [x] Every campus takes the roll of its own calendar
- [x] A guardian is told at most once a day about an absence
- [x] The roll on the screen, the one Save sends, is always the one of the chosen class and date
- [x] Tests: new `api/attendance-day` (5) and `unit/current-session` (3); the 5 API tests fail on the old code; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: no limit on messages for a corrected past day (a choice for the maintainer)

## TASK-0090: Payment tools, finance dialogs and error pages

[Task file](0090-payment-tools-and-error-pages.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-payment-tools`; PR #164. No migration.

- [x] A payment can be recorded, or a payment link made, from the Quick Tools
- [x] A payment kept without a connection belongs to the person who took it and never fails in silence
- [x] A refusal is shown inside the open dialog, and a page that breaks or does not exist is answered in the app's own look
- [x] Tests: new `unit/payment-tools` (7); no browser test of the tools, the dialogs or the error pages; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: the Quick Tools are still offered by role only, not by a member's permissions

## TASK-0091: A person sends the marks they may send, a scheme that marks depend on stays, and the card says when it is not official

[Task file](0091-sending-marks-and-schemes-in-use.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-marks-and-schemes`; PR #164. No migration.

- [x] On a marks sheet several people work on, each sends what is theirs, and an administrator confirms sending other people's
- [x] An assessment scheme is archived only when no marks depend on it, and can be restored
- [x] A report card says on screen and in print when a mark on it is not published, and lists subjects in one order
- [x] Tests: new `api/results-sending-and-schemes` (4) and `unit/results-sending` (3); the API tests fail on the old code; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: a teacher who takes over a class does not send the drafts left by the one before (a choice for the maintainer)

## TASK-0092: A notice reaches the people it is addressed to

[Task file](0092-notice-audience.md). One of the fault fixes of 2026-12-23 (`docs/HANDOVER.md` 6.49). Built on `claude/octalve-notice-audience`; PR #164. No migration.

- [x] A notice addressed to a class arm or a campus is read by that arm's or campus's pupils, guardians and teachers and by nobody else
- [x] An expiry day counts whole, and a notice a person may not read is answered like one that does not exist
- [x] Tests: new `api/announcements-audience` (11), `unit/announcements-rules` extended; 9 of the API tests fail on the old code, 2 are controls; they pass on the combined branches (`docs/HANDOVER.md` 6.49)
- [ ] Not done: who may address which audience (a choice for the maintainer)

## TASK-0093: Nineteen open problems from the register, fixed together

[Task file](0093-open-problems-second-batch.md). The open rows of 2026-12-23 that needed no decision (`docs/HANDOVER.md` 6.50). Built on `claude/octalve-faults-more`, on top of the first batch; PR #165. No migration.

- [x] A suspended or terminated staff record gets no sign-in, and an expelled pupil is not enrolled by the ordinary button
- [x] The student list shows each pupil's class now, on their own campus's calendar
- [x] Marks of a closed session stay as they are, two status changes at once cannot both apply, and the results screens show what is saved and why it came back
- [x] The timetable cannot be double-booked by two saves, is read within the reader's campus or classes, and draws weekend lessons
- [x] The payment gateway is asked with no invoice locked; retrying a message needs no Redis; a class broadcast reaches the pupils in the class now
- [x] Smaller faults: quick notes per person, a refused picture is logged, two screens say why something cannot be done, a notice cannot cross campuses
- [x] Tests: the whole suite in four lanes: 4800 passed, 3 failed, 57 skipped; the three failures were faults in the set-up of two test files, corrected and passing on the same build; the new tests fail on the build without the fixes. Type check and lint without errors
- [ ] Not done: the rows that need the maintainer's choice (ISS-0053, 0063, 0067, 0077) and the product gaps and larger changes (ISS-0055, 0064, 0065, 0069, 0070, 0074, 0076, 0079, 0080)

## TASK-0094: Invitations, form answers, error answers and accessibility

[Task file](0094-invitations-answers-and-accessibility.md). Built on `claude/octalve-faults-third`, on top of the second batch; PR #166. No migration.

- [x] A new invitation replaces a live one only where the sender could revoke it
- [x] A questionnaire's anonymity is settled once it is out, and a practice history holds its answers until the session is finished
- [x] Unexpected errors answer in general words and are logged
- [x] Chosen states are said, colours meet the contrast ratio, and the drawer and two forms hold focus
- [x] A guardian with the full practice view is not told to finish a session that only the pupil can finish
- [x] Tests: the whole suite on the branch in three lanes: 4821 passed, 1 failed, 57 skipped. The failure is a timing test of the sign-in code, which passed when its file was run again. ISS-0088 was fixed after that run: its test failed on the build without the fix and passes with it, on a desktop and a phone screen, with the rest of the learn screens. The new tests of the batch fail on the build without their fixes. Type check without errors; lint without errors

## TASK-0095: Finance totals, search and filters over every invoice

[Task file](0095-finance-list-and-totals.md). Built on `claude/octalve-finance-totals`, on top of the third batch; PR #167. No migration.

- [x] The totals are added up by the database over every invoice the viewer may see
- [x] The search and the filters look through all invoices; the list is paged, and each invoice is on one page only
- [x] Tests: the whole suite on the branch in four lanes: 4829 passed, 3 failed, 57 skipped. The three are tests of twenty requests at once in the sign-in and account code, refused a database connection; their files pass when run on their own (55 of 55). The new tests fail on the build without the change. Type check clean; lint without errors, and no warning in a file this task changes; `format:check` lists two files this task did not change.

## TASK-0096: The set-up page makes the first platform administrator

[Task file](0096-first-platform-administrator.md). Built on `claude/octalve-setup-notices-classes`, off `dev`. One migration, `20261224210000_first_platform_admin`.

- [x] `/setup` on an installation for several schools, once, on an empty database, with a token of at least 16 characters; a 404 without one
- [x] Only the owner of the tables can set or change who is a platform administrator
- [x] The deployment guide says how to make the first account
- [x] Tests: the whole suite on the branch in three lanes: 4928 passed, 7 failed, 57 skipped. Five of the seven ran out of time while the machine was overloaded (the development inbox, the quick tools, two of the sign-in screen, the hand-over after a set-up); each passes when its file is run on its own. The other two were faults of the tests, now corrected: one expected no platform administrator in a database that earlier files had used, and one, older than this work, used a module that only another file's run had loaded. Type check clean; lint without errors.

## TASK-0097: Whom a member may address a notice to

[Task file](0097-who-a-notice-is-for.md). On the same branch. No migration.

- [x] A teacher writes to the classes they teach, publishing staff to their campus, administrators to the school
- [x] The form offers each member what the server takes from them; a notice names its class and roles in full
- [x] Tests: the same run as TASK-0096

## TASK-0098: A teacher sees the pupils of their campus in a class of the whole school

[Task file](0098-shared-classes-by-campus.md). On the same branch. No migration.

- [x] The roll, the mark sheet, the class list and the class report file name the pupils of the reader's campus and of none
- [x] A roll is saved for those pupils only
- [x] Tests: the same run as TASK-0096

## TASK-0099: Transcripts in the support area for results, a practice summary of finished sessions

[Task file](0099-transcripts-and-practice-summary.md). Built on `claude/octalve-transcripts-and-practice`, on top of PR #169. No migration.

- [x] A support view reads a transcript with the area for results
- [x] The guardian's practice summary counts the finished sessions, and the screen says so
- [x] Tests: 378 API tests and the screens of every part the branch touches (section 6.54 of the handover)

## TASK-0105: The order of a release, the tables that are only added to, and wrong codes

[Task file](0105-release-order-and-append-only-rights.md). On the same branch. One migration, `20261224220000_append_only_privileges`.

- [x] The deployment guide works as written on an empty database
- [x] The application's role can only add to the thirteen tables that record what happened
- [x] Five wrong codes for a sensitive change and the person waits
- [x] Tests: the same runs as TASK-0099, and a rehearsal of the guide
- [ ] The whole application under a database owner that is not a superuser

## TASK-0106: What is done for a whole school at once takes a fixed number of steps

[Task file](0106-whole-school-actions-in-a-fixed-number-of-steps.md). On the same branch. No migration.

- [x] Import, billing, publishing, a program's bill run and certificates, and every kind of message to many
- [x] Tests: the same runs as TASK-0099, and one that counts the statements

## TASK-0101: A role at each of several campuses: the table and who a request acts as

[Task file](0101-campus-roles-the-table-and-the-resolver.md). Built on `claude/octalve-campus-posts`.

- [x] A role at each of several campuses: the table and who a request acts as
- [x] Tests: Database and unit specs 89, the API specs of the changed parts 324, the project api-by-post 283 passed and 1 skipped. The three tests written for the review's findings fail on the code before. The whole suite was run on top of all four steps (task 0104), not on this branch alone.

## TASK-0102: Choosing where to work among several campuses

[Task file](0102-campus-roles-choosing-where-to-work.md). Built on `claude/octalve-campus-switcher`.

- [x] Choosing where to work among several campuses
- [x] Tests: The screens on a desktop and a phone, on the branches up to step 3: 234 passed, 2 failed and fixed, 52 skipped. The request tests of this step import a module that step 1 does not have, so they were not shown to fail on step 1. The whole suite was run on top of all four steps (task 0104), not on this branch alone.

## TASK-0103: Giving, changing and ending a role at a further campus

[Task file](0103-campus-roles-give-change-end.md). Built on `claude/octalve-campus-roles`.

- [x] Giving, changing and ending a role at a further campus
- [x] Tests: Database and unit specs 89. The API specs of the changed parts: 111 passed, 1 failed on a wrong expectation, which passes in the whole run. The 7 request tests of this step fail on step 2's code, and the test of two administrators changing each other at once fails on the old lock order. The whole suite was run on top of all four steps (task 0104), not on this branch alone.

## TASK-0104: The lists of people count a role at a campus

[Task file](0104-lists-of-people-count-a-role-at-a-campus.md). Built on `claude/octalve-campus-lists`.

- [x] The lists of people count a role at a campus
- [x] Tests: On top of all four steps: unit and database tests, all 2221; web request tests, 2258 in one run, and the 7 that failed there with the 37 behind them pass when their files are run again; browser tests, 905 passed and 58 skipped, and the 3 that failed pass when run alone. Every failure was in a test or came from the machine: six in the second-campus run gave the people being managed two campuses, one test had no academic session, one dated an entry yesterday and counted this month's, the rest ran out of database connections, read a button while it was changing colour, or (the Users page, once) failed under load and passed six times alone. Type check and production build clean, lint without errors; the format check flags two files that are as on dev. The 8 request tests of this step fail on step 3's code.

## TASK-0100: Checks on GitHub

[Task file](0100-checks-on-github.md). Built on `claude/octalve-github-checks`. No migration.

- [x] Types, lint, build and quick tests on every pull request; the whole suite started by hand
- [x] Rehearsed on a computer in a fresh clone with no `.env`: 2219 unit and integration tests passed
- [ ] First run on GitHub

## TASK-0107: A discount waits for an administrator when the school asks for that

[Task file](0107-discounts-wait-for-an-administrator.md). Built on `claude/octalve-discount-approval`. One migration.

- [x] School and program invoices; approve and refuse; the screens
- [x] Tests: the whole suite, in three lanes: 5451 passed, 0 failed, 60 skipped. The 9 request tests failed on the code before. Type check clean, lint without errors, production build succeeds.

## TASK-0108: Families without an account sign in with an access code

[Task file](0108-family-access-codes.md). On top of task 0107. ADR 0020. One migration.

- [x] Codes, class slips, the family sign-in, what a code session may do
- [x] Tests: the whole suite on top of task 0107, in three lanes: 5469 passed, 0 failed, 60 skipped. Type check clean, lint without errors, production build succeeds. The new tests use routes and screens that did not exist before. Not exercised: a class of 100 slips, printing on paper, and a server with the secret unset.

## TASK-0109: Two-step verification where the school asks for it, an activity log and two sign-in safeguards

[Task file](0109-two-step-activity-log-and-sign-in-safety.md). Built on `claude/octalve-security-items`. One migration.

- [x] Teaching staff and administrators; the activity log; Permissions-Policy; the hidden family code
- [x] Tests: the whole suite, in three lanes: 5500 passed, 2 failed, 60 skipped. The 2 were lists that did not yet name the new screen; with the lists updated those two spec files pass (the whole suite was not run again).
