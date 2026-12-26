import type { Metadata } from "next";
import Link from "next/link";
import { Plus, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { DateRangeFilter, FilterSelect, Pagination, SearchInput } from "@/components/shared/url-state";
import { PaymentStatusBadge } from "@/components/shared/status-badges";
import { DateText, Money } from "@/components/layout/app-settings";
import { requirePage } from "@/server/auth/current-user";
import { can } from "@/lib/permissions";
import { int, oneOf, str } from "@/lib/params";
import { isDateKey } from "@/lib/dates";

export const metadata: Metadata = { title: "Purchases" };

export default async function PurchasesPage({ searchParams }: PageProps<"/purchases">) {
  const ctx = await requirePage("purchases:view");
  const sp = await searchParams;
  const from = str(sp, "from");
  const to = str(sp, "to");
  const [result, suppliers] = await Promise.all([
    ctx.repos.purchases.list({
      page: int(sp, "page", 1),
      pageSize: 25,
      search: str(sp, "q"),
      supplierId: str(sp, "supplier"),
      status: oneOf(sp, "status", ["paid", "partial", "unpaid"] as const),
      // Purchases are filtered by their calendar purchase date.
      fromISO: from && isDateKey(from) ? from : undefined,
      toISO: to && isDateKey(to) ? to : undefined,
    }),
    ctx.repos.suppliers.list(),
  ]);

  return (
    <>
      <PageHeader
        title="Purchases"
        description="Stock received from suppliers, with payment status."
        actions={
          can(ctx.user.role, "purchases:manage") && (
            <Button asChild>
              <Link href="/purchases/new">
                <Plus /> New purchase
              </Link>
            </Button>
          )
        }
      />
      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-col gap-2 border-b p-3 lg:flex-row lg:flex-wrap lg:items-center">
          <SearchInput placeholder="Purchase no., supplier invoice or supplier…" />
          <FilterSelect param="supplier" placeholder="Supplier" allLabel="All suppliers" options={suppliers.map((s) => ({ value: s.id, label: s.companyName ?? s.name }))} />
          <FilterSelect
            param="status"
            placeholder="Payment"
            allLabel="Any payment status"
            options={[
              { value: "paid", label: "Paid" },
              { value: "partial", label: "Partially paid" },
              { value: "unpaid", label: "Unpaid" },
            ]}
          />
          <DateRangeFilter className="lg:ml-auto" />
        </div>
        {result.items.length === 0 ? (
          <EmptyState icon={ShoppingCart} title="No purchases found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Purchase</th>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Supplier</th>
                  <th className="px-3 py-2.5 text-right font-medium">Items</th>
                  <th className="px-3 py-2.5 text-right font-medium">Total</th>
                  <th className="px-3 py-2.5 text-right font-medium">Paid</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {result.items.map((p) => (
                  <tr key={p.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/purchases/${p.id}`} className="font-medium text-primary hover:underline">
                        {p.purchaseNumber}
                      </Link>
                      {p.supplierInvoice && <div className="text-xs text-muted-foreground">Inv. {p.supplierInvoice}</div>}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      <DateText value={p.purchaseDate} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Link href={`/suppliers/${p.supplierId}`} className="hover:text-primary">
                        {p.supplierName}
                      </Link>
                    </td>
                    <td className="num px-3 py-2.5 text-right">{p.itemCount}</td>
                    <td className="px-3 py-2.5 text-right font-medium">
                      <Money value={p.total} />
                    </td>
                    <td className="px-3 py-2.5 text-right text-muted-foreground">
                      <Money value={p.paidAmount} />
                    </td>
                    <td className="px-4 py-2.5">
                      <PaymentStatusBadge status={p.paymentStatus} />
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
