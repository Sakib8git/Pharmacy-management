import type { Metadata } from "next";
import Link from "next/link";
import { Pill, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSelect, Pagination, SearchInput, SortHeader } from "@/components/shared/url-state";
import { ExpiryBadge, StockBadge } from "@/components/shared/status-badges";
import { MedicineThumb } from "@/components/shared/medicine-thumb";
import { Money } from "@/components/layout/app-settings";
import { MedicineRowActions } from "@/features/medicines/row-actions";
import { ImportExportMenu } from "@/features/medicines/import-export";
import { requirePage } from "@/server/auth/current-user";
import { searchMedicines } from "@/server/services/medicine.service";
import { can } from "@/lib/permissions";
import { int, oneOf, str } from "@/lib/params";

export const metadata: Metadata = { title: "Medicines" };

const PAGE_SIZE = 20;

export default async function MedicinesPage({ searchParams }: PageProps<"/medicines">) {
  const ctx = await requirePage("medicines:view");
  const sp = await searchParams;
  const archived = str(sp, "view") === "archived";
  const [result, categories, brands] = await Promise.all([
    searchMedicines(ctx, {
      search: str(sp, "q"),
      categoryId: str(sp, "category"),
      brand: str(sp, "brand"),
      stockStatus: oneOf(sp, "status", ["in", "low", "out"] as const),
      archived,
      sort: oneOf(sp, "sort", ["name", "price", "stock", "expiry", "created"] as const, "name"),
      dir: oneOf(sp, "dir", ["asc", "desc"] as const, "asc"),
      page: int(sp, "page", 1),
      pageSize: PAGE_SIZE,
    }),
    ctx.repos.categories.list(),
    ctx.repos.medicines.listBrands(),
  ]);
  const canManage = can(ctx.user.role, "medicines:manage");
  const filtered = Boolean(str(sp, "q") || str(sp, "category") || str(sp, "brand") || str(sp, "status"));

  return (
    <>
      <PageHeader
        title="Medicines"
        description="Your product catalog with live stock from every batch."
        actions={
          <>
            <ImportExportMenu canImport={canManage} />
            {canManage && (
              <Button asChild>
                <Link href="/medicines/new">
                  <Plus /> Add medicine
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:flex-wrap sm:items-center">
          <SearchInput placeholder="Search name, generic, barcode…" />
          <FilterSelect param="category" placeholder="Category" allLabel="All categories" options={categories.map((c) => ({ value: c.id, label: c.name }))} />
          <FilterSelect param="brand" placeholder="Brand" allLabel="All brands" options={brands.map((b) => ({ value: b, label: b }))} />
          <FilterSelect
            param="status"
            placeholder="Stock"
            allLabel="Any stock level"
            options={[
              { value: "in", label: "In stock" },
              { value: "low", label: "Low stock" },
              { value: "out", label: "Out of stock" },
            ]}
          />
          <div className="sm:ml-auto">
            <FilterSelect
              param="view"
              placeholder="View"
              allLabel="Active products"
              options={[{ value: "archived", label: "Archived" }]}
              className="sm:w-40"
            />
          </div>
        </div>

        {result.items.length === 0 ? (
          <EmptyState
            icon={Pill}
            title={filtered ? "No medicines match your filters" : archived ? "No archived medicines" : "No medicines yet"}
            description={filtered ? "Try a different search or clear the filters." : archived ? undefined : "Add your first product or import a CSV/Excel file."}
            action={
              !filtered && !archived && canManage ? (
                <Button asChild>
                  <Link href="/medicines/new">
                    <Plus /> Add medicine
                  </Link>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-muted/40 text-xs text-muted-foreground">
                <tr className="text-left">
                  <th className="px-4 py-2.5 font-medium">
                    <SortHeader label="Medicine" field="name" />
                  </th>
                  <th className="px-3 py-2.5 font-medium">Category</th>
                  <th className="px-3 py-2.5 font-medium">Brand</th>
                  <th className="px-3 py-2.5 text-right font-medium">
                    <SortHeader label="Price" field="price" className="justify-end" />
                  </th>
                  <th className="px-3 py-2.5 text-right font-medium">
                    <SortHeader label="Stock" field="stock" />
                  </th>
                  <th className="px-3 py-2.5 font-medium">
                    <SortHeader label="Next expiry" field="expiry" />
                  </th>
                  <th className="w-12 px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {result.items.map((m) => (
                  <tr key={m.id} className="group transition-colors hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/medicines/${m.id}`} className="flex items-center gap-3">
                        <MedicineThumb imageKey={m.imageKey} dosageForm={m.dosageForm} name={m.name} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate font-medium group-hover:text-primary">
                            {m.name} {m.strength && <span className="font-normal text-muted-foreground">{m.strength}</span>}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {[m.genericName, m.dosageForm].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{m.categoryName ?? "—"}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{m.brandName ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right">
                      <Money value={m.sellingPrice} />
                      <span className="block text-xs text-muted-foreground">per {m.unitType}</span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="num font-medium">
                        {m.stock.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">{m.unitType}</span>
                      </div>
                      <div className="mt-0.5">
                        <StockBadge stock={m.stock} minStock={m.minStock} />
                      </div>
                    </td>
                    <td className="px-3 py-2.5">{m.nearestExpiry ? <ExpiryBadge expiryDate={m.nearestExpiry} /> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-3 py-2.5 text-right">
                      <MedicineRowActions id={m.id} name={m.name} canManage={canManage} archived={archived} />
                    </td>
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
