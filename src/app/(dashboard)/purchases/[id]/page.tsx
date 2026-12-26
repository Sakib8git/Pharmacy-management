import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PaymentStatusBadge } from "@/components/shared/status-badges";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { EmptyState } from "@/components/shared/empty-state";
import { DateText, Money } from "@/components/layout/app-settings";
import { PurchasePaymentDialog } from "@/features/purchases/payment-dialog";
import { requirePage } from "@/server/auth/current-user";
import { getPurchaseDetail } from "@/server/services/purchase.service";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Purchase details" };

export default async function PurchaseDetailPage({ params }: PageProps<"/purchases/[id]">) {
  const ctx = await requirePage("purchases:view");
  const { id } = await params;
  const detail = await getPurchaseDetail(ctx, id);
  if (!detail) notFound();
  const { purchase: p, items, payments } = detail;
  const outstanding = p.total - p.paidAmount;

  return (
    <>
      <div className="mb-4">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/purchases">
            <ArrowLeft /> Purchases
          </Link>
        </Button>
      </div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{p.purchaseNumber}</h1>
            <PaymentStatusBadge status={p.paymentStatus} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            <DateText value={p.purchaseDate} /> ·{" "}
            <Link href={`/suppliers/${p.supplierId}`} className="hover:text-primary">
              {p.supplierName}
            </Link>
            {p.supplierInvoice && ` · Supplier invoice ${p.supplierInvoice}`}
          </p>
        </div>
        {outstanding > 0 && can(ctx.user.role, "purchases:manage") && <PurchasePaymentDialog purchaseId={p.id} outstanding={outstanding} />}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Items received</CardTitle>
            <CardDescription>Quantities are in base units; cost is per base unit.</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-6 pb-2 font-medium">Medicine</th>
                    <th className="px-3 pb-2 font-medium">Batch</th>
                    <th className="px-3 pb-2 font-medium">Mfg · Expiry</th>
                    <th className="px-3 pb-2 text-right font-medium">Qty</th>
                    <th className="px-3 pb-2 text-right font-medium">Unit cost</th>
                    <th className="px-6 pb-2 text-right font-medium">Line total</th>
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
                      <td className="px-3 py-2.5 font-mono text-xs">{i.batchNumber}</td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground">
                        <DateText value={i.mfgDate} /> · <DateText value={i.expiryDate} />
                      </td>
                      <td className="num px-3 py-2.5 text-right">{i.quantity.toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-right">
                        <Money value={i.unitCost} />
                      </td>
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
              <CardTitle>Summary</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd><Money value={p.subtotal} /></dd>
                </div>
                {p.discount > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">Discount</dt>
                    <dd><Money value={-p.discount} /></dd>
                  </div>
                )}
                <div className="flex justify-between border-t pt-2 text-base font-semibold">
                  <dt>Total</dt>
                  <dd><Money value={p.total} /></dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Paid</dt>
                  <dd><Money value={p.paidAmount} /></dd>
                </div>
                <div className={`flex justify-between font-medium ${outstanding > 0 ? "text-warning" : "text-success"}`}>
                  <dt>Outstanding</dt>
                  <dd><Money value={outstanding} /></dd>
                </div>
              </dl>
              {p.notes && <p className="mt-4 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">{p.notes}</p>}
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
                  {payments.map((pay) => (
                    <li key={pay.id} className="flex justify-between gap-3 py-2 first:pt-0">
                      <div>
                        <div className="font-medium"><Money value={pay.amount} /></div>
                        <div className="text-xs text-muted-foreground">
                          {PAYMENT_METHOD_LABELS[pay.method]}
                          {pay.note ? ` · ${pay.note}` : ""}
                        </div>
                      </div>
                      <span className="text-xs text-muted-foreground"><DateText value={pay.createdAt} withTime /></span>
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
