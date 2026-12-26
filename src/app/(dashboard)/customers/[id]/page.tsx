import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, Pencil, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PAYMENT_METHOD_LABELS } from "@/components/shared/status-badges";
import { DateText, Money } from "@/components/layout/app-settings";
import { CollectDueDialog, CustomerDialog, DeleteCustomerButton } from "@/features/business/dialogs";
import { requirePage } from "@/server/auth/current-user";
import { getCustomerDetail } from "@/server/services/customer.service";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerDetailPage({ params }: PageProps<"/customers/[id]">) {
  const ctx = await requirePage("customers:view");
  const { id } = await params;
  const detail = await getCustomerDetail(ctx, id);
  if (!detail) notFound();
  const { customer: c, sales, payments, dueSales } = detail;
  const canManage = can(ctx.user.role, "customers:manage");

  return (
    <>
      <div className="mb-4">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/customers">
            <ArrowLeft /> Customers
          </Link>
        </Button>
      </div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{c.name}</h1>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            {c.phone && (
              <span className="flex items-center gap-1.5">
                <Phone className="size-3.5" /> {c.phone}
              </span>
            )}
            {c.address && (
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5" /> {c.address}
              </span>
            )}
            <span>
              Customer since <DateText value={c.createdAt} />
            </span>
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <DeleteCustomerButton customer={c} saleCount={c.saleCount} />
            <CustomerDialog
              customer={c}
              trigger={
                <Button variant="outline">
                  <Pencil /> Edit
                </Button>
              }
            />
            {c.outstanding > 0 && <CollectDueDialog customerId={c.id} outstanding={c.outstanding} />}
          </div>
        )}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Sales", c.saleCount.toLocaleString(), ""],
          ["Total purchases", <Money key="t" value={c.totalPurchases} />, ""],
          ["Last purchase", c.lastPurchaseAt ? <DateText key="l" value={c.lastPurchaseAt} /> : "—", ""],
          ["Outstanding due", <Money key="d" value={c.outstanding} />, c.outstanding > 0 ? "text-warning" : "text-success"],
        ].map(([label, value, tone]) => (
          <div key={String(label)} className="rounded-xl border bg-card px-4 py-3">
            <div className="text-xs text-muted-foreground">{label}</div>
            <div className={`num text-lg font-semibold ${tone}`}>{value}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Purchase history</CardTitle>
            <CardDescription>
              Latest {sales.length} of {detail.saleTotal} sales
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {sales.length === 0 ? (
              <EmptyState compact title="No purchases yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-6 pb-2 font-medium">Invoice</th>
                      <th className="px-3 pb-2 font-medium">Date</th>
                      <th className="px-3 pb-2 text-right font-medium">Total</th>
                      <th className="px-3 pb-2 text-right font-medium">Paid</th>
                      <th className="px-6 pb-2 text-right font-medium">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {sales.map((s) => (
                      <tr key={s.id}>
                        <td className="px-6 py-2.5">
                          <Link href={`/sales/${s.id}`} className="font-medium text-primary hover:underline">
                            {s.invoiceNumber}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          <DateText value={s.createdAt} withTime />
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Money value={s.total} />
                        </td>
                        <td className="px-3 py-2.5 text-right text-muted-foreground">
                          <Money value={s.paidAmount} />
                        </td>
                        <td className="px-6 py-2.5 text-right">{s.dueAmount > 0 ? <Money value={s.dueAmount} className="font-medium text-warning" /> : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Unpaid invoices</CardTitle>
            </CardHeader>
            <CardContent>
              {dueSales.length === 0 ? (
                <EmptyState compact title="No dues" />
              ) : (
                <ul className="divide-y text-sm">
                  {dueSales.map((s) => (
                    <li key={s.id} className="flex justify-between gap-3 py-2 first:pt-0">
                      <Link href={`/sales/${s.id}`} className="hover:text-primary">
                        {s.invoiceNumber}
                        <div className="text-xs text-muted-foreground">
                          <DateText value={s.createdAt} />
                        </div>
                      </Link>
                      <Money value={s.dueAmount} className="font-medium text-warning" />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Payments</CardTitle>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <EmptyState compact title="No payments yet" />
              ) : (
                <ul className="divide-y text-sm">
                  {payments.slice(0, 15).map((p) => (
                    <li key={p.id} className="flex justify-between gap-3 py-2 first:pt-0">
                      <div>
                        <div className="font-medium">
                          <Money value={p.amount} />
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {p.type === "due_collection" ? "Due collection" : "At sale"} · {PAYMENT_METHOD_LABELS[p.method]}
                        </div>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        <DateText value={p.createdAt} />
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
