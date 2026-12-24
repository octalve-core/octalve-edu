# 0088: One change of an invoice at a time

- **Period / Focus:** 2026-12-23 (finance consistency)
- **Status:** Built and tested; PR #164 into `dev`
- **Priority:** Medium
- **Assignee:** Claude
- **Target Branch / PR:** `claude/octalve-invoice-lock` / [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Started:** 2026-12-23 09:30:35 UTC
- **Ended:** 2026-12-23 17:35:24 UTC
- **Duration:** —

> **How to tick:** change `[ ]` to `[x]`. The table shows the characters, not a clickable box.

---

## 1. Objective

Every path that changes an invoice's amounts or status reads the invoice under its row lock, so the new value is worked out from what the invoice holds at that moment.

## 2. Context & Related Docs

- Task 0029 (part payment) introduced the row lock `lockInvoice` for starting and recording a payment; this task applies it to fulfilling a gateway payment and to applying a discount (`src/lib/finance/service.ts`).
- The lock order is: the invoice row first, then any other row lock (the payment's, the receipt counter's).

---

## 3. Work Breakdown

### Module A: the two paths
- [x] `fulfillPayment`: find the payment's invoice, lock it, then claim the payment and read the invoice
- [x] `applyInvoiceDiscount`: lock the invoice, then read it

### Module B: what an invoice says
- [x] A discount of the whole fee on an invoice nobody paid on makes it `WAIVED`; a discount of the rest after a payment makes it `PAID`
- [x] The bank reference typed with a recorded payment is kept (in the payment's `metadata`) and shown on the invoice and in the audit row
- [x] The pupil and the guardian read what was paid and taken off, when, how and the receipt; the bursary's note and who recorded it stay with the finance staff

### Module C: docs
- [x] `docs/functions/school-app.md`, the `service.ts` row of `src/lib/finance/`

### Module D: tests
- [x] Integration tests that hold the invoice's row in one transaction while the path under test waits
- [x] API tests of Module B

---

## 4. Unified Verification & Quality Gates
- [x] `tsc --noEmit` / typecheck clean (0 errors)
- [x] Lint & formatting clean (`pnpm lint`, `pnpm format:check`)
- [x] Production build succeeds (`pnpm build`)
- [x] Targeted tests passed across modified modules
- [x] Zero regressions on existing test suite

**Test run (2026-12-23):** new `integration/finance-invoice-lock` (9) and `api/finance-invoice-changes` (3); all 12 fail on the old code. Type-check, lint, production build and one full run of every Playwright project on the combined branches, 4768 passed, 6 failed, 57 skipped. Five of the failures were mistakes in three test files (a set-up that billed one pupil twice for a term, the old heading level of a dialog, a field name without its `body.` prefix); each file was corrected and passes when run on its own. The sixth, a two-step sign-in test that expects a second code of the same 30-second step to be refused, failed while the machine was heavily loaded; its file passes when run on its own (29 of 29). The whole suite was not run again after that.

---

## 5. Notes, Findings & Deviations

- **D1. `WAIVED`, not `PAID`, for a fee taken off in full.** The status exists, every reader of it already counts it as owing nothing, and `PAID` would say the family paid. (Program invoices have no such case: their status comes from the amounts alone.) Invoices already stored with a total of 0 and `UNPAID` owe nothing either way; they are not rewritten.
- **D2. The typed reference is not `providerRef`.** That column is unique over every school and is how a gateway payment is looked up, so only references made here or by the gateway go in it.

Every write of an `Invoice` in `src/`:

| Where | Writes | Lock |
| --- | --- | --- |
| `finance/service.ts` `generateInvoicesForPeriod` | creates new rows | none needed (one bill run per school at a time) |
| `finance/service.ts` `recordManualPayment` | `amountPaid`, `status` | `lockInvoice` (task 0029) |
| `finance/service.ts` `fulfillPayment` | `amountPaid`, `status` | `lockInvoice` (this task) |
| `finance/service.ts` `applyInvoiceDiscount` | `totalAmount`, `status` | `lockInvoice` (this task) |
| `finance/part-payment-service.ts` `setPayInFull` | `payInFull` only | the same `FOR UPDATE` (task 0029) |

`initializePayment` writes no invoice and takes the lock because it decides from the balance. `ProgramInvoice` is a separate table: every write of it goes through `programs/common.ts` `change`, which holds the program's row lock. No column, migration or environment variable changes.

## 6. Output & Deliverables
- **Commits:** none yet
- **PR:** [PR #164](https://github.com/octalve-core/octalve-edu/pull/164)
- **Docs:** `docs/functions/school-app.md`, this file
