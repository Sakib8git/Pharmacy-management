import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, HandCoins, HeartHandshake, Phone, ReceiptText, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { DateText, Money } from "@/components/layout/app-settings";
import { CollectDueDialog } from "@/features/business/dialogs";
import { requirePage } from "@/server/auth/current-user";
import { getDueOverview } from "@/server/services/dues.service";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Payment due" };

export default async function PaymentDuePage() {
  const ctx = await requirePage("customers:view");
  const { customers, totalDue, invoiceCount, overThirtyDays } = await getDueOverview(ctx);
  const canCollect = can(ctx.user.role, "customers:manage");

  return (
    <>
      <PageHeader
        title="Payment due"
        description="Customers who took medicine and still owe money. Dues are created at the POS when a selected customer pays less than the total (or chooses Pay later)."
      />

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: "Total due", value: <Money value={totalDue} />, icon: HandCoins, tone: totalDue ? "text-warning" : "" },
          { label: "Customers with due", value: customers.length, icon: Users, tone: customers.length ? "text-warning" : "" },
          { label: "Unpaid invoices", value: invoiceCount, icon: ReceiptText, tone: "" },
          { label: "Due for over 30 days", value: overThirtyDays, icon: CalendarClock, tone: overThirtyDays ? "text-destructive" : "" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border bg-card p-4">
            <div className="flex items-start justify-between">
              <span className="text-[13px] font-medium text-muted-foreground">{s.label}</span>
              <s.icon className={cn("size-4 text-muted-foreground", s.tone)} />
            </div>
            <div className={cn("num mt-1 text-2xl font-semibold", s.tone)}>{s.value}</div>
          </div>
        ))}
      </div>

      {customers.length === 0 ? (
        <div className="rounded-xl border bg-card">
          <EmptyState icon={HandCoins} title="No payment due" description="Everyone has paid in full." />
        </div>
      ) : (
        <div className="space-y-3">
          {customers.map((c) => (
            <section key={c.customerId} className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
              <div className="flex flex-col gap-3 p-4 md:flex-row md:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/customers/${c.customerId}`} className="font-semibold hover:text-primary">
                      {c.customerName}
                    </Link>
                    {c.isLoyal && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                        <HeartHandshake className="size-3" /> Loyal
                      </span>
                    )}
                    {c.oldestDays > 30 && <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">{c.oldestDays} days old</span>}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                    {c.customerPhone && (
                      <a href={`tel:${c.customerPhone}`} className="inline-flex items-center gap-1 hover:text-primary">
                        <Phone className="size-3" /> {c.customerPhone}
                      </a>
                    )}
                    <span>
                      Oldest due since <DateText value={c.oldestDueAt} /> ({c.oldestDays === 0 ? "today" : `${c.oldestDays} day${c.oldestDays === 1 ? "" : "s"} ago`})
                    </span>
                    <span>Last payment: {c.lastPaymentAt ? <DateText value={c.lastPaymentAt} /> : "none"}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground">Total due</div>
                    <Money value={c.totalDue} className="text-xl font-bold text-warning" />
                  </div>
                  {canCollect && <CollectDueDialog customerId={c.customerId} outstanding={c.totalDue} />}
                </div>
              </div>
              <div className="overflow-x-auto border-t">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2 font-medium">Invoice</th>
                      <th className="px-3 py-2 font-medium">Date</th>
                      <th className="px-3 py-2 text-right font-medium">Bill</th>
                      <th className="px-3 py-2 text-right font-medium">Paid</th>
                      <th className="px-4 py-2 text-right font-medium">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {c.invoices.map((i) => (
                      <tr key={i.id} className="hover:bg-muted/40">
                        <td className="px-4 py-2">
                          <Link href={`/sales/${i.id}`} className="font-medium text-primary hover:underline">
                            {i.invoiceNumber}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">
                          <DateText value={i.createdAt} withTime />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <Money value={i.total} />
                        </td>
                        <td className="px-3 py-2 text-right text-muted-foreground">
                          <Money value={i.paidAmount} />
                        </td>
                        <td className="px-4 py-2 text-right font-medium text-warning">
                          <Money value={i.dueAmount} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
      {customers.length > 0 && (
        <p className="mt-4 text-xs text-muted-foreground">
          Collected payments are applied to the oldest invoice first.{" "}
          <Button variant="link" size="sm" asChild className="h-auto p-0 text-xs">
            <Link href="/reports?type=customers">Customer report</Link>
          </Button>
        </p>
      )}
    </>
  );
}
