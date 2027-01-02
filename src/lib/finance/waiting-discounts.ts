import { forTenant } from "@/lib/tenant/for-tenant";
import type { VerifiedTenantId } from "@/lib/tenant/verified-tenant";

// The discounts that wait for a school administrator (task 0107), of school invoices and program invoices alike, oldest first.

export type WaitingDiscount = {
  id: string;
  kind: "school" | "program";
  invoiceId: string;
  programId: string | null;
  invoiceNo: string;
  who: string;
  amount: number;
  reason: string;
  askedBy: string | null;
  askedAt: string;
};

const SHOWN = 100;
const full = (p: { firstName: string | null; lastName: string | null } | null | undefined) =>
  [p?.firstName, p?.lastName].filter(Boolean).join(" ");

export async function waitingDiscounts(tenantId: VerifiedTenantId): Promise<WaitingDiscount[]> {
  return forTenant(tenantId).transaction(async (tx) => {
    const school = await tx.invoiceDiscount.findMany({
      where: { tenantId, status: "PENDING" },
      include: { invoice: { select: { invoiceNo: true, student: { select: { firstName: true, lastName: true } } } } },
      orderBy: { createdAt: "asc" },
      take: SHOWN,
    });
    const program = await tx.programInvoiceDiscount.findMany({
      where: { tenantId, status: "PENDING" },
      include: {
        invoice: {
          select: {
            invoiceNo: true,
            participant: {
              select: {
                firstName: true,
                lastName: true,
                student: { select: { firstName: true, lastName: true } },
                staffRecord: { select: { firstName: true, lastName: true } },
                guardian: { select: { firstName: true, lastName: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
      take: SHOWN,
    });
    const askers = [...new Set([...school, ...program].map((d) => d.appliedByUserId))];
    const users = askers.length ? await tx.user.findMany({ where: { id: { in: askers } }, select: { id: true, name: true } }) : [];
    const names = new Map(users.map((u) => [u.id, u.name]));
    type Row = { id: string; invoiceId: string; appliedByUserId: string; amount: unknown; reason: string; createdAt: Date };
    const row = (d: Row, invoiceNo: string) => ({
      id: d.id,
      invoiceId: d.invoiceId,
      invoiceNo,
      amount: Number(d.amount),
      reason: d.reason,
      askedBy: names.get(d.appliedByUserId) ?? null,
      askedAt: d.createdAt.toISOString(),
    });
    return [
      ...school.map((d) => ({ ...row(d, d.invoice.invoiceNo), kind: "school" as const, programId: null, who: full(d.invoice.student) })),
      ...program.map((d) => {
        const p = d.invoice.participant;
        return {
          ...row(d, d.invoice.invoiceNo),
          kind: "program" as const,
          programId: d.programId,
          who: full(p.student) || full(p.staffRecord) || full(p.guardian) || full(p),
        };
      }),
    ].sort((a, b) => a.askedAt.localeCompare(b.askedAt));
  });
}
