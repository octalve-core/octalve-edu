import type { Metadata } from "next";
import { forbidden, notFound } from "next/navigation";
import { InvoiceDetailView, type InvoiceDetailData } from "@/components/finance/InvoiceDetailView";
import { discountWaits } from "@/lib/finance/discount-rules";
import { canPayOnline, canRecordPayment } from "@/lib/finance/payment-access";
import { getStudentInvoice } from "@/lib/finance/service";
import { partPaymentFor } from "@/lib/finance/part-payment-service";
import { mayOpenPage } from "@/lib/tenant/page-access";
import { requireTenantPage } from "@/lib/tenant/page-tenant";

export const metadata: Metadata = { title: "Invoice" };
export const dynamic = "force-dynamic";

// One invoice: what was charged, what was paid, the discounts, the way to pay or record a payment, and what the school's rule says about paying it in parts. Who may open it is
// decided by `getStudentInvoice` (finance staff any, a campus administrator their campus's); a refusal or a missing invoice is the same 404, so an id says nothing. No support area:
// finance is not a grantable area (ADR 0017). The buttons to pay online and to record a payment are given to the people their two routes answer (payment-access.ts): a campus administrator, who has
// already been held to their own campus here, records a payment and does not start an online one.
export default async function InvoicePage({ params }: { params: Promise<{ code: string; id: string }> }) {
  const { code, id } = await params;
  const { session, tenant } = await requireTenantPage(code);
  if (!mayOpenPage(tenant, "finance")) forbidden();
  const canManageFinance = tenant.role === "ADMIN" || tenant.permissions.includes("CAN_MANAGE_FINANCE");

  let invoice;
  try {
    invoice = await getStudentInvoice(tenant.tenantId, id, {
      userId: session.userId,
      roles: [tenant.role],
      permissions: [...tenant.permissions],
      campusId: tenant.campusId,
    });
  } catch {
    notFound();
  }
  const partPayment = await tenant.run((tx) => partPaymentFor(tx, tenant.tenantId, invoice));
  const settings = await tenant.run((tx) => tx.schoolSettings.findUniqueOrThrow({ where: { tenantId: tenant.tenantId } }));
  const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  return (
    <InvoiceDetailView
      schoolCode={tenant.address}
      invoice={plain(invoice) as unknown as InvoiceDetailData}
      canManageFinance={canManageFinance && !tenant.support}
      canPayOnline={canPayOnline(tenant) && !tenant.support && !session.family}
      canRecordPayment={canRecordPayment(tenant) && !tenant.support}
      canChangeRules={tenant.role === "ADMIN" && !tenant.support}
      canDecideDiscounts={tenant.role === "ADMIN" && !tenant.support}
      discountsWait={discountWaits(settings.discountWorkflowMode, undefined, tenant.role)}
      viewerId={session.userId}
      partPayment={plain(partPayment)}
      tenantName={tenant.tenantName}
    />
  );
}
