import type { Metadata } from "next";
import Link from "next/link";
import { Truck } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { SearchInput } from "@/components/shared/url-state";
import { Money } from "@/components/layout/app-settings";
import { SupplierDialog } from "@/features/suppliers/supplier-dialog";
import { requirePage } from "@/server/auth/current-user";
import { can } from "@/lib/permissions";
import { str } from "@/lib/params";

export const metadata: Metadata = { title: "Suppliers" };

export default async function SuppliersPage({ searchParams }: PageProps<"/suppliers">) {
  const ctx = await requirePage("suppliers:view");
  const sp = await searchParams;
  const suppliers = await ctx.repos.suppliers.listWithTotals(str(sp, "q"));
  const totals = suppliers.reduce((s, x) => ({ purchase: s.purchase + x.totalPurchase, outstanding: s.outstanding + x.outstanding }), { purchase: 0, outstanding: 0 });

  return (
    <>
      <PageHeader title="Suppliers" description="Distributors you buy from, with purchase totals and outstanding balances." actions={can(ctx.user.role, "suppliers:manage") && <SupplierDialog />} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <div className="rounded-xl border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Suppliers</div>
          <div className="num text-lg font-semibold">{suppliers.length}</div>
        </div>
        <div className="rounded-xl border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Total purchases</div>
          <div className="num text-lg font-semibold"><Money value={totals.purchase} /></div>
        </div>
        <div className="rounded-xl border bg-card px-4 py-3">
          <div className="text-xs text-muted-foreground">Outstanding to suppliers</div>
          <div className={`num text-lg font-semibold ${totals.outstanding > 0 ? "text-warning" : ""}`}><Money value={totals.outstanding} /></div>
        </div>
      </div>
      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="border-b p-3">
          <SearchInput placeholder="Search name, company, phone or email…" />
        </div>
        {suppliers.length === 0 ? (
          <EmptyState icon={Truck} title="No suppliers found" description="Add the distributors you purchase from." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Supplier</th>
                  <th className="px-3 py-2.5 font-medium">Contact</th>
                  <th className="px-3 py-2.5 text-right font-medium">Purchases</th>
                  <th className="px-3 py-2.5 text-right font-medium">Total</th>
                  <th className="px-3 py-2.5 text-right font-medium">Paid</th>
                  <th className="px-4 py-2.5 text-right font-medium">Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/suppliers/${s.id}`} className="font-medium hover:text-primary">
                        {s.companyName ?? s.name}
                      </Link>
                      {s.companyName && <div className="text-xs text-muted-foreground">{s.name}</div>}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      <div>{s.phone ?? "—"}</div>
                      {s.email && <div className="text-xs">{s.email}</div>}
                    </td>
                    <td className="num px-3 py-2.5 text-right">{s.purchaseCount}</td>
                    <td className="px-3 py-2.5 text-right"><Money value={s.totalPurchase} /></td>
                    <td className="px-3 py-2.5 text-right text-muted-foreground"><Money value={s.paidAmount} /></td>
                    <td className={`px-4 py-2.5 text-right font-medium ${s.outstanding > 0 ? "text-warning" : "text-muted-foreground"}`}><Money value={s.outstanding} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
