import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, MapPin, Pencil, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { PaymentStatusBadge } from "@/components/shared/status-badges";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { DateText, Money } from "@/components/layout/app-settings";
import { DeleteSupplierButton, SupplierDialog } from "@/features/suppliers/supplier-dialog";
import { requirePage } from "@/server/auth/current-user";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Supplier" };

export default async function SupplierDetailPage({ params }: PageProps<"/suppliers/[id]">) {
  const ctx = await requirePage("suppliers:view");
  const { id } = await params;
  const supplier = await ctx.repos.suppliers.findWithTotals(id);
  if (!supplier) notFound();
  const [purchases, payments] = await Promise.all([ctx.repos.purchases.list({ supplierId: id, page: 1, pageSize: 50 }), ctx.repos.supplierPayments.listBySupplier(id)]);
  const canManage = can(ctx.user.role, "suppliers:manage");

  return (
    <>
      <div className="mb-4">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/suppliers">
            <ArrowLeft /> Suppliers
          </Link>
        </Button>
      </div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{supplier.companyName ?? supplier.name}</h1>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            {supplier.companyName && <span>{supplier.name}</span>}
            {supplier.phone && (
              <span className="flex items-center gap-1.5">
                <Phone className="size-3.5" /> {supplier.phone}
              </span>
            )}
            {supplier.email && (
              <span className="flex items-center gap-1.5">
                <Mail className="size-3.5" /> {supplier.email}
              </span>
            )}
            {supplier.address && (
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5" /> {supplier.address}
              </span>
            )}
          </div>
        </div>
        {canManage && (
          <div className="flex gap-2">
            <DeleteSupplierButton supplier={supplier} purchaseCount={supplier.purchaseCount} />
            <SupplierDialog
              supplier={supplier}
              trigger={
                <Button variant="outline">
                  <Pencil /> Edit
                </Button>
              }
            />
          </div>
        )}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Purchases", supplier.purchaseCount.toLocaleString(), ""],
          ["Total purchased", <Money key="t" value={supplier.totalPurchase} />, ""],
          ["Paid", <Money key="p" value={supplier.paidAmount} />, ""],
          ["Outstanding", <Money key="o" value={supplier.outstanding} />, supplier.outstanding > 0 ? "text-warning" : "text-success"],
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
          </CardHeader>
          <CardContent className="px-0">
            {purchases.items.length === 0 ? (
              <EmptyState compact title="No purchases yet" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-6 pb-2 font-medium">Purchase</th>
                      <th className="px-3 pb-2 font-medium">Date</th>
                      <th className="px-3 pb-2 text-right font-medium">Total</th>
                      <th className="px-3 pb-2 text-right font-medium">Paid</th>
                      <th className="px-6 pb-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {purchases.items.map((p) => (
                      <tr key={p.id}>
                        <td className="px-6 py-2.5">
                          <Link href={`/purchases/${p.id}`} className="font-medium text-primary hover:underline">
                            {p.purchaseNumber}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground"><DateText value={p.purchaseDate} /></td>
                        <td className="px-3 py-2.5 text-right"><Money value={p.total} /></td>
                        <td className="px-3 py-2.5 text-right text-muted-foreground"><Money value={p.paidAmount} /></td>
                        <td className="px-6 py-2.5"><PaymentStatusBadge status={p.paymentStatus} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
                {payments.slice(0, 20).map((pay) => (
                  <li key={pay.id} className="flex justify-between gap-3 py-2 first:pt-0">
                    <div>
                      <div className="font-medium"><Money value={pay.amount} /></div>
                      <div className="text-xs text-muted-foreground">{PAYMENT_METHOD_LABELS[pay.method]}{pay.note ? ` · ${pay.note}` : ""}</div>
                    </div>
                    <span className="text-xs text-muted-foreground"><DateText value={pay.createdAt} /></span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
