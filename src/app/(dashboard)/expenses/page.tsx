import type { Metadata } from "next";
import { Wallet } from "lucide-react";
import { format, parseISO, startOfMonth, subMonths } from "date-fns";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { DateRangeFilter, FilterSelect, Pagination } from "@/components/shared/url-state";
import { DateText, Money } from "@/components/layout/app-settings";
import { ExpenseDialog, ExpenseRowActions } from "@/features/business/dialogs";
import { requirePage } from "@/server/auth/current-user";
import { can } from "@/lib/permissions";
import { int, str } from "@/lib/params";
import { isDateKey, toDateKey, todayKey } from "@/lib/dates";
import { EXPENSE_CATEGORIES } from "@/types/domain";

export const metadata: Metadata = { title: "Expenses" };

export default async function ExpensesPage({ searchParams }: PageProps<"/expenses">) {
  const ctx = await requirePage("expenses:view");
  const sp = await searchParams;
  const today = todayKey();
  const from = str(sp, "from");
  const to = str(sp, "to");
  const sixMonthsStart = toDateKey(startOfMonth(subMonths(new Date(), 5)));
  const [result, recent] = await Promise.all([
    ctx.repos.expenses.list({
      page: int(sp, "page", 1),
      pageSize: 25,
      category: str(sp, "category"),
      fromKey: from && isDateKey(from) ? from : undefined,
      toKey: to && isDateKey(to) ? to : undefined,
    }),
    ctx.repos.expenses.listByDate(sixMonthsStart, today),
  ]);
  const canManage = can(ctx.user.role, "expenses:manage");

  // Monthly expense report (last 6 months) with the top categories.
  const months = new Map<string, { total: number; byCategory: Map<string, number> }>();
  for (let i = 5; i >= 0; i--) months.set(format(subMonths(new Date(), i), "yyyy-MM"), { total: 0, byCategory: new Map() });
  for (const e of recent) {
    const m = months.get(e.date.slice(0, 7));
    if (!m) continue;
    m.total += e.amount;
    m.byCategory.set(e.category, (m.byCategory.get(e.category) ?? 0) + e.amount);
  }
  const maxMonth = Math.max(...[...months.values()].map((m) => m.total), 1);

  return (
    <>
      <PageHeader title="Expenses" description="Operating costs such as rent, salaries and utilities. They are deducted in the profit & loss report." actions={canManage && <ExpenseDialog today={today} />} />

      <section className="mb-5 rounded-xl border bg-card p-4">
        <h2 className="mb-3 text-sm font-semibold">Monthly expenses</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {[...months].map(([key, m]) => {
            const top = [...m.byCategory].sort((a, b) => b[1] - a[1]).slice(0, 2);
            return (
              <div key={key} className="rounded-lg bg-muted/40 p-3">
                <div className="text-xs text-muted-foreground">{format(parseISO(`${key}-01`), "MMM yyyy")}</div>
                <div className="num mt-0.5 font-semibold">
                  <Money value={m.total} />
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-series-1" style={{ width: `${(m.total / maxMonth) * 100}%` }} />
                </div>
                <div className="mt-2 space-y-0.5 text-[11px] text-muted-foreground">
                  {top.length === 0 ? "No expenses" : top.map(([c, v]) => <div key={c} className="flex justify-between gap-2"><span className="truncate">{c}</span><Money value={v} compact /></div>)}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-col gap-2 border-b p-3 lg:flex-row lg:flex-wrap lg:items-center">
          <FilterSelect param="category" placeholder="Category" allLabel="All categories" options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: c }))} />
          <DateRangeFilter />
          <div className="text-sm lg:ml-auto">
            <span className="text-muted-foreground">Total for filter: </span>
            <Money value={result.sum} className="font-semibold" />
          </div>
        </div>
        {result.items.length === 0 ? (
          <EmptyState icon={Wallet} title="No expenses found" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Category</th>
                  <th className="px-3 py-2.5 font-medium">Description</th>
                  <th className="px-3 py-2.5 text-right font-medium">Amount</th>
                  {canManage && <th className="px-4 py-2.5" />}
                </tr>
              </thead>
              <tbody className="divide-y">
                {result.items.map((e) => (
                  <tr key={e.id} className="hover:bg-muted/40">
                    <td className="px-4 py-2.5 whitespace-nowrap"><DateText value={e.date} /></td>
                    <td className="px-3 py-2.5"><span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{e.category}</span></td>
                    <td className="px-3 py-2.5 text-muted-foreground">{e.description ?? "—"}</td>
                    <td className="px-3 py-2.5 text-right font-medium"><Money value={e.amount} /></td>
                    {canManage && <td className="px-4 py-2.5"><ExpenseRowActions expense={e} today={today} /></td>}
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
