"use client";

import { useState, useEffect } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { SelectField } from "@/components/ui/SelectField";
import { CheckCircle2Icon, ReceiptIcon, RefreshCwIcon } from "@/components/ui/icons";
import { failureText } from "@/components/academics/useApi";
import { getJson, reasonOf, sendJson } from "@/components/auth/postJson";
import { formatNaira } from "@/lib/finance/format";
import { balanceOf, openInvoices, type InvoiceRow, type OpenInvoice } from "@/lib/finance/open-invoice";
import { queueOfflinePayment } from "@/lib/offline/indexed-db";
import { CHANNEL_LABELS, TYPED_NOTE_MAX, type PaymentChannel } from "@/lib/offline/payment-queue";
import { PendingPayments } from "./PendingPayments";

interface StudentApiItem {
  id: string;
  firstName: string;
  lastName: string;
  admissionNo: string | null;
  campus?: { name: string } | null;
}

interface StudentOption {
  id: string;
  name: string;
  admissionNo: string | null;
  campusName?: string;
}

interface ReceiptSummary {
  invoiceNo: string;
  amount: number;
  channel: PaymentChannel;
  receiptNo: string;
  newBalance: number;
  recordedAt: string;
  isOfflineQueued?: boolean;
}

/// `userId` is the signed-in person: a payment that has to wait in this browser is kept under their name, and only they send it.
export function PaymentRecorderTool({ schoolCode, userId }: { schoolCode?: string; userId: string }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [selectedStudent, setSelectedStudent] = useState<StudentOption | null>(null);

  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [invoices, setInvoices] = useState<OpenInvoice[]>([]);
  const [selectedInvoice, setSelectedInvoice] = useState<OpenInvoice | null>(null);

  const [amount, setAmount] = useState<string>("");
  const [channel, setChannel] = useState<PaymentChannel>("cash");
  const [receiptNo, setReceiptNo] = useState<string>("");
  const [note, setNote] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReceiptSummary | null>(null);

  const visibleStudents = searchQuery.trim().length >= 2 ? students : [];

  /// Another student, or none: their invoices are loaded by the effect below, and what was said about the one before goes.
  const chooseStudent = (student: StudentOption | null) => {
    setSelectedStudent(student);
    setInvoices([]);
    setSelectedInvoice(null);
    setLoadingInvoices(student !== null);
    setError(null);
  };

  const handleQueueOffline = async (parsedAmount: number) => {
    if (!schoolCode || !selectedInvoice || !selectedStudent) return;
    try {
      await queueOfflinePayment({
        userId,
        schoolCode,
        invoiceId: selectedInvoice.id,
        studentId: selectedStudent.id,
        studentName: selectedStudent.name,
        invoiceNo: selectedInvoice.invoiceNo,
        amount: parsedAmount,
        channel,
        receiptNo: receiptNo.trim(),
        note: note.trim() || undefined,
      });

      setSubmitting(false);
      setReceipt({
        invoiceNo: selectedInvoice.invoiceNo,
        amount: parsedAmount,
        channel,
        receiptNo: receiptNo.trim(),
        newBalance: balanceOf(selectedInvoice.balance, parsedAmount),
        recordedAt: new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
        isOfflineQueued: true,
      });
    } catch {
      setSubmitting(false);
      setError(
        "There is no connection, and this browser could not keep the payment. It is not recorded: note it down and record it later.",
      );
    }
  };

  // Search students with debounce
  useEffect(() => {
    if (!schoolCode || searchQuery.trim().length < 2) {
      return;
    }

    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await getJson(`/api/v1/schools/${schoolCode}/people/students?q=${encodeURIComponent(searchQuery.trim())}&status=live`);
        if (res.ok && res.data && typeof res.data === "object" && "students" in res.data) {
          const rawStudents = (res.data as { students: StudentApiItem[] }).students;
          setStudents(
            rawStudents.map((s) => ({
              id: s.id,
              name: `${s.firstName} ${s.lastName}`,
              admissionNo: s.admissionNo,
              campusName: s.campus?.name,
            })),
          );
        }
      } catch {
        // Ignore network errors in search
      } finally {
        setSearching(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, schoolCode]);

  // Load the selected student's invoices with something left to pay
  useEffect(() => {
    if (!schoolCode || !selectedStudent) {
      return;
    }

    let active = true;
    getJson(`/api/v1/schools/${schoolCode}/finance/invoices?studentId=${selectedStudent.id}&pageSize=100`)
      .then((res) => {
        if (!active) return;
        if (!res.ok) {
          setError(failureText(res.status, reasonOf(res, "The invoices could not be loaded.")));
          return;
        }
        const list = openInvoices((res.data?.items as InvoiceRow[] | undefined) ?? []);
        setInvoices(list);
        if (list.length > 0) {
          setSelectedInvoice(list[0]);
          setAmount(String(list[0].balance));
        }
      })
      .catch(() => {
        // Ignore
      })
      .finally(() => {
        if (active) setLoadingInvoices(false);
      });

    return () => {
      active = false;
    };
  }, [selectedStudent, schoolCode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolCode || !selectedInvoice) return;

    const parsedAmount = Number(amount);
    if (!parsedAmount || parsedAmount <= 0) {
      setError("Please enter a valid payment amount greater than zero.");
      return;
    }

    if (!receiptNo.trim()) {
      setError("Please provide a receipt or reference number (e.g. cash voucher or POS slip number).");
      return;
    }

    setError(null);
    setSubmitting(true);

    // If offline, queue immediately
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await handleQueueOffline(parsedAmount);
      return;
    }

    const payload = {
      amount: parsedAmount,
      channel,
      receiptNo: receiptNo.trim(),
      note: note.trim() || undefined,
    };

    const res = await sendJson(`/api/v1/schools/${schoolCode}/finance/invoices/${selectedInvoice.id}/manual-payment`, "POST", payload);

    // The connection dropped: no answer came. The payment waits here; if the server did record it, the receipt number stops it from being recorded twice.
    if (res.status === 0) {
      await handleQueueOffline(parsedAmount);
      return;
    }
    setSubmitting(false);

    if (!res.ok) {
      setError(failureText(res.status, reasonOf(res, "The payment could not be recorded.")));
      return;
    }

    const data = res.data as { receiptNo: string; newAmountPaid: string } | undefined;
    setReceipt({
      invoiceNo: selectedInvoice.invoiceNo,
      amount: parsedAmount,
      channel,
      receiptNo: data?.receiptNo ?? receiptNo.trim(),
      newBalance: data ? balanceOf(selectedInvoice.totalAmount, data.newAmountPaid) : balanceOf(selectedInvoice.balance, parsedAmount),
      recordedAt: new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
    });
  };

  const resetAll = () => {
    setSelectedStudent(null);
    setSelectedInvoice(null);
    setInvoices([]);
    setStudents([]);
    setSearchQuery("");
    setAmount("");
    setReceiptNo("");
    setNote("");
    setReceipt(null);
    setError(null);
  };

  if (!schoolCode) {
    return (
      <div className="rounded-xl border border-line bg-canvas p-6 text-center text-xs text-fg-muted">
        Select or navigate into a school context to record payments.
      </div>
    );
  }

  // Success Receipt State
  if (receipt) {
    return (
      <div className="space-y-5 py-2">
        <div className="flex flex-col items-center justify-center text-center">
          <div
            className={`flex h-12 w-12 items-center justify-center rounded-full ${
              receipt.isOfflineQueued
                ? "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
                : "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"
            }`}
          >
            <CheckCircle2Icon className="h-7 w-7" />
          </div>
          <h3 className="mt-3 text-base font-bold text-fg">
            {receipt.isOfflineQueued ? "Payment Logged Offline" : "Payment Recorded Successfully"}
          </h3>
          <p className="text-xs text-fg-muted">
            {receipt.isOfflineQueued
              ? `Receipt #${receipt.receiptNo} is kept on this device only. It is sent when the connection returns, or with "Send now" in this tool.`
              : `Receipt #${receipt.receiptNo} logged into school accounts.`}
          </p>
        </div>

        <div className="rounded-2xl border border-line bg-canvas p-4 text-xs space-y-2.5 font-mono">
          {receipt.isOfflineQueued && (
            <div className="flex justify-between border-b border-line pb-2 font-semibold text-amber-600 dark:text-amber-400">
              <span>Status:</span>
              <span>Queued Locally (Offline)</span>
            </div>
          )}
          <div className="flex justify-between border-b border-line pb-2">
            <span className="text-fg-muted">Student:</span>
            <span className="font-semibold text-fg">{selectedStudent?.name}</span>
          </div>
          <div className="flex justify-between border-b border-line pb-2">
            <span className="text-fg-muted">Invoice:</span>
            <span className="text-fg">{receipt.invoiceNo}</span>
          </div>
          <div className="flex justify-between border-b border-line pb-2">
            <span className="text-fg-muted">Amount Paid:</span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">{formatNaira(receipt.amount)}</span>
          </div>
          <div className="flex justify-between border-b border-line pb-2">
            <span className="text-fg-muted">Payment Method:</span>
            <span className="text-fg">{CHANNEL_LABELS[receipt.channel]}</span>
          </div>
          <div className="flex justify-between pt-1">
            <span className="text-fg-muted">{receipt.isOfflineQueued ? "Balance once sent:" : "Remaining Balance:"}</span>
            <span className="font-semibold text-fg">{formatNaira(receipt.newBalance)}</span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={resetAll} className="flex items-center gap-1.5 text-xs">
            <RefreshCwIcon className="h-3.5 w-3.5" />
            <span>Record Another</span>
          </Button>
          <Button variant="primary" onClick={() => window.print()} className="flex items-center gap-1.5 text-xs">
            <ReceiptIcon className="h-3.5 w-3.5" />
            <span>Print Receipt</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PendingPayments schoolCode={schoolCode} userId={userId} />

      {error && (
        <Alert variant="error">
          <span>{error}</span>
        </Alert>
      )}

      {/* Step 1: Student Lookup */}
      {!selectedStudent ? (
        <div className="space-y-3">
          <div className="relative">
            <label htmlFor="student-search-input" className="sr-only">
              Search student by name or admission number
            </label>
            <input
              id="student-search-input"
              type="search"
              placeholder="Search student by name or admission #..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-line bg-canvas px-4 py-2.5 text-xs text-fg placeholder:text-fg-muted focus:border-brand-strong focus:outline-none"
              autoFocus
            />
            {searching && <span className="absolute right-3 top-3 text-[11px] text-fg-muted">Searching...</span>}
          </div>

          {visibleStudents.length > 0 && (
            <div className="max-h-56 overflow-y-auto rounded-xl border border-line bg-surface divide-y divide-line shadow-sm">
              {visibleStudents.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => chooseStudent(s)}
                  className="flex w-full items-center justify-between p-3 text-left text-xs transition-colors hover:bg-surface-2/60"
                >
                  <div>
                    <p className="font-semibold text-fg">{s.name}</p>
                    {s.admissionNo && <p className="text-[11px] font-mono text-fg-muted">{s.admissionNo}</p>}
                  </div>
                  {s.campusName && <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[10px] text-fg-muted">{s.campusName}</span>}
                </button>
              ))}
            </div>
          )}

          {searchQuery.length >= 2 && !searching && visibleStudents.length === 0 && (
            <div className="rounded-xl border border-line bg-surface p-6 text-center text-xs text-fg-muted">
              No students found matching &quot;{searchQuery}&quot;.
            </div>
          )}
        </div>
      ) : (
        /* Step 2: Payment Entry for Selected Student */
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-line bg-surface p-3 text-xs">
            <div>
              <p className="font-bold text-fg">{selectedStudent.name}</p>
              <p className="text-[11px] font-mono text-fg-muted">
                {selectedStudent.admissionNo || "No admission #"} {selectedStudent.campusName ? `· ${selectedStudent.campusName}` : ""}
              </p>
            </div>
            <button type="button" onClick={() => chooseStudent(null)} className="text-xs text-brand-fg hover:underline">
              Change
            </button>
          </div>

          {loadingInvoices ? (
            <div className="py-6 text-center text-xs text-fg-muted">Loading student invoices...</div>
          ) : invoices.length === 0 ? (
            !error && (
              <div className="rounded-xl border border-line bg-surface p-4 text-center text-xs text-fg-muted">
                This student has no invoice with anything left to pay.
              </div>
            )
          ) : (
            <>
              {/* Select Invoice */}
              <div>
                <SelectField
                  label="Select Invoice"
                  value={selectedInvoice?.id || ""}
                  options={invoices.map((inv) => ({
                    value: inv.id,
                    label: `${inv.periodLabel} (${inv.invoiceNo}) — ${formatNaira(inv.balance)} due`,
                  }))}
                  onChange={(e) => {
                    const found = invoices.find((inv) => inv.id === e.target.value);
                    if (found) {
                      setSelectedInvoice(found);
                      setAmount(String(found.balance));
                    }
                  }}
                />
              </div>

              {/* Amount & Method */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextField
                  label="Payment Amount (₦)"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />

                <SelectField
                  label="Payment Channel"
                  value={channel}
                  options={Object.entries(CHANNEL_LABELS).map(([value, label]) => ({ value, label }))}
                  onChange={(e) => setChannel(e.target.value as PaymentChannel)}
                />
              </div>

              {/* Receipt No / Slip Ref */}
              <TextField
                label="Receipt / Reference Number"
                placeholder="e.g. POS-98421 or CASH-002"
                required
                value={receiptNo}
                onChange={(e) => setReceiptNo(e.target.value)}
              />

              {/* Optional Notes */}
              <TextField
                label="Payment Note (Optional)"
                placeholder="e.g. Paid by father in bursary"
                maxLength={TYPED_NOTE_MAX}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />

              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <Button type="button" variant="secondary" onClick={() => chooseStudent(null)} disabled={submitting}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={submitting}>
                  Record {formatNaira(amount || 0)} Payment
                </Button>
              </div>
            </>
          )}
        </form>
      )}
    </div>
  );
}
