import type { Metadata } from "next";
import Link from "next/link";
import { Boxes, CircleDollarSign, PackagePlus, PackageX, TrendingDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSelect, Pagination, SearchInput, SortHeader } from "@/components/shared/url-state";
import { ExpiryBadge, StockBadge } from "@/components/shared/status-badges";
import { MedicineThumb } from "@/components/shared/medicine-thumb";
import { Money } from "@/components/layout/app-settings";
import { InventoryTabs } from "@/features/inventory/inventory-tabs";
import { StockInDialog } from "@/features/inventory/stock-dialogs";
import { requirePage } from "@/server/auth/current-user";
import { searchMedicines } from "@/server/services/medicine.service";
import { can } from "@/lib/permissions";
import { formatNumber } from "@/lib/money";
import { int, oneOf, str } from "@/lib/params";
import { todayKey } from "@/lib/dates";

export const metadata: Metadata = { title: "Inventory" };

export default async function InventoryPage({ searchParams }: PageProps<"/inventory">) {
  const ctx = await requirePage("inventory:view");
  const sp = await searchParams;
  const today = todayKey();
  const [result, categories, all, liveBatches] = await Promise.all([
    searchMedicines(ctx, {
      search: str(sp, "q"),
      categoryId: str(sp, "category"),
      stockStatus: oneOf(sp, "status", ["in", "low", "out"] as const),
      sort: oneOf(sp, "sort", ["name", "stock", "expiry"] as const, "name"),
      dir: oneOf(sp, "dir", ["asc", "desc"] as const, "asc"),
      page: int(sp, "page", 1),
      pageSize: 25,
    }),
    ctx.repos.categories.list(),
    ctx.repos.medicines.listAllWithStock(ctx.branchId, today),
    ctx.repos.batches.listWithMedicine({ branchId: ctx.branchId, inStockOnly: true, expiryAfter: today }),
  ]);
  const canManage = can(ctx.user.role, "inventory:manage");
  const units = all.reduce((s, m) => s + m.stock, 0);
  const value = liveBatches.reduce((s, b) => s + b.quantity * b.purchasePrice, 0);
  const low = all.filter((m) => m.stock > 0 && m.stock <= m.minStock).length;
  const out = all.filter((m) => m.stock === 0).length;

  return (
    <>
      <PageHeader title="Inventory" description="Sellable stock per product, calculated from non-expired batches." actions={canManage && <StockInDialog />} />
      <InventoryTabs />

      <section className="mb-5 grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard label="Sellable units" value={formatNumber(units)} icon={Boxes} tone="primary" hint={`${liveBatches.length} live batches`} />
        <StatCard label="Stock value (cost)" value={<Money value={value} />} icon={CircleDollarSign} tone="info" hint="non-expired batches" />
        <StatCard label="Low stock" value={low} icon={TrendingDown} tone={low ? "warning" : "default"} href="/inventory?status=low" hint="at or below minimum" />
        <StatCard label="Out of stock" value={out} icon={PackageX} tone={out ? "danger" : "default"} href="/inventory?status=out" hint="no sellable stock" />
      </section>

      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
          <SearchInput placeholder="Search medicine or barcode…" />
          <FilterSelect param="category" placeholder="Category" allLabel="All categories" options={categories.map((c) => ({ value: c.id, label: c.name }))} />
          <FilterSelect
            param="status"
            placeholder="Stock level"
            allLabel="Any stock level"
            options={[
              { value: "low", label: "Low stock" },
              { value: "out", label: "Out of stock" },
              { value: "in", label: "Healthy" },
            ]}
          />
        </div>
        {result.items.length === 0 ? (
          <EmptyState icon={Boxes} title="No products match" description="Try another search or filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">
                    <SortHeader label="Medicine" field="name" />
                  </th>
                  <th className="px-3 py-2.5 font-medium">Category</th>
                  <th className="px-3 py-2.5 text-right font-medium">
                    <SortHeader label="Sellable" field="stock" />
                  </th>
                  <th className="px-3 py-2.5 text-right font-medium">Min</th>
                  <th className="px-3 py-2.5 text-right font-medium">Expired on shelf</th>
                  <th className="px-3 py-2.5 text-right font-medium">Batches</th>
                  <th className="px-3 py-2.5 font-medium">
                    <SortHeader label="Next expiry" field="expiry" />
                  </th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  {canManage && <th className="px-4 py-2.5" />}
                </tr>
              </thead>
              <tbody className="divide-y">
                {result.items.map((m) => (
                  <tr key={m.id} className="group hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/medicines/${m.id}`} className="flex items-center gap-3">
                        <MedicineThumb imageKey={m.imageKey} dosageForm={m.dosageForm} name={m.name} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate font-medium group-hover:text-primary">
                            {m.name} <span className="font-normal text-muted-foreground">{m.strength}</span>
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">{m.genericName}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{m.categoryName ?? "—"}</td>
                    <td className="num px-3 py-2.5 text-right font-medium">
                      {m.stock.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">{m.unitType}</span>
                    </td>
                    <td className="num px-3 py-2.5 text-right text-muted-foreground">{m.minStock}</td>
                    <td className={`num px-3 py-2.5 text-right ${m.expiredStock ? "font-medium text-destructive" : "text-muted-foreground"}`}>{m.expiredStock || "—"}</td>
                    <td className="num px-3 py-2.5 text-right text-muted-foreground">{m.batchCount}</td>
                    <td className="px-3 py-2.5">{m.nearestExpiry ? <ExpiryBadge expiryDate={m.nearestExpiry} today={today} /> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-3 py-2.5">
                      <StockBadge stock={m.stock} minStock={m.minStock} />
                    </td>
                    {canManage && (
                      <td className="px-4 py-2.5 text-right">
                        <StockInDialog
                          medicine={{ id: m.id, name: [m.name, m.strength].filter(Boolean).join(" ") }}
                          trigger={
                            <Button variant="ghost" size="sm">
                              <PackagePlus /> Stock in
                            </Button>
                          }
                        />
                      </td>
                    )}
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
