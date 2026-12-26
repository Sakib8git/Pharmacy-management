import type { Metadata } from "next";
import Link from "next/link";
import { Layers, MinusCircle, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSelect, Pagination, SearchInput } from "@/components/shared/url-state";
import { ExpiryBadge } from "@/components/shared/status-badges";
import { DateText, Money } from "@/components/layout/app-settings";
import { InventoryTabs } from "@/features/inventory/inventory-tabs";
import { AdjustStockDialog, StockInDialog, StockOutDialog, WriteOffButton } from "@/features/inventory/stock-dialogs";
import { requirePage } from "@/server/auth/current-user";
import { can } from "@/lib/permissions";
import { int, oneOf, str } from "@/lib/params";
import { isExpired, todayKey } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Batches" };

const PAGE_SIZE = 30;

export default async function BatchesPage({ searchParams }: PageProps<"/inventory/batches">) {
  const ctx = await requirePage("inventory:view");
  const sp = await searchParams;
  const today = todayKey();
  const state = oneOf(sp, "state", ["live", "expired", "empty"] as const);
  const all = await ctx.repos.batches.listWithMedicine({
    branchId: ctx.branchId,
    search: str(sp, "q"),
    inStockOnly: state !== "empty" && state !== undefined ? true : undefined,
    expiryAfter: state === "live" ? today : undefined,
    expiryOnOrBefore: state === "expired" ? today : undefined,
  });
  const rows = state === "empty" ? all.filter((b) => b.quantity === 0) : state ? all : all.filter((b) => b.quantity > 0);
  const page = int(sp, "page", 1);
  const items = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const canManage = can(ctx.user.role, "inventory:manage");

  return (
    <>
      <PageHeader title="Inventory" description="Every batch with its own quantity, cost and expiry." actions={canManage && <StockInDialog />} />
      <InventoryTabs />
      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center">
          <SearchInput placeholder="Search medicine or batch number…" />
          <FilterSelect
            param="state"
            placeholder="Batch state"
            allLabel="All batches with stock"
            options={[
              { value: "live", label: "Sellable (not expired)" },
              { value: "expired", label: "Expired with stock" },
              { value: "empty", label: "Empty (sold out)" },
            ]}
            className="sm:w-56"
          />
        </div>
        {items.length === 0 ? (
          <EmptyState icon={Layers} title="No batches found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Medicine</th>
                  <th className="px-3 py-2.5 font-medium">Batch</th>
                  <th className="px-3 py-2.5 text-right font-medium">Quantity</th>
                  <th className="px-3 py-2.5 text-right font-medium">Cost / unit</th>
                  <th className="px-3 py-2.5 text-right font-medium">Value</th>
                  <th className="px-3 py-2.5 font-medium">Expiry</th>
                  {canManage && <th className="px-4 py-2.5 text-right font-medium">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((b) => {
                  const expired = isExpired(b.expiryDate, today);
                  const ref = { id: b.id, batchNumber: b.batchNumber, quantity: b.quantity, medicineName: b.medicineName, unitType: b.unitType };
                  return (
                    <tr key={b.id} className={cn("hover:bg-muted/40", expired && b.quantity > 0 && "bg-destructive/[0.04]")}>
                      <td className="px-4 py-2.5">
                        <Link href={`/medicines/${b.medicineId}`} className="font-medium hover:text-primary">
                          {b.medicineName} <span className="font-normal text-muted-foreground">{b.strength}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs">{b.batchNumber}</td>
                      <td className="num px-3 py-2.5 text-right font-medium">
                        {b.quantity.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">/ {b.initialQuantity.toLocaleString()}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Money value={b.purchasePrice} />
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Money value={b.quantity * b.purchasePrice} />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <DateText value={b.expiryDate} />
                          {b.quantity > 0 && <ExpiryBadge expiryDate={b.expiryDate} today={today} />}
                        </div>
                      </td>
                      {canManage && (
                        <td className="px-4 py-2.5">
                          <div className="flex justify-end gap-1">
                            {expired && b.quantity > 0 ? (
                              <WriteOffButton batch={{ ...ref, valueAtCost: b.quantity * b.purchasePrice }} />
                            ) : (
                              <StockOutDialog
                                batch={ref}
                                trigger={
                                  <Button variant="ghost" size="sm" disabled={b.quantity === 0}>
                                    <MinusCircle /> Out
                                  </Button>
                                }
                              />
                            )}
                            <AdjustStockDialog
                              batch={ref}
                              trigger={
                                <Button variant="ghost" size="sm">
                                  <SlidersHorizontal /> Adjust
                                </Button>
                              }
                            />
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} />
      </div>
    </>
  );
}
