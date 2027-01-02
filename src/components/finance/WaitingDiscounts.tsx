import Link from "next/link";
import { formatNaira } from "@/lib/finance/format";
import type { WaitingDiscount } from "@/lib/finance/waiting-discounts";

// The discounts waiting for the school's administrator (task 0107), on the Finance page. Each is decided on its invoice.

export function WaitingDiscounts({ schoolCode, items }: { schoolCode: string; items: WaitingDiscount[] }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="waiting-discounts" className="space-y-3 rounded-2xl border border-warn-line bg-warn-bg p-4">
      <h2 id="waiting-discounts" className="text-sm font-bold text-warn-fg">
        Discounts waiting for approval ({items.length})
      </h2>
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 p-3 text-sm">
            <span className="min-w-0 break-words text-fg">
              <span className="font-semibold">{item.who}</span> · {formatNaira(item.amount)} · {item.reason}
              {item.askedBy ? <span className="text-fg-muted"> (asked by {item.askedBy})</span> : null}
            </span>
            <Link
              className="shrink-0 py-1 font-semibold text-brand-fg underline underline-offset-2"
              href={
                item.kind === "school"
                  ? `/schools/${schoolCode}/finance/invoices/${item.invoiceId}`
                  : `/schools/${schoolCode}/programs/${item.programId}`
              }
            >
              {item.kind === "school" ? `Open ${item.invoiceNo}` : `Open the program (${item.invoiceNo})`}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
