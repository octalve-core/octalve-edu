// What is still owed on an invoice, for a screen in the browser. Pure: no database and no server module (see format.ts). The server decides again when money is recorded (lib/finance/service.ts).

/// Naira in whole kobo, so that amounts are added and subtracted as integers, never as fractions. The API sends an amount as text ("75000", "1234.5").
const kobo = (naira: string | number): number => Math.round(Number(naira) * 100);

/// What is left to pay, in naira: the total less what has been paid, to the kobo, and never below zero.
export const balanceOf = (totalAmount: string | number, amountPaid: string | number): number =>
  Math.max(0, kobo(totalAmount) - kobo(amountPaid)) / 100;

/// One row of `GET .../finance/invoices`, as far as the payment tools read it.
export type InvoiceRow = {
  id: string;
  invoiceNo: string;
  totalAmount: string | number;
  amountPaid: string | number;
  status: string;
  period?: { label: string } | null;
};

export type OpenInvoice = { id: string; invoiceNo: string; periodLabel: string; totalAmount: string | number; balance: number };

/// The invoices a payment can be made on, in the order given: a paid or waived invoice takes no payment, and neither does one with nothing left on it.
export function openInvoices(rows: readonly InvoiceRow[]): OpenInvoice[] {
  return rows
    .filter((row) => row.status !== "PAID" && row.status !== "WAIVED")
    .map((row) => ({
      id: row.id,
      invoiceNo: row.invoiceNo,
      periodLabel: row.period?.label ?? "Term invoice",
      totalAmount: row.totalAmount,
      balance: balanceOf(row.totalAmount, row.amountPaid),
    }))
    .filter((invoice) => invoice.balance > 0);
}
