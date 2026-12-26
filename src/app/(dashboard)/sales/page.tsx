import type { Metadata } from "next";
import Link from "next/link";
import { Plus, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { DateRangeFilter, FilterSelect, Pagination, SearchInput } from "@/components/shared/url-state";
import { PAYMENT_METHOD_LABELS } from "@/components/shared/status-badges";
import { DateText, Money } from "@/components/layout/app-settings";
import { requirePage } from "@/server/auth/current-user";
import { listSales, salesSummary } from "@/server/services/sale.service";
import { can } from "@/lib/permissions";
import { int, oneOf, str } from "@/lib/params";
import { isDateKey } from "@/lib/dates";
import { PAYMENT_METHODS } from "@/types/domain";

export const metadata: Metadata = { title: "Sales" };

export default async function SalesPage({ searchParams }: PageProps<"/sales">) {
  const ctx = await requirePage("sales:view");
  const sp = await searchParams;
  const from = str(sp, "from");
  const to = str(sp, "to");
  const range = { from: from && isDateKey(from) ? from : undefined, to: to && isDateKey(to) ? to : undefined };
  const [result, summary] = await Promise.all([
    listSales(ctx, { page: int(sp, "page", 1), pageSize: 25, search: str(sp, "q"), paymentMethod: oneOf(sp, "method", PAYMENT_METHODS), ...range }),
    salesSummary(ctx, range.from, range.to),
  ]);
  const showProfit = can(ctx.user.role, "reports:view");

  return (
    <>
      <PageHeader
        title="Sales"
        description="Every completed sale with its invoice."
        actions={
          can(ctx.user.role, "pos:use") && (
            <Button asChild>
              <Link href="/pos">
                <Plus /> New sale
              </Link>
            </Button>
          )
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Invoices", summary.count.toLocaleString()],
          ["Revenue", <Money key="r" value={summary.total} />],
          ...(showProfit ? [["Gross profit", <Money key="p" value={summary.profit} />]] : []),
          ["Outstanding due", <Money key="d" value={summary.due} />],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border bg-card px-4 py-3">
            <div className="text-xs text-muted-foreground">
              {label as string} {range.from || range.to ? "· selected range" : "· all time"}
            </div>
            <div className="num mt-0.5 text-lg font-semibold">{value}</div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-col gap-2 border-b p-3 lg:flex-row lg:flex-wrap lg:items-center">
          <SearchInput placeholder="Invoice, customer name or phone…" />
          <FilterSelect param="method" placeholder="Payment" allLabel="All payment methods" options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))} />
          <DateRangeFilter className="lg:ml-auto" />
        </div>
        {result.items.length === 0 ? (
          <EmptyState icon={ReceiptText} title="No sales found" description="Completed sales appear here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Invoice</th>
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Customer</th>
                  <th className="px-3 py-2.5 font-medium">Payment</th>
                  <th className="px-3 py-2.5 font-medium">Cashier</th>
                  <th className="px-3 py-2.5 text-right font-medium">Total</th>
                  {showProfit && <th className="px-3 py-2.5 text-right font-medium">Profit</th>}
                  <th className="px-4 py-2.5 text-right font-medium">Due</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {result.items.map((s) => (
                  <tr key={s.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <Link href={`/sales/${s.id}`} className="font-medium text-primary hover:underline">
                        {s.invoiceNumber}
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                      <DateText value={s.createdAt} withTime />
                    </td>
                    <td className="px-3 py-2.5">{s.customerName ?? <span className="text-muted-foreground">Walk-in</span>}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{PAYMENT_METHOD_LABELS[s.paymentMethod]}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{s.userName}</td>
                    <td className="px-3 py-2.5 text-right font-medium">
                      <Money value={s.total} />
                    </td>
                    {showProfit && (
                      <td className="px-3 py-2.5 text-right text-muted-foreground">
                        <Money value={s.profit} />
                      </td>
                    )}
                    <td className="px-4 py-2.5 text-right">{s.dueAmount > 0 ? <Money value={s.dueAmount} className="font-medium text-warning" /> : <span className="text-muted-foreground">—</span>}</td>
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
