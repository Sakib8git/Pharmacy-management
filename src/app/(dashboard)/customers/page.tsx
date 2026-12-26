import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSelect, Pagination, SearchInput } from "@/components/shared/url-state";
import { DateText, Money } from "@/components/layout/app-settings";
import { CustomerDialog } from "@/features/business/dialogs";
import { requirePage } from "@/server/auth/current-user";
import { can } from "@/lib/permissions";
import { int, str } from "@/lib/params";

export const metadata: Metadata = { title: "Customers" };

const PAGE_SIZE = 25;

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const ctx = await requirePage("customers:view");
  const sp = await searchParams;
  const all = await ctx.repos.customers.listWithTotals(str(sp, "q"));
  const withDue = str(sp, "due") === "1";
  const rows = withDue ? all.filter((c) => c.outstanding > 0).sort((a, b) => b.outstanding - a.outstanding) : all;
  const page = int(sp, "page", 1);
  const items = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalDue = all.reduce((s, c) => s + c.outstanding, 0);
  const debtors = all.filter((c) => c.outstanding > 0).length;

  return (
    <>
      <PageHeader title="Customers" description="Registered customers, their purchases and dues. Sales never require a customer." actions={can(ctx.user.role, "customers:manage") && <CustomerDialog />} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="rounded-xl border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Customers</div>
          <div className="num text-lg font-semibold">{all.length}</div>
        </div>
        <Link href="/customers?due=1" className="rounded-xl border bg-card px-4 py-3 transition-colors hover:border-warning/40">
          <div className="text-xs text-muted-foreground">Customers with due</div>
          <div className={`num text-lg font-semibold ${debtors ? "text-warning" : ""}`}>{debtors}</div>
        </Link>
        <div className="rounded-xl border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Total outstanding due</div>
          <div className={`num text-lg font-semibold ${totalDue ? "text-warning" : ""}`}>
            <Money value={totalDue} />
          </div>
        </div>
      </div>
      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center">
          <SearchInput placeholder="Search name or phone…" />
          <FilterSelect param="due" placeholder="Due" allLabel="All customers" options={[{ value: "1", label: "With outstanding due" }]} />
        </div>
        {items.length === 0 ? (
          <EmptyState icon={Users} title="No customers found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Customer</th>
                  <th className="px-3 py-2.5 font-medium">Phone</th>
                  <th className="px-3 py-2.5 text-right font-medium">Sales</th>
                  <th className="px-3 py-2.5 text-right font-medium">Total purchases</th>
                  <th className="px-3 py-2.5 font-medium">Last purchase</th>
                  <th className="px-4 py-2.5 text-right font-medium">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/customers/${c.id}`} className="font-medium hover:text-primary">
                        {c.name}
                      </Link>
                      {c.address && <div className="truncate text-xs text-muted-foreground">{c.address}</div>}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{c.phone ?? "—"}</td>
                    <td className="num px-3 py-2.5 text-right">{c.saleCount}</td>
                    <td className="px-3 py-2.5 text-right">
                      <Money value={c.totalPurchases} />
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{c.lastPurchaseAt ? <DateText value={c.lastPurchaseAt} /> : "—"}</td>
                    <td className="px-4 py-2.5 text-right">{c.outstanding > 0 ? <Money value={c.outstanding} className="font-medium text-warning" /> : <span className="text-muted-foreground">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={rows.length} />
      </div>
    </>
  );
}
