"use client";

import { useEffect, useId, useState, useMemo } from "react";
import Link from "next/link";
import { useApi } from "@/components/academics/useApi";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { formatNaira } from "@/lib/finance/format";

export interface InvoiceListItem {
  id: string;
  invoiceNo: string;
  totalAmount: string | number;
  amountPaid: string | number;
  status: "UNPAID" | "PARTIALLY_PAID" | "PAID" | "WAIVED";
  dueDate?: string | null;
  createdAt: string;
  student: {
    id: string;
    firstName: string;
    lastName: string;
    admissionNo: string;
  };
  period: {
    id: string;
    label: string;
  };
}

/// One page of the invoice list, as `GET .../finance/invoices` answers it.
export interface InvoicePage {
  items: InvoiceListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/// Over every invoice the viewer may see, added up by the database (`summariseInvoices`).
export interface InvoiceTotals {
  invoiced: string;
  collected: string;
  outstanding: string;
}

interface InvoicesDashboardProps {
  schoolCode: string;
  firstPage: InvoicePage;
  totals: InvoiceTotals;
  periods: { id: string; label: string; isCurrent: boolean }[];
  canManageFinance: boolean;
  onRefresh?: () => void;
}

export function InvoicesDashboard({ schoolCode, firstPage, totals, periods, canManageFinance, onRefresh }: InvoicesDashboardProps) {
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [selectedPeriod, setSelectedPeriod] = useState<string>("ALL");
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);
  const generateId = useId(); // ties each label of the generator to its field (task 0066)
  // the generator opens on the CURRENT term, not the newest (task 0067)
  const [generatePeriodId, setGeneratePeriodId] = useState((periods.find((p) => p.isCurrent) ?? periods[0])?.id || "");
  const periodLabels = useMemo(() => new Map(periods.map((p) => [p.id, p.label])), [periods]);
  const [generateDueDate, setGenerateDueDate] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [generateMessage, setGenerateMessage] = useState<string | null>(null);

  const totalInvoiced = Number(totals.invoiced);
  const totalCollected = Number(totals.collected);
  const totalOutstanding = Number(totals.outstanding);
  const collectionRate = totalInvoiced > 0 ? (totalCollected / totalInvoiced) * 100 : 0;

  // the list is asked for again when the typing pauses, not at every key
  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  const asked = new URLSearchParams();
  if (selectedStatus !== "ALL") asked.set("status", selectedStatus);
  if (selectedPeriod !== "ALL") asked.set("periodId", selectedPeriod);
  if (search) asked.set("q", search);
  if (page > 1) asked.set("page", String(page));
  const query = asked.toString();
  // The first page of everything came with the screen; any other view is asked of the API, which searches and filters all the invoices.
  const path = query ? `/api/v1/schools/${schoolCode}/finance/invoices?${query}` : null;
  const { reply, error, fresh, reload } = useApi(path);
  const answer = path === null ? firstPage : ((reply?.data as unknown as InvoicePage | undefined) ?? firstPage);
  const failed = path !== null && !fresh && error !== null;
  const rows = failed ? [] : answer.items;
  const pages = Math.max(1, answer.totalPages);
  const firstShown = (answer.page - 1) * answer.pageSize + 1;

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsGenerating(true);
    setGenerateMessage(null);

    try {
      const res = await fetch(`/api/v1/schools/${schoolCode}/finance/invoices`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodId: generatePeriodId,
          dueDate: generateDueDate || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error?.message || "Failed to generate invoices");
      }

