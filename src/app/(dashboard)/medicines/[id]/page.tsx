import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Boxes, MinusCircle, PackagePlus, Pencil, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/shared/empty-state";
import { ExpiryBadge, StockBadge } from "@/components/shared/status-badges";
import { MedicineThumb } from "@/components/shared/medicine-thumb";
import { DateText, Money } from "@/components/layout/app-settings";
import { MovementTypeBadge } from "@/features/inventory/movement-type";
import { AdjustStockDialog, StockInDialog, StockOutDialog, WriteOffButton } from "@/features/inventory/stock-dialogs";
import { requirePage } from "@/server/auth/current-user";
import { getMedicineDetail } from "@/server/services/medicine.service";
import { can } from "@/lib/permissions";
import { FEATURES } from "@/lib/features";
import { isExpired } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Medicine details" };


export default async function MedicineDetailPage({ params }: PageProps<"/medicines/[id]">) {
  const ctx = await requirePage("medicines:view");
  const { id } = await params;
  const detail = await getMedicineDetail(ctx, id);
  if (!detail) notFound();
  const { medicine: m, batches, movements } = detail;
  const canManage = can(ctx.user.role, "medicines:manage");
  const canStock = can(ctx.user.role, "inventory:manage");

  const facts: [string, React.ReactNode][] = [
    ["Generic name", m.genericName ?? "—"],
    ["Brand", m.brandName ?? "—"],
    ["Manufacturer", m.manufacturer ?? "—"],
    ["Category", m.categoryName ?? "Uncategorised"],
    ["Dosage form", m.dosageForm ?? "—"],
    ["Strength", m.strength ?? "—"],
    ["Base unit", m.unitType],
    ["Pack", m.packUnit ? `1 ${m.packUnit} = ${m.packSize} ${m.unitType}` : "Sold by unit only"],
    ...(FEATURES.barcode ? ([["Barcode", m.barcode ?? "—"]] as [string, React.ReactNode][]) : []),
    ["Low-stock alert", `${m.minStock} ${m.unitType}`],
  ];

  return (
    <>
      <div className="mb-4">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/medicines">
            <ArrowLeft /> Medicines
          </Link>
        </Button>
      </div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <MedicineThumb imageKey={m.imageKey} dosageForm={m.dosageForm} name={m.name} size="lg" className="size-20 sm:size-24" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {m.name} {m.strength && <span className="font-normal text-muted-foreground">{m.strength}</span>}
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">{[m.genericName, m.dosageForm, m.manufacturer].filter(Boolean).join(" · ")}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <StockBadge stock={m.stock} minStock={m.minStock} />
              {!m.isActive && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">Archived</span>}
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          {canStock && m.isActive && <StockInDialog medicine={{ id: m.id, name: [m.name, m.strength].filter(Boolean).join(" ") }} trigger={<Button variant="outline"><PackagePlus /> Stock in</Button>} />}
          {canManage && m.isActive && (
            <Button asChild>
              <Link href={`/medicines/${m.id}/edit`}>
                <Pencil /> Edit
              </Link>
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          ["Sellable stock", `${m.stock.toLocaleString()} ${m.unitType}`, m.packUnit && m.packSize > 1 ? `≈ ${Math.floor(m.stock / m.packSize)} ${m.packUnit}` : null],
          ["Expired on shelf", `${m.expiredStock.toLocaleString()} ${m.unitType}`, m.expiredStock > 0 ? "Remove from shelf" : "None"],
          ["Selling price", <Money key="s" value={m.sellingPrice} />, `per ${m.unitType}${m.discountPercent ? ` · ${m.discountPercent}% off` : ""}`],
          ["Default cost", <Money key="c" value={m.purchasePrice} />, m.sellingPrice ? `${(((m.sellingPrice - m.purchasePrice) / m.sellingPrice) * 100).toFixed(1)}% margin` : null],
        ].map(([label, value, hint]) => (
          <div key={String(label)} className="rounded-xl border bg-card p-4">
            <div className="text-[13px] text-muted-foreground">{label}</div>
            <div className="num mt-1 text-xl font-semibold">{value}</div>
            {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y text-sm">
              {facts.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2 first:pt-0">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {m.description && <p className="mt-4 rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">{m.description}</p>}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Batches</CardTitle>
            <CardDescription>Each batch keeps its own quantity, cost and expiry. Sales take the earliest expiry first.</CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {batches.length === 0 ? (
              <EmptyState compact icon={Boxes} title="No batches yet" description="Stock arrives through purchases or opening stock." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="px-6 pb-2 font-medium">Batch</th>
                      <th className="px-3 pb-2 text-right font-medium">Quantity</th>
                      <th className="px-3 pb-2 text-right font-medium">Cost</th>
                      <th className="px-3 pb-2 font-medium">Mfg</th>
                      <th className="px-3 pb-2 font-medium">Expiry</th>
                      {canStock && <th className="px-6 pb-2" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {batches.map((b) => (
                      <tr key={b.id} className={cn(isExpired(b.expiryDate) && b.quantity > 0 && "bg-destructive/5", b.quantity === 0 && "text-muted-foreground")}>
                        <td className="px-6 py-2.5 font-medium">{b.batchNumber}</td>
                        <td className="num px-3 py-2.5 text-right">
                          {b.quantity.toLocaleString()} <span className="text-xs text-muted-foreground">/ {b.initialQuantity.toLocaleString()}</span>
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Money value={b.purchasePrice} />
                        </td>
                        <td className="px-3 py-2.5">
                          <DateText value={b.mfgDate} />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <DateText value={b.expiryDate} />
                            {b.quantity > 0 && <ExpiryBadge expiryDate={b.expiryDate} />}
                          </div>
                        </td>
                        {canStock && (
                          <td className="px-6 py-2.5">
                            <div className="flex justify-end gap-1">
                              {isExpired(b.expiryDate) && b.quantity > 0 ? (
                                <WriteOffButton batch={{ id: b.id, batchNumber: b.batchNumber, quantity: b.quantity, medicineName: m.name, unitType: m.unitType, valueAtCost: b.quantity * b.purchasePrice }} />
                              ) : (
                                <StockOutDialog
                                  batch={{ id: b.id, batchNumber: b.batchNumber, quantity: b.quantity, medicineName: m.name, unitType: m.unitType }}
                                  trigger={<Button variant="ghost" size="icon-sm" aria-label={`Stock out batch ${b.batchNumber}`} disabled={b.quantity === 0}><MinusCircle /></Button>}
                                />
                              )}
                              <AdjustStockDialog
                                batch={{ id: b.id, batchNumber: b.batchNumber, quantity: b.quantity, medicineName: m.name, unitType: m.unitType }}
                                trigger={<Button variant="ghost" size="icon-sm" aria-label={`Adjust batch ${b.batchNumber}`}><SlidersHorizontal /></Button>}
                              />
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader>
          <CardTitle>Recent stock history</CardTitle>
          <CardDescription>
            Latest {movements.length} of {detail.movementTotal} movements
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          {movements.length === 0 ? (
            <EmptyState compact title="No stock movements yet" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="text-left text-xs text-muted-foreground">
                  <tr className="border-b">
                    <th className="px-6 pb-2 font-medium">Date</th>
                    <th className="px-3 pb-2 font-medium">Type</th>
                    <th className="px-3 pb-2 font-medium">Batch</th>
                    <th className="px-3 pb-2 text-right font-medium">Change</th>
                    <th className="px-3 pb-2 text-right font-medium">Balance</th>
                    <th className="px-6 pb-2 font-medium">Reason · By</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {movements.map((mv) => (
                    <tr key={mv.id}>
                      <td className="px-6 py-2.5 whitespace-nowrap text-muted-foreground">
                        <DateText value={mv.createdAt} withTime />
                      </td>
                      <td className="px-3 py-2.5">
                        <MovementTypeBadge type={mv.type} />
                      </td>
                      <td className="px-3 py-2.5">{mv.batchNumber}</td>
                      <td className={cn("num px-3 py-2.5 text-right font-medium", mv.quantity > 0 ? "text-success" : "text-destructive")}>
                        {mv.quantity > 0 ? "+" : ""}
                        {mv.quantity.toLocaleString()}
                      </td>
                      <td className="num px-3 py-2.5 text-right">{mv.balanceAfter.toLocaleString()}</td>
                      <td className="px-6 py-2.5 text-muted-foreground">
                        {mv.reason ?? "—"} · {mv.userName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
