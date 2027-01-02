# 0107: A discount waits for an administrator when the school asks for that

- **Period / Focus:** 2027-01-01 (finance part of the port, ISS-0063)
- **Status:** Completed: built and tested, not merged
- **Priority:** High
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-discount-approval` / no pull request yet
- **Started:** 2027-01-01 22:41:00 UTC
- **Ended:** 2027-01-02
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

When a school chooses "approval required" for discounts, a discount asked for by somebody who is not an administrator takes nothing off until an administrator approves it. Today the setting is saved and read by nothing: every discount applies at once (ISS-0063).

## 2. Context & Related Docs

- The maintainer, 2026-12-24: "make it work, with the finance phase".
- `SchoolSettings.discountWorkflowMode` (`MANUAL_OVERRIDE` or `APPROVAL_REQUIRED`); a change that weakens it already needs a fresh proof and is audited.
- Two invoice kinds take discounts: school invoices (`lib/finance/service.ts`) and program invoices (`lib/programs/fees-service.ts`). Both follow the setting.
- ADR 0002 (refuse before the first write), ADR 0016 (campus administrators), ADR 0006 (an administrator implies permissions).

## Decisions

- **D1. The school's setting decides, on the server.** The request's `mode` can only ask for *more* care (wait for an administrator), never less.
- **D2. An administrator's own discount applies at once:** they are the sign-off the setting names. Anybody else's waits. So a school with one administrator is never stuck.
- **D3. Only a school administrator decides, and never on their own request** (a person made administrator after asking cannot approve what they asked).
- **D4. A waiting or refused discount changes nothing:** no total, balance, status, receipt or hold on results. Families and pupils are not shown it.
- **D5. Approving looks again, with the invoice locked:** the invoice must still be open and the amount must still fit the balance. If not, it is refused with the reason and stays waiting.
- **D6. One waiting request for each invoice** (a partial unique index), so two cannot stack up unnoticed.
- **D7. Refusing takes a short reason.** Request, approval and refusal are each in the audit log with who did it.
- **D8. Changing the school back to "direct" leaves waiting requests waiting;** they still need a decision.
- **Not covered:** the percentage a program's fee item takes off every invoice is part of that program's price list, not a discount somebody asks for on one invoice. A program admin sets it without approval, as today.

---

## 3. Work Breakdown (Grouped by Module / Sub-Phase)

### Module A: Data
- [x] Migration (additive): `DiscountStatus` (`APPLIED` default, `PENDING`, `REJECTED`), who decided, when and why, on `InvoiceDiscount` and `ProgramInvoiceDiscount`; one waiting row per invoice.

### Module B: School invoices
- [x] Request, approve, refuse; every sum and list of discounts counts `APPLIED` only.

### Module C: Program invoices
- [x] The same rule and the same decisions.

### Module D: Screens
- [x] The invoice says what will happen before the discount is sent; a waiting one shows who asked, with Approve and Refuse for an administrator.
- [x] Administrators find the waiting ones from the Finance page.

### Module E: Tests and docs
- [x] A test that fails today: with approval required, a finance officer's discount leaves the total alone.
- [x] Deciding: who may, the second look, one waiting, audit; families see nothing waiting.
- [x] Browser, desktop and phone, with the accessibility check.
- [x] Issue register, handover, deployment note (the migration).

---

## 4. Unified Verification & Quality Gates

- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2027-01-02):** the whole suite, in three lanes: 5451 passed, 0 failed, 60 skipped. The 9 request tests failed on the code before. Type check clean, lint without errors, production build succeeds.

---

## 5. Notes, Findings & Deviations

- **F1.** The request's `mode` was stored and shown and changed nothing; it can now only ask to wait.
- **F2.** On a phone the discounts table hid its columns in a sideways scroll a keyboard could not reach; discounts are a list now.

## 6. Output & Deliverables
- **Commits:** on `claude/octalve-discount-approval`
- **PR:** none yet
- **Docs:** this file
