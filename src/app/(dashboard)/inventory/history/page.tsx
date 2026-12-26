import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { DateRangeFilter, FilterSelect, Pagination, SearchInput } from "@/components/shared/url-state";
import { DateText } from "@/components/layout/app-settings";
import { InventoryTabs } from "@/features/inventory/inventory-tabs";
import { MovementTypeBadge, MOVEMENT_LABELS } from "@/features/inventory/movement-type";
import { requirePage } from "@/server/auth/current-user";
import { listMovements } from "@/server/services/inventory.service";
import { int, oneOf, str } from "@/lib/params";
import { isDateKey } from "@/lib/dates";
import { MOVEMENT_TYPES } from "@/types/domain";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Stock history" };

export default async function StockHistoryPage({ searchParams }: PageProps<"/inventory/history">) {
  const ctx = await requirePage("inventory:view");
  const sp = await searchParams;
  const from = str(sp, "from");
  const to = str(sp, "to");
  const result = await listMovements(ctx, {
    page: int(sp, "page", 1),
    pageSize: 30,
    type: oneOf(sp, "type", MOVEMENT_TYPES),
    search: str(sp, "q"),
    from: from && isDateKey(from) ? from : undefined,
    to: to && isDateKey(to) ? to : undefined,
  });

  return (
    <>
      <PageHeader title="Inventory" description="Complete, append-only record of every stock change — who, what, when and why." />
      <InventoryTabs />
      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-col gap-2 border-b p-3 lg:flex-row lg:flex-wrap lg:items-center">
          <SearchInput placeholder="Search medicine, batch or reason…" />
          <FilterSelect param="type" placeholder="Type" allLabel="All movement types" options={MOVEMENT_TYPES.filter((t) => !t.startsWith("transfer")).map((t) => ({ value: t, label: MOVEMENT_LABELS[t] }))} />
          <DateRangeFilter className="lg:ml-auto" />
        </div>
        {result.items.length === 0 ? (
          <EmptyState icon={History} title="No stock movements found" description="Adjust the filters or date range." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Medicine</th>
                  <th className="px-3 py-2.5 font-medium">Batch</th>
                  <th className="px-3 py-2.5 font-medium">Type</th>
                  <th className="px-3 py-2.5 text-right font-medium">Change</th>
                  <th className="px-3 py-2.5 text-right font-medium">Balance</th>
                  <th className="px-3 py-2.5 font-medium">Reason</th>
                  <th className="px-4 py-2.5 font-medium">By</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {result.items.map((m) => (
                  <tr key={m.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5 whitespace-nowrap text-muted-foreground">
                      <DateText value={m.createdAt} withTime />
                    </td>
                    <td className="px-3 py-2.5">
                      <Link href={`/medicines/${m.medicineId}`} className="font-medium hover:text-primary">
                        {m.medicineName}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-xs">{m.batchNumber}</td>
                    <td className="px-3 py-2.5">
                      <MovementTypeBadge type={m.type} />
                    </td>
                    <td className={cn("num px-3 py-2.5 text-right font-medium", m.quantity > 0 ? "text-success" : "text-destructive")}>
                      {m.quantity > 0 ? "+" : ""}
                      {m.quantity.toLocaleString()}
                    </td>
                    <td className="num px-3 py-2.5 text-right">{m.balanceAfter.toLocaleString()}</td>
                    <td className="max-w-64 truncate px-3 py-2.5 text-muted-foreground" title={m.reason ?? undefined}>
                      {m.refType && m.refId ? (
                        <Link href={`/${m.refType === "sale" ? "sales" : "purchases"}/${m.refId}`} className="hover:text-primary hover:underline">
                          {m.reason}
                        </Link>
                      ) : (
                        (m.reason ?? "—")
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{m.userName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={result.page} pageSize={result.pageSize} total={result.total} />
      </div>
    </>
  );
}
