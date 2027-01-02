"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { SelectField } from "@/components/ui/SelectField";
import { Alert } from "@/components/ui/Alert";
import { ArrowLeftIcon, CheckCircleIcon, PrinterIcon } from "@/components/ui/icons";
import { failureText } from "@/components/academics/useApi";
import { reasonOf, sendJson, type Reply } from "@/components/auth/postJson";
import { formatNaira } from "@/lib/finance/format";
import { balanceOf } from "@/lib/finance/open-invoice";
import { PaystackMockModal } from "./PaystackMockModal";
import { DiscountDecision } from "./DiscountDecision";

export interface InvoiceDetailData {
  id: string;
  invoiceNo: string;
  totalAmount: string | number;
  amountPaid: string | number;
  status: "UNPAID" | "PARTIALLY_PAID" | "PAID" | "WAIVED";
  dueDate?: string | null;
  lineItems?: Array<{ name: string; amount: string | number; feeStructureId?: string }> | null;
  createdAt: string;
  student: {
    id: string;
    firstName: string;
    middleName?: string | null;
    lastName: string;
    admissionNo: string;
    userId?: string | null;
  };
  period: {
    id: string;
    label: string;
    kind?: string;
    session?: { id: string; label: string } | null;
  };
  payments: Array<{
    id: string;
    amount: string | number;
    provider: string;
    providerRef: string;
    status: "PENDING" | "SUCCESS" | "FAILED";
    verifiedServerSide: boolean;
    channel?: string | null;
    paidAt?: string | null;
    receiptNo?: string | null;
    /// The bank's or teller's own reference of a payment the bursary recorded.
    metadata?: { reference?: string } | null;
    createdAt: string;
  }>;
  discounts: Array<{
    id: string;
    amount: string | number;
    reason: string;
    mode: "MANUAL_OVERRIDE" | "APPROVAL_REQUIRED";
    appliedByUserId: string;
    createdAt: string;
    /// Task 0107. The family is sent applied ones only, without these.
    status?: "APPLIED" | "PENDING" | "REJECTED";
    askedBy?: string | null;
    decisionNote?: string | null;
  }>;
}

/// What the school's rule says about paying this invoice in parts (task 0029): the sentence, the smallest part in naira and whether the invoice is marked "pay in full".
export type PartPaymentInfo = { text: string; minimum: string; payInFull: boolean };

/// Why the server refused, in its own words where it gave them.
const refusalText = (reply: Reply, fallback: string): string => failureText(reply.status, reasonOf(reply, fallback));

interface InvoiceDetailViewProps {
  schoolCode: string;
  invoice: InvoiceDetailData;
  /// May apply a discount.
  canManageFinance: boolean;
  /// May start an online payment, and may record one taken at the school: the rules of the two routes (lib/finance/payment-access.ts). The API checks again.
  canPayOnline: boolean;
  canRecordPayment: boolean;
  /// May mark the invoice "pay in full" (the school's administrator only; the API checks again).
  canChangeRules?: boolean;
  /// Task 0107: may approve or refuse a waiting discount (the school's administrator).
  canDecideDiscounts?: boolean;
  /// Task 0107: a discount this person gives waits for an administrator.
  discountsWait?: boolean;
  /// The signed-in person, who never decides a discount they asked for.
  viewerId?: string;
  partPayment?: PartPaymentInfo;
  onRefresh?: () => void;
  tenantName?: string;
}