      setGenerateMessage(`Generated ${json.data.created} new invoices (${json.data.skipped} already existed/skipped).`);
      onRefresh?.();
      if (path !== null) void reload(false);
      setTimeout(() => {
        setIsGenerateOpen(false);
        setGenerateMessage(null);
      }, 2000);
    } catch (err: unknown) {
      setGenerateMessage(err instanceof Error ? err.message : "Generation failed");
    } finally {
      setIsGenerating(false);
    }
  };

  const statusBadge = (status: InvoiceListItem["status"]) => {
    switch (status) {
      case "PAID":
        return <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-ok-bg text-ok-fg">Paid</span>;
      case "PARTIALLY_PAID":
        return <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-warn-bg text-warn-fg">Partial</span>;
      case "WAIVED":
        return <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-info-bg text-info-fg">Waived</span>;
      case "UNPAID":
      default:
        return <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold bg-danger-bg text-danger-fg">Unpaid</span>;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-fg">Invoicing & Collections</h2>
          <p className="text-sm text-fg-muted">Track student fee balances, online Paystack payments, and automated reconciliations.</p>
        </div>

        {canManageFinance && (
          <Button type="button" variant="primary" className="min-h-11 px-5" onClick={() => setIsGenerateOpen(true)}>
            Generate Term Invoices
          </Button>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-line bg-surface shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-fg-muted">Total Invoiced</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-fg">{formatNaira(totalInvoiced)}</p>
        </div>
        <div className="p-4 rounded-xl border border-line bg-surface shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-ok-fg">Total Collected</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-ok-fg">{formatNaira(totalCollected)}</p>
        </div>
        <div className="p-4 rounded-xl border border-line bg-surface shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-danger-text">Outstanding</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-danger-text">{formatNaira(totalOutstanding)}</p>
        </div>
        <div className="p-4 rounded-xl border border-line bg-surface shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-fg">Collection Rate</p>
          <p className="mt-1 text-xl sm:text-2xl font-bold text-fg">{collectionRate.toFixed(1)}%</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {["ALL", "UNPAID", "PARTIALLY_PAID", "PAID", "WAIVED"].map((st) => (
            <button
              key={st}
              type="button"
              aria-pressed={selectedStatus === st}
              className={`min-h-11 px-3 py-1.5 rounded-lg text-xs font-semibold uppercase tracking-wider transition-colors ${
                selectedStatus === st ? "bg-brand-strong text-white shadow-sm" : "bg-surface-2 text-fg-muted hover:bg-surface-2"
              }`}
              onClick={() => {
                setSelectedStatus(st);
                setPage(1);
              }}
            >
              {st.replace("_", " ")}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          {periods.length > 1 && (
            <select
              aria-label="Filter by academic period"
              className="min-h-11 rounded-lg border border-line-strong bg-field px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
              value={selectedPeriod}
              onChange={(e) => {
                setSelectedPeriod(e.target.value);
                setPage(1);
              }}
            >
              <option value="ALL">All Periods</option>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            className="min-h-11 rounded-lg border border-line-strong bg-field px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring w-full md:w-64"
            placeholder="Search student or invoice..."
            aria-label="Search invoices by pupil, admission number or invoice number"
            maxLength={100}
            value={searchText}
            onChange={(e) => {
              setSearchText(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {failed && <Alert variant="error">{error}</Alert>}

      {/* Invoices Roll */}
      <div className="rounded-xl border border-line bg-surface overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm" aria-label="Invoices" aria-busy={path !== null && !fresh && !failed}>
            <thead className="bg-surface-2 border-b border-line text-fg-muted font-semibold">
              <tr>
                <th className="px-4 py-3">Invoice #</th>
                <th className="px-4 py-3">Student Name</th>
                <th className="px-4 py-3">Period</th>
                <th className="px-4 py-3 text-right">Total Due</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-fg-muted">
                    {failed ? "The invoices couldn't be loaded." : "No matching invoices found."}
                  </td>
                </tr>
              ) : (
                rows.map((inv) => (
                  <tr key={inv.id} className="hover:bg-surface-2 transition-colors">
                    <td className="px-4 py-4 font-mono font-medium text-fg">{inv.invoiceNo}</td>
                    <td className="px-4 py-4">
                      <p className="font-medium text-fg">
                        {inv.student.firstName} {inv.student.lastName}
                      </p>
                      <p className="font-mono text-xs text-fg-muted">{inv.student.admissionNo}</p>
                    </td>
                    <td className="px-4 py-4 text-fg-muted">{periodLabels.get(inv.period.id) ?? inv.period.label}</td>
                    <td className="px-4 py-4 text-right font-medium text-fg">{formatNaira(inv.totalAmount)}</td>
                    <td className="px-4 py-4 text-right text-ok-fg font-medium">{formatNaira(inv.amountPaid)}</td>
                    <td className="px-4 py-4 text-center">{statusBadge(inv.status)}</td>
                    <td className="px-4 py-4 text-right">
                      <Link
                        href={`/schools/${schoolCode}/finance/invoices/${inv.id}`}
                        className="inline-flex items-center justify-center min-h-9 px-3 text-xs font-semibold rounded-md bg-surface-2 text-fg hover:bg-line transition-colors"
                      >
                        View & Pay
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!failed && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-fg-muted">
            <p role="status">
              {rows.length === 0
                ? "No invoices"
                : answer.total === 1
                  ? "1 invoice"
                  : `${firstShown}–${firstShown + rows.length - 1} of ${answer.total} invoices`}
            </p>
            {pages > 1 && (
              <nav aria-label="Invoice pages" className="flex items-center gap-2">
                <Button type="button" variant="secondary" className="min-h-11" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <span className="font-medium text-fg">
                  Page {answer.page} of {pages}
                </span>
                <Button type="button" variant="secondary" className="min-h-11" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                  Next
                </Button>
              </nav>
            )}
          </div>
        )}
      </div>

      {/* Batch Generation Modal */}
      <Dialog open={isGenerateOpen} onClose={() => setIsGenerateOpen(false)} title="Batch Generate Term Invoices">
        <form onSubmit={handleGenerate} className="space-y-4 py-2">
          {generateMessage && (
            <div className="p-3 text-sm rounded bg-brand-tint text-brand-fg border border-brand-fg">{generateMessage}</div>
          )}

          <div className="space-y-1.5">
            <label htmlFor={`${generateId}-period`} className="text-sm font-medium text-fg">
              Academic Period
            </label>
            <select
              id={`${generateId}-period`}
              className="w-full min-h-11 rounded-lg border border-line-strong bg-field px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
              value={generatePeriodId}
              onChange={(e) => setGeneratePeriodId(e.target.value)}
              required
            >
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${generateId}-due`} className="text-sm font-medium text-fg">
              Due Date (Optional)
            </label>
            <input
              id={`${generateId}-due`}
              type="date"
              className="w-full min-h-11 rounded-lg border border-line-strong bg-field px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring"
              value={generateDueDate}
              onChange={(e) => setGenerateDueDate(e.target.value)}
            />
          </div>

          <p className="text-xs text-fg-muted">
            This action creates invoices for all active students enrolled in this period. Existing invoices are safely skipped (idempotent
            operation).
          </p>

          <div className="flex justify-end gap-3 pt-3">
            <Button type="button" variant="secondary" className="min-h-11" onClick={() => setIsGenerateOpen(false)} disabled={isGenerating}>
              Close
            </Button>
            <Button type="submit" variant="primary" className="min-h-11" disabled={isGenerating}>
              {isGenerating ? "Generating..." : "Generate Invoices"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
