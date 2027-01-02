import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { ActivityView } from "@/components/activity/ActivityView";
import { PageHeader } from "@/components/shell/PageHeader";
import { mayOpenPage } from "@/lib/tenant/page-access";
import { requireTenantPage } from "@/lib/tenant/page-tenant";

export const metadata: Metadata = { title: "Activity log" };
export const dynamic = "force-dynamic";

// Who did what in this school (task 0109). The school's administrators; no `area`, so a support view does not open it. The API enforces the same.
export default async function ActivityPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { tenant } = await requireTenantPage(code);
  if (!mayOpenPage(tenant, "activity")) forbidden();

  return (
    <div className="space-y-6">
      <PageHeader title="Activity log" description={`What has been changed in ${tenant.tenantName}, by whom and when. Newest first.`} />
      <ActivityView schoolCode={tenant.address} />
    </div>
  );
}