export function InvoiceDetailView({
  schoolCode,
  invoice: initialInvoice,
  canManageFinance,
  canPayOnline,
  canRecordPayment,
  canChangeRules = false,
  canDecideDiscounts = false,
  discountsWait = false,
  viewerId,
  partPayment: initialPartPayment,
  onRefresh,
  tenantName = "School of Record",
}: InvoiceDetailViewProps) {
  const [invoice, setInvoice] = useState<InvoiceDetailData>(initialInvoice);
  const [partPayment, setPartPayment] = useState<PartPaymentInfo | undefined>(initialPartPayment);
  const [savingPayInFull, setSavingPayInFull] = useState(false);
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Paystack online payment modal state
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [payAmount, setPayAmount] = useState<string>("");
  // Each dialog says its own refusal: the page behind an open dialog cannot be seen or read out.
  const [payError, setPayError] = useState<string | null>(null);
  const [isInitializingPayment, setIsInitializingPayment] = useState(false);
  const [mockPaymentRef, setMockPaymentRef] = useState<string | null>(null);
  const [mockFormattedAmount, setMockFormattedAmount] = useState<string>("");

  // Manual payment recording modal state
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualAmount, setManualAmount] = useState<string>("");
  const [manualChannel, setManualChannel] = useState<string>("bank_transfer");
  const [manualRef, setManualRef] = useState<string>("");
  const [manualNote, setManualNote] = useState<string>("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);

  // Discount modal state
  const [isDiscountModalOpen, setIsDiscountModalOpen] = useState(false);
  const [discountAmount, setDiscountAmount] = useState<string>("");
  const [discountReason, setDiscountReason] = useState<string>("");
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [isSubmittingDiscount, setIsSubmittingDiscount] = useState(false);

  // Derived financials
  const totalAmountNum = Number(invoice.totalAmount);
  const amountPaidNum = Number(invoice.amountPaid);
  const remainingBalance = balanceOf(invoice.totalAmount, invoice.amountPaid);
  const isFullySettled = invoice.status === "PAID" || remainingBalance === 0;
  const isWaived = invoice.status === "WAIVED";

  // Total discounts applied: a waiting or refused one has taken nothing off.
  const totalDiscountsNum = invoice.discounts
    .filter((d) => (d.status ?? "APPLIED") === "APPLIED")
    .reduce((sum, d) => sum + Number(d.amount), 0);

  // Refresh invoice data from API
  const refreshInvoice = async () => {
    try {
      const res = await fetch(`/api/v1/schools/${schoolCode}/finance/invoices/${invoice.id}`);
      if (res.ok) {
        const json = await res.json();
        if (json.data?.invoice) {
          setInvoice(json.data.invoice);
        }
        if (json.data?.partPayment) setPartPayment(json.data.partPayment);
      }
    } catch {
      // Fallback to caller-provided refresh
    }
    onRefresh?.();
  };

  // Mark the invoice "pay in full", or allow parts again (the school's administrator). The API refuses anyone else and says why.
  const handleTogglePayInFull = async () => {
    if (!partPayment) return;
    setSavingPayInFull(true);
    setNotification(null);
    try {
      const res = await fetch(`/api/v1/schools/${schoolCode}/finance/invoices/${invoice.id}/pay-in-full`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payInFull: !partPayment.payInFull }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setNotification({ type: "error", message: json?.error?.message ?? "That didn't work. Please try again in a moment." });
      } else {
        setNotification({
          type: "success",
          message: partPayment.payInFull ? "Part payments are allowed again on this invoice." : "This invoice now has to be paid in full.",
        });
        await refreshInvoice();
      }
    } catch {
      setNotification({ type: "error", message: "Can't reach the server. Check your internet connection and try again." });
    }
    setSavingPayInFull(false);
  };

  // 1. Initialize Online Paystack Payment
  const handleStartOnlinePayment = () => {
    setPayAmount(remainingBalance.toString());
    setPayError(null);
    setIsPayModalOpen(true);
  };

  const handleProceedToPaystack = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotification(null);
    setPayError(null);

    const amountNum = Number(payAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setPayError("Please enter a valid payment amount.");
      return;
    }

    setIsInitializingPayment(true);
    const res = await sendJson(`/api/v1/schools/${schoolCode}/finance/invoices/${invoice.id}/pay`, "POST", { amount: amountNum });
    setIsInitializingPayment(false);
    if (!res.ok) {
      setPayError(refusalText(res, "The payment could not be started."));
      setIsPayModalOpen(true); // closed while it was being sent: the reason is still told
      return;
    }

    const { reference, authorizationUrl } = res.data as { reference: string; authorizationUrl?: string };
    setIsPayModalOpen(false);

    // Dual-mode handling: in dev/test, open interactive mock modal
    if (authorizationUrl?.startsWith("mock://") || !authorizationUrl) {
      setMockPaymentRef(reference);
      setMockFormattedAmount(formatNaira(amountNum));
    } else {
      // In real gateway mode, redirect to Paystack checkout URL
      window.location.href = authorizationUrl;
    }
  };

  // Mock Paystack Success Handler
  const handleMockPaystackSuccess = async () => {
    if (!mockPaymentRef) return;
    try {
      // Trigger status check & atomic fulfilment
      const res = await fetch(`/api/v1/schools/${schoolCode}/finance/payments/${mockPaymentRef}/status`);
      const json = await res.json();

      if (res.ok && json.data?.verified) {
        setNotification({
          type: "success",
          message: `Payment successful! Receipt ${json.data.receiptNo || ""} has been issued.`,
        });
        await refreshInvoice();
      } else {
        setNotification({ type: "error", message: "Payment was not completed or failed verification." });
      }
    } catch {
      setNotification({ type: "error", message: "Verification check failed. Please refresh." });
    } finally {
      setMockPaymentRef(null);
    }
  };

  // 2. Submit Manual Payment
  const handleOpenManualModal = () => {
    setManualAmount(remainingBalance.toString());
    setManualRef("");
    setManualNote("");
    setManualChannel("bank_transfer");
    setManualError(null);
    setIsManualModalOpen(true);
  };

  const handleSubmitManualPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotification(null);
    setManualError(null);

    const amountNum = Number(manualAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setManualError("Please specify a valid payment amount.");
      return;
    }

    setIsSubmittingManual(true);
    const res = await sendJson(`/api/v1/schools/${schoolCode}/finance/invoices/${invoice.id}/manual-payment`, "POST", {
      amount: amountNum,
      channel: manualChannel,
      reference: manualRef || undefined,
      note: manualNote || undefined,
    });
    if (!res.ok) {
      // With no answer, nobody knows yet whether it was recorded, and the form has no receipt number that would stop a second one.
      setManualError(
        res.status === 0
          ? "The connection dropped before an answer came. Once you are connected, check the payment ledger before you record it again."
          : refusalText(res, "The payment could not be recorded."),
      );
      setIsManualModalOpen(true);
    } else {
      setNotification({
        type: "success",
        message: `Manual payment of ${formatNaira(amountNum)} recorded. Receipt: ${res.data?.receiptNo || "Generated"}`,
      });
      setIsManualModalOpen(false);
      await refreshInvoice();
    }
    setIsSubmittingManual(false);
  };

  // 3. Submit Discount
  const handleOpenDiscountModal = () => {
    setDiscountAmount("");
    setDiscountReason("");
    setDiscountError(null);
    setIsDiscountModalOpen(true);
  };

  const handleSubmitDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotification(null);
    setDiscountError(null);

    const amountNum = Number(discountAmount);
    if (isNaN(amountNum) || amountNum <= 0) {
      setDiscountError("Please enter a valid discount amount.");
      return;
    }

    setIsSubmittingDiscount(true);
    const res = await sendJson(`/api/v1/schools/${schoolCode}/finance/invoices/${invoice.id}/discount`, "POST", {
      amount: amountNum,
      reason: discountReason,
    });
    if (!res.ok) {
      setDiscountError(refusalText(res, "The discount could not be applied."));
      setIsDiscountModalOpen(true);
    } else {
      setNotification({
        type: "success",
        message: discountsWait
          ? `The discount of ${formatNaira(amountNum)} was sent to an administrator. Nothing comes off until they approve it.`
          : `Discount of ${formatNaira(amountNum)} applied successfully.`,
      });
      setIsDiscountModalOpen(false);
      await refreshInvoice();
    }
    setIsSubmittingDiscount(false);
  };

  const studentFullName = [invoice.student.firstName, invoice.student.middleName, invoice.student.lastName].filter(Boolean).join(" ");

  const statusBadgeStyle = {
    PAID: "bg-ok-bg text-ok-fg border-ok-line",
    PARTIALLY_PAID: "bg-warn-bg text-warn-fg border-warn-line",
    UNPAID: "bg-danger-bg text-danger-fg border-danger-line",
    WAIVED: "bg-surface-2 text-fg-muted border-line",
  }[invoice.status];

  return (
    <div className="space-y-6">
      {/* Action Navigation & Print Trigger (Hidden when printed) */}
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <Link
          href={`/schools/${schoolCode}/finance`}
          className="inline-flex items-center gap-2 text-sm font-medium text-fg-muted hover:text-fg transition-colors"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          Back to Invoices
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" className="inline-flex items-center gap-2" onClick={() => window.print()}>
            <PrinterIcon className="h-4 w-4" />
            Print Receipt / Invoice
          </Button>

          {canManageFinance && !isFullySettled && !isWaived && (
            <Button type="button" variant="secondary" onClick={handleOpenDiscountModal}>
              Apply Discount
            </Button>
          )}

          {canRecordPayment && !isFullySettled && !isWaived && (
            <Button type="button" variant="secondary" onClick={handleOpenManualModal}>
              Record Payment
            </Button>
          )}

          {canPayOnline && !isFullySettled && !isWaived && (
            <Button
              type="button"
              variant="primary"

              onClick={handleStartOnlinePayment}
            >
              Pay with Paystack
            </Button>
          )}
        </div>
      </div>

      {/* Notifications */}
      {notification && (
        <div className="print:hidden">
          <Alert variant={notification.type === "error" ? "error" : "success"}>{notification.message}</Alert>
        </div>
      )}

      {/* How this invoice may be paid (the school's rule on parts) */}
      {partPayment && !isFullySettled && !isWaived && (
        <section aria-label="How this invoice may be paid" className="rounded-xl border border-line bg-surface p-4 text-sm print:hidden">
          <p className="text-fg">{partPayment.text}</p>
          {canChangeRules && (
            <div className="mt-3">
              <Button type="button" variant="secondary" disabled={savingPayInFull} onClick={() => void handleTogglePayInFull()}>
                {partPayment.payInFull ? "Allow part payments on this invoice" : "Require payment in full on this invoice"}
              </Button>
            </div>
          )}
        </section>
      )}

      {/* Main Printable Container */}
      <div className="rounded-2xl border border-line bg-surface p-6 sm:p-8 shadow-sm print:border-none print:p-0 print:shadow-none">
        {/* Printable Letterhead Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-line pb-6 gap-4">
          <div>
            <div className="flex items-center gap-3">
              <span className="font-serif text-2xl font-bold tracking-tight text-fg">{tenantName}</span>
              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusBadgeStyle}`}>
                {invoice.status.replace("_", " ")}
              </span>
            </div>
            <p className="mt-1 text-xs text-fg-muted uppercase tracking-wider">Official Billing Statement & Student Invoice</p>
          </div>

          <div className="sm:text-right font-mono text-sm">
            <p className="font-semibold text-fg">Invoice No: {invoice.invoiceNo}</p>
            <p className="text-xs text-fg-muted mt-0.5">Issued: {new Date(invoice.createdAt).toLocaleDateString()}</p>
            {invoice.dueDate && <p className="text-xs text-fg-muted mt-0.5">Due Date: {new Date(invoice.dueDate).toLocaleDateString()}</p>}
          </div>
        </div>

        {/* Student & Session Info */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-6 border-b border-line text-sm">
          <div>
            <h3 className="text-xs font-semibold text-fg-muted uppercase tracking-wider">Student Details</h3>
            <p className="mt-1 text-base font-semibold text-fg">{studentFullName}</p>
            <p className="text-fg-muted mt-0.5 font-mono text-xs">Admission No: {invoice.student.admissionNo}</p>
          </div>

          <div className="md:text-right">
            <h3 className="text-xs font-semibold text-fg-muted uppercase tracking-wider">Academic Period</h3>
            <p className="mt-1 text-base font-semibold text-fg">{invoice.period.label}</p>
            {invoice.period.session && <p className="text-fg-muted mt-0.5 text-xs">Session: {invoice.period.session.label}</p>}
          </div>
        </div>

        {/* Financial KPI Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-6 border-b border-line">
          <div className="rounded-xl bg-field p-4 border border-line/60">
            <p className="text-xs font-medium text-fg-muted">Total Invoiced</p>
            <p className="mt-1 text-xl font-bold tracking-tight text-fg">{formatNaira(totalAmountNum)}</p>
          </div>

          <div className="rounded-xl bg-field p-4 border border-line/60">
            <p className="text-xs font-medium text-fg-muted">Total Discounts</p>
            <p className="mt-1 text-xl font-bold tracking-tight text-fg">{formatNaira(totalDiscountsNum)}</p>
          </div>

          <div className="rounded-xl bg-field p-4 border border-line/60">
            <p className="text-xs font-medium text-fg-muted">Total Paid</p>
            <p className="mt-1 text-xl font-bold tracking-tight text-ok-fg">{formatNaira(amountPaidNum)}</p>
          </div>

          <div className="rounded-xl bg-field p-4 border border-line/60">
            <p className="text-xs font-medium text-fg-muted">Remaining Balance</p>
            <p className={`mt-1 text-xl font-bold tracking-tight ${remainingBalance > 0 ? "text-danger-text" : "text-ok-fg"}`}>
              {formatNaira(remainingBalance)}
            </p>
          </div>
        </div>

        {/* Line Items Breakdown Table */}
        <div className="py-6 border-b border-line">
          <h3 className="text-sm font-semibold tracking-wide text-fg-2 uppercase mb-3">Fee Breakdown</h3>
          <div className="overflow-x-auto rounded-xl border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="bg-field/70 border-b border-line text-xs font-semibold text-fg-muted uppercase">
                <tr>
                  <th className="py-3 px-4">Item Description</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {invoice.lineItems && invoice.lineItems.length > 0 ? (
                  invoice.lineItems.map((item, idx) => (
                    <tr key={idx} className="hover:bg-field/30">
                      <td className="py-3 px-4 font-medium text-fg">{item.name}</td>
                      <td className="py-3 px-4 text-right font-mono text-fg">{formatNaira(item.amount)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="py-3 px-4 font-medium text-fg">Standard Term Fees</td>
                    <td className="py-3 px-4 text-right font-mono text-fg">{formatNaira(totalAmountNum)}</td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-field/40 font-semibold border-t border-line">
                <tr>
                  <td className="py-3 px-4 text-fg">Subtotal</td>
                  <td className="py-3 px-4 text-right font-mono text-fg">{formatNaira(totalAmountNum)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Discounts / Concessions Section */}
        {invoice.discounts.length > 0 && (
          <div className="py-6 border-b border-line">
            <h3 className="text-sm font-semibold tracking-wide text-fg-2 uppercase mb-3">Applied Discounts & Waivers</h3>
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {invoice.discounts.map((discount) => {
                const status = discount.status ?? "APPLIED";
                return (
                  <li key={discount.id} className="space-y-2 px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <span className="min-w-0 break-words font-medium text-fg">{discount.reason}</span>
                      <span className={`font-mono ${status === "APPLIED" ? "text-ok-fg" : "text-fg-muted"}`}>
                        {status === "APPLIED" ? "-" : ""}
                        {formatNaira(discount.amount)}
                      </span>
                    </div>
                    <p className={status === "PENDING" ? "text-xs font-semibold text-warn-fg" : "text-xs text-fg-muted"}>
                      {status === "APPLIED" && "Taken off"}
                      {status === "REJECTED" && `Refused${discount.decisionNote ? `: ${discount.decisionNote}` : ""}`}
                      {status === "PENDING" && `Waiting for an administrator${discount.askedBy ? ` (asked by ${discount.askedBy})` : ""}`}
                      {" · "}
                      <span className="font-normal text-fg-muted">{new Date(discount.createdAt).toLocaleDateString()}</span>
                    </p>
                    {status === "PENDING" && canDecideDiscounts && discount.appliedByUserId !== viewerId && (
                      <DiscountDecision
                        url={`/api/v1/schools/${schoolCode}/finance/invoices/${invoice.id}/discounts/${discount.id}/decision`}
                        label={`the ${formatNaira(discount.amount)} discount`}
                        onDone={async (result) => {
                          setNotification({ type: result.ok ? "success" : "error", message: result.message });
                          await refreshInvoice();
                        }}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Payment History & Receipts */}
        <div className="py-6">
          <h3 className="text-sm font-semibold tracking-wide text-fg-2 uppercase mb-3">Payment & Receipt Ledger</h3>
          {invoice.payments.length === 0 ? (
            <p className="text-sm text-fg-muted rounded-xl border border-dashed border-line p-6 text-center">
              No payments recorded for this invoice yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-line bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="bg-field/70 border-b border-line text-xs font-semibold text-fg-muted uppercase">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Receipt No</th>
                    <th className="py-3 px-4">Method / Channel</th>
                    <th className="py-3 px-4">Reference</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Amount Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {invoice.payments.map((p) => {
                    const isSuccess = p.status === "SUCCESS";
                    return (
                      <tr key={p.id} className="hover:bg-field/30">
                        <td className="py-3 px-4 text-xs text-fg-muted">
                          {p.paidAt ? new Date(p.paidAt).toLocaleDateString() : new Date(p.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 font-mono font-medium text-fg">{p.receiptNo || "—"}</td>
                        <td className="py-3 px-4 text-xs font-medium uppercase text-fg-muted">{p.channel || p.provider}</td>
                        <td className="py-3 px-4 font-mono text-xs text-fg-muted">{p.metadata?.reference || p.providerRef}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold ${
                              isSuccess ? "bg-ok-bg text-ok-fg" : "bg-warn-bg text-warn-fg"
                            }`}
                          >
                            {isSuccess && <CheckCircleIcon className="h-3 w-3" />}
                            {p.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-fg">{formatNaira(p.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Printable Verification Footer */}
        <div className="hidden print:block pt-12 mt-8 border-t border-line text-xs text-fg-muted">
          <div className="flex justify-between items-end">
            <div className="space-y-1">
              <p className="font-semibold text-fg">Computerized Invoice & Receipt Document</p>
              <p>Generated by Octalve Edu Finance Management System</p>
              <p>Printed on: {new Date().toLocaleString()}</p>
            </div>
            <div className="text-right space-y-4">
              <div className="w-48 border-b border-line pb-1" />
              <p className="font-semibold text-fg">Authorized Bursary Officer / Seal</p>
            </div>
          </div>
        </div>
      </div>

      {/* Online Paystack Checkout Amount Dialog */}
      <Dialog
        open={isPayModalOpen}
        onClose={() => setIsPayModalOpen(false)}
        title="Pay Invoice via Paystack"
        description="Choose the amount you want to pay towards this invoice."
      >
        <form onSubmit={handleProceedToPaystack} className="space-y-4 pt-2">
          {partPayment && <p className="text-xs text-fg-muted">{partPayment.text}</p>}
          <div className="rounded-xl bg-field p-3 border border-line text-xs space-y-1">
            <div className="flex justify-between text-fg-muted">
              <span>Total Invoice Amount:</span>
              <span className="font-mono">{formatNaira(totalAmountNum)}</span>
            </div>
            <div className="flex justify-between text-fg-muted">
              <span>Amount Already Settled:</span>
              <span className="font-mono text-ok-fg">{formatNaira(amountPaidNum)}</span>
            </div>
            <div className="flex justify-between font-semibold text-fg pt-1 border-t border-line">
              <span>Outstanding Balance:</span>
              <span className="font-mono">{formatNaira(remainingBalance)}</span>
            </div>
          </div>

          <TextField
            label="Payment Amount (₦)"
            type="number"
            step="0.01"
            min="1"
            max={remainingBalance}
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            required
            hint="You can pay the full balance or make a partial instalment."
          />

          {payError && <Alert variant="error">{payError}</Alert>}

          <div className="flex items-center justify-end gap-3 pt-3">
            <Button type="button" variant="secondary" onClick={() => setIsPayModalOpen(false)} disabled={isInitializingPayment}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"

              disabled={isInitializingPayment}
            >
              {isInitializingPayment ? "Initializing..." : "Proceed to Paystack"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Manual Payment Recording Modal */}
      <Dialog
        open={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        title="Record Manual Payment"
        description="Record cash, POS, or bank transfer payments received at the bursary."
      >
        <form onSubmit={handleSubmitManualPayment} className="space-y-4 pt-2">
          {partPayment && <p className="text-xs text-fg-muted">{partPayment.text}</p>}
          <TextField
            label="Amount Paid (₦)"
            type="number"
            step="0.01"
            min="1"
            value={manualAmount}
            onChange={(e) => setManualAmount(e.target.value)}
            required
          />

          <SelectField
            label="Payment Channel"
            value={manualChannel}
            onChange={(e) => setManualChannel(e.target.value)}
            options={[
              { value: "bank_transfer", label: "Direct Bank Transfer" },
              { value: "cash", label: "Cash Receipt" },
              { value: "pos", label: "POS Terminal" },
            ]}
          />

          <TextField
            label="Bank / Transaction Reference (Optional)"
            type="text"
            placeholder="e.g. GTB/TRF/98124012"
            maxLength={100}
            value={manualRef}
            onChange={(e) => setManualRef(e.target.value)}
          />

          <TextField
            label="Internal Notes / Remarks (Optional)"
            type="text"
            placeholder="e.g. Paid at school bursary by parent"
            value={manualNote}
            onChange={(e) => setManualNote(e.target.value)}
          />

          {manualError && <Alert variant="error">{manualError}</Alert>}

          <div className="flex items-center justify-end gap-3 pt-3">
            <Button type="button" variant="secondary" onClick={() => setIsManualModalOpen(false)} disabled={isSubmittingManual}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={isSubmittingManual}>
              {isSubmittingManual ? "Recording..." : "Record Payment & Issue Receipt"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Apply Discount / Waiver Modal */}
      <Dialog
        open={isDiscountModalOpen}
        onClose={() => setIsDiscountModalOpen(false)}
        title="Apply Fee Discount or Waiver"
        description="Grant a scholarship concession or administrative fee waiver."
      >
        <form onSubmit={handleSubmitDiscount} className="space-y-4 pt-2">
          <TextField
            label="Discount Amount (₦)"
            type="number"
            step="0.01"
            min="1"
            value={discountAmount}
            onChange={(e) => setDiscountAmount(e.target.value)}
            required
          />

          <TextField
            label="Reason / Scholarship Scheme"
            type="text"
            placeholder="e.g. Staff child waiver, Merit scholarship"
            value={discountReason}
            onChange={(e) => setDiscountReason(e.target.value)}
            required
          />

          {discountsWait && (
            <p className="text-sm text-fg-muted">
              This waits for an administrator of the school. Nothing comes off the invoice until they approve it.
            </p>
          )}

          {discountError && <Alert variant="error">{discountError}</Alert>}

          <div className="flex items-center justify-end gap-3 pt-3">
            <Button type="button" variant="secondary" onClick={() => setIsDiscountModalOpen(false)} disabled={isSubmittingDiscount}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={isSubmittingDiscount}>
              {isSubmittingDiscount ? "Sending..." : discountsWait ? "Send for approval" : "Apply Discount"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Interactive Paystack Simulator Modal (Dev/Test) */}
      {mockPaymentRef && (
        <PaystackMockModal
          isOpen={Boolean(mockPaymentRef)}
          onClose={() => setMockPaymentRef(null)}
          reference={mockPaymentRef}
          amountFormatted={mockFormattedAmount}
          onSuccess={handleMockPaystackSuccess}
        />
      )}
    </div>
  );
}
