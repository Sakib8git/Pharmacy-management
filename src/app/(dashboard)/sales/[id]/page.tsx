import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DateText, Money } from "@/components/layout/app-settings";
import { requirePage } from "@/server/auth/current-user";
import { getSaleDetail } from "@/server/services/sale.service";
import { can } from "@/lib/permissions";
import { getT } from "@/i18n/server";

export const metadata: Metadata = { title: "Sale details" };

export default async function SaleDetailPage({ params }: PageProps<"/sales/[id]">) {
  const ctx = await requirePage("sales:view");
  const { id } = await params;
  const detail = await getSaleDetail(ctx, id);
  if (!detail) notFound();
  const { sale: s, items } = detail;
  const showCost = can(ctx.user.role, "reports:view");
  const t = await getT();

  return (
    <>
      <div className="mb-4">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/sales">
            <ArrowLeft /> {t("sales.title")}
          </Link>
        </Button>
      </div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{s.invoiceNumber}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            <DateText value={s.createdAt} withTime /> · {t("sales.by", { name: s.userName })}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <a href={`/invoice/${s.id}?format=thermal&print=1`} target="_blank" rel="noopener">
              <Printer /> {t("sales.receipt")}
            </a>
          </Button>
          <Button asChild>
            <a href={`/invoice/${s.id}?print=1`} target="_blank" rel="noopener">
              <Printer /> {t("sales.printInvoice")}
            </a>
          </Button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t("sales.items")}</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-6 pb-2 font-medium">{t("common.medicine")}</th>
                    <th className="px-3 pb-2 font-medium">{t("sales.batchExpiry")}</th>
                    <th className="px-3 pb-2 text-right font-medium">{t("sales.qty")}</th>
                    <th className="px-3 pb-2 text-right font-medium">{t("common.price")}</th>
                    <th className="px-3 pb-2 text-right font-medium">{t("pos.discount")}</th>
                    {showCost && <th className="px-3 pb-2 text-right font-medium">{t("sales.cost")}</th>}
                    <th className="px-6 pb-2 text-right font-medium">{t("common.amount")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {items.map((i) => (
                    <tr key={i.id}>
                      <td className="px-6 py-2.5 font-medium">
                        <Link href={`/medicines/${i.medicineId}`} className="hover:text-primary">
                          {i.medicineName}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">
                        <span className="font-mono">{i.batchNumber}</span> · <DateText value={i.expiryDate} />
                      </td>
                      <td className="num px-3 py-2.5 text-right">{i.quantity}</td>
                      <td className="px-3 py-2.5 text-right">
                        <Money value={i.unitPrice} />
                      </td>
                      <td className="px-3 py-2.5 text-right text-muted-foreground">{i.discount ? <Money value={-i.discount} /> : "—"}</td>
                      {showCost && (
                        <td className="px-3 py-2.5 text-right text-muted-foreground">
                          <Money value={i.unitCost * i.quantity} />
                        </td>
                      )}
                      <td className="px-6 py-2.5 text-right font-medium">
                        <Money value={i.lineTotal} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>{t("sales.summary")}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-1.5 text-sm">
                {(
                  [
                    [t("pos.subtotal"), s.subtotal],
                    [t("pos.itemDiscounts"), -s.itemDiscount],
                    [t("pos.cartDiscount"), -s.discount],
                    [t("pos.vat", { pct: s.vatPercent }), s.vatAmount],
                  ] as [string, number][]
                )
                  .filter(([, v], idx) => idx === 0 || v !== 0)
                  .map(([k, v]) => (
                    <div key={k} className="flex justify-between">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd>
                        <Money value={v} />
                      </dd>
                    </div>
                  ))}
                <div className="flex justify-between border-t pt-2 text-base font-semibold">
                  <dt>{t("common.total")}</dt>
                  <dd>
                    <Money value={s.total} />
                  </dd>
                </div>
                <div className="flex justify-between pt-1">
                  <dt className="text-muted-foreground">{t("sales.paidWith", { method: t(`payment.${s.paymentMethod}`) })}</dt>
                  <dd>
                    <Money value={s.paidAmount} />
                  </dd>
                </div>
                {s.changeAmount > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t("sales.changeReturned")}</dt>
                    <dd>
                      <Money value={s.changeAmount} />
                    </dd>
                  </div>
                )}
                {s.dueAmount > 0 && (
                  <div className="flex justify-between font-medium text-warning">
                    <dt>{t("common.due")}</dt>
                    <dd>
                      <Money value={s.dueAmount} />
                    </dd>
                  </div>
                )}
                {s.paymentReference && (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t("sales.reference")}</dt>
                    <dd className="font-mono text-xs">{s.paymentReference}</dd>
                  </div>
                )}
                {showCost && (
                  <div className="mt-2 flex justify-between rounded-lg bg-success/10 px-2 py-1.5 text-success">
                    <dt>{t("sales.grossProfit")}</dt>
                    <dd className="font-semibold">
                      <Money value={s.profit} />
                    </dd>
                  </div>
                )}
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>{t("common.customer")}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm">
              {s.customerName ? (
                <>
                  {s.customerId ? (
                    <Link href={`/customers/${s.customerId}`} className="font-medium hover:text-primary">
                      {s.customerName}
                    </Link>
                  ) : (
                    <div className="font-medium">{s.customerName}</div>
                  )}
                  {s.customerPhone && <div className="text-muted-foreground">{s.customerPhone}</div>}
                </>
              ) : (
                <span className="text-muted-foreground">{t("common.walkInCustomer")}</span>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
