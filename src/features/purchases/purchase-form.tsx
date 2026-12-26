"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FormSection, NativeSelect } from "@/components/shared/form";
import { MedicinePicker, type PickedMedicine } from "@/components/shared/medicine-picker";
import { useFormat } from "@/components/layout/app-settings";
import { PAYMENT_METHOD_LABELS } from "@/components/shared/status-badges";
import { cn } from "@/lib/utils";
import { PAYMENT_METHODS, type PaymentMethod, type Supplier } from "@/types/domain";
import { createPurchaseAction, purchaseMedicineInfoAction, type PurchaseMedicineInfo } from "@/features/trade/actions";
import { SupplierDialog } from "@/features/suppliers/supplier-dialog";

interface Line {
  key: number;
  medicine: PickedMedicine | null;
  info: PurchaseMedicineInfo | null;
  batchNumber: string;
  unit: "unit" | "pack";
  quantity: string;
  unitCost: string;
  mfgDate: string;
  expiryDate: string;
}

let nextKey = 1;
const emptyLine = (): Line => ({ key: nextKey++, medicine: null, info: null, batchNumber: "", unit: "unit", quantity: "", unitCost: "", mfgDate: "", expiryDate: "" });
const paisa = (v: string) => Math.round((Number(v) || 0) * 100);

export function PurchaseForm({ suppliers, today, canAddSupplier }: { suppliers: Supplier[]; today: string; canAddSupplier: boolean }) {
  const router = useRouter();
  const { money } = useFormat();
  const [supplierId, setSupplierId] = useState("");
  const [lines, setLines] = useState<Line[]>([emptyLine()]);
  const [discount, setDiscount] = useState("");
  const [paid, setPaid] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const update = (key: number, patch: Partial<Line>) => setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const pickMedicine = async (key: number, m: PickedMedicine) => {
    update(key, { medicine: m, info: null });
    try {
      const info = await purchaseMedicineInfoAction(m.id);
      if (info) update(key, { info, unit: info.packUnit && info.packSize > 1 ? "pack" : "unit", unitCost: ((info.packUnit && info.packSize > 1 ? info.purchasePrice * info.packSize : info.purchasePrice) / 100).toFixed(2) });
    } catch {
      toast.error("Could not load medicine details.");
    }
  };

  const lineTotal = (l: Line) => (Number(l.quantity) || 0) * paisa(l.unitCost);
  const subtotal = lines.reduce((s, l) => s + lineTotal(l), 0);
  const total = Math.max(subtotal - paisa(discount), 0);
  const paidPaisa = paisa(paid);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const fd = new FormData(e.target as HTMLFormElement);
    const filled = lines.filter((l) => l.medicine);
    if (!filled.length) {
      toast.error("Add at least one medicine.");
      return;
    }
    startTransition(async () => {
      try {
        const res = await createPurchaseAction({
          supplierId,
          supplierInvoice: fd.get("supplierInvoice"),
          purchaseDate: fd.get("purchaseDate"),
          notes: fd.get("notes"),
          discount,
          paidAmount: paid,
          paymentMethod: method,
          lines: filled.map((l) => ({
            medicineId: l.medicine!.id,
            batchNumber: l.batchNumber,
            unit: l.unit,
            quantity: l.quantity,
            unitCost: l.unitCost,
            mfgDate: l.mfgDate,
            expiryDate: l.expiryDate,
          })),
        });
        if (res.ok) {
          toast.success(res.message);
          router.push(`/purchases/${res.data?.id}`);
        } else {
          setErrors(res.fieldErrors ?? {});
          toast.error(res.message);
        }
      } catch (err) {
        console.error(err);
        toast.error("Could not save the purchase. Nothing was changed.");
      }
    });
  };

  const err = (k: string) => errors[k];

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <FormSection title="Supplier & invoice">
        <div className="grid gap-4 md:grid-cols-4">
          <Field label="Supplier" htmlFor="supplierId" required error={err("supplierId")} className="md:col-span-2">
            <div className="flex gap-2">
              <NativeSelect id="supplierId" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} aria-invalid={!!err("supplierId")}>
                <option value="">Select supplier…</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.companyName ? `${s.companyName} — ${s.name}` : s.name}
                  </option>
                ))}
              </NativeSelect>
              {canAddSupplier && (
                <SupplierDialog
                  onSaved={(id) => {
                    setSupplierId(id);
                    router.refresh();
                  }}
                  trigger={
                    <Button type="button" variant="outline" size="icon" aria-label="Add supplier">
                      <Plus />
                    </Button>
                  }
                />
              )}
            </div>
          </Field>
          <Field label="Supplier invoice no." htmlFor="supplierInvoice" error={err("supplierInvoice")}>
            <Input id="supplierInvoice" name="supplierInvoice" placeholder="e.g. SI-10422" />
          </Field>
          <Field label="Purchase date" htmlFor="purchaseDate" required error={err("purchaseDate")}>
            <Input id="purchaseDate" name="purchaseDate" type="date" defaultValue={today} max={today} />
          </Field>
        </div>
      </FormSection>

      <FormSection title="Items" description="Each line becomes (or tops up) a batch with its own expiry and cost. Quantities can be entered per pack or per unit.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1080px] text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="pb-2 font-medium">Medicine</th>
                <th className="px-2 pb-2 font-medium">Batch no.</th>
                <th className="px-2 pb-2 font-medium">Unit</th>
                <th className="px-2 pb-2 font-medium">Qty</th>
                <th className="px-2 pb-2 font-medium">Cost / unit</th>
                <th className="px-2 pb-2 font-medium">Mfg date</th>
                <th className="px-2 pb-2 font-medium">Expiry date</th>
                <th className="px-2 pb-2 text-right font-medium">Line total</th>
                <th />
              </tr>
            </thead>
            <tbody className="align-top">
              {lines.map((l, i) => {
                const e = (f: string) => err(`lines.${lines.filter((x) => x.medicine).indexOf(l)}.${f}`);
                const hasPack = !!l.info?.packUnit && (l.info?.packSize ?? 1) > 1;
                return (
                  <tr key={l.key}>
                    <td className="w-64 py-1.5 pr-2">
                      <MedicinePicker value={l.medicine} onChange={(m) => pickMedicine(l.key, m)} />
                      {l.info && hasPack && <div className="mt-1 text-[11px] text-muted-foreground">1 {l.info.packUnit} = {l.info.packSize} {l.info.unitType}</div>}
                    </td>
                    <td className="px-2 py-1.5">
                      <Input value={l.batchNumber} onChange={(ev) => update(l.key, { batchNumber: ev.target.value })} className={cn("h-9 w-32", e("batchNumber") && "border-destructive")} placeholder="Batch" />
                    </td>
                    <td className="px-2 py-1.5">
                      <NativeSelect
                        value={l.unit}
                        disabled={!hasPack}
                        onChange={(ev) => {
                          const unit = ev.target.value as "unit" | "pack";
                          const factor = l.info?.packSize ?? 1;
                          const cost = Number(l.unitCost) || 0;
                          update(l.key, { unit, unitCost: cost ? (unit === "pack" ? cost * factor : cost / factor).toFixed(2) : l.unitCost });
                        }}
                        className="w-24"
                      >
                        <option value="unit">{l.info?.unitType ?? "unit"}</option>
                        {hasPack && <option value="pack">{l.info?.packUnit}</option>}
                      </NativeSelect>
                    </td>
                    <td className="px-2 py-1.5">
                      <Input type="number" min={1} step={1} value={l.quantity} onChange={(ev) => update(l.key, { quantity: ev.target.value })} className={cn("h-9 w-20", e("quantity") && "border-destructive")} />
                    </td>
                    <td className="px-2 py-1.5">
                      <Input type="number" min={0} step="0.01" value={l.unitCost} onChange={(ev) => update(l.key, { unitCost: ev.target.value })} className={cn("h-9 w-24", e("unitCost") && "border-destructive")} />
                    </td>
                    <td className="px-2 py-1.5">
                      <Input type="date" value={l.mfgDate} max={today} onChange={(ev) => update(l.key, { mfgDate: ev.target.value })} className="h-9 w-36" />
                    </td>
                    <td className="px-2 py-1.5">
                      <Input type="date" value={l.expiryDate} min={today} onChange={(ev) => update(l.key, { expiryDate: ev.target.value })} className={cn("h-9 w-36", e("expiryDate") && "border-destructive")} />
                    </td>
                    <td className="num px-2 py-1.5 pt-3.5 text-right font-medium">{money(lineTotal(l))}</td>
                    <td className="py-1.5 pl-1">
                      <Button type="button" variant="ghost" size="icon-sm" onClick={() => setLines((prev) => (prev.length > 1 ? prev.filter((x) => x.key !== l.key) : [emptyLine()]))} aria-label={`Remove line ${i + 1}`}>
                        <Trash2 />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setLines((prev) => [...prev, emptyLine()])}>
          <Plus /> Add line
        </Button>
      </FormSection>

      <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
        <FormSection title="Notes">
          <Textarea name="notes" rows={4} placeholder="Delivery notes, credit terms…" />
        </FormSection>
        <FormSection title="Payment">
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="num">{money(subtotal)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Discount</dt>
              <dd>
                <Input type="number" min={0} step="0.01" value={discount} onChange={(e) => setDiscount(e.target.value)} className={cn("num h-8 w-32 text-right", err("discount") && "border-destructive")} placeholder="0.00" />
              </dd>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd className="num">{money(total)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 pt-2">
              <dt className="text-muted-foreground">Paid now</dt>
              <dd className="flex gap-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => setPaid((total / 100).toFixed(2))}>
                  Full
                </Button>
                <Input type="number" min={0} step="0.01" value={paid} onChange={(e) => setPaid(e.target.value)} className={cn("num h-8 w-32 text-right", err("paidAmount") && "border-destructive")} placeholder="0.00" />
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-muted-foreground">Method</dt>
              <dd>
                <NativeSelect value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className="h-8 w-40">
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </NativeSelect>
              </dd>
            </div>
            <div className="flex justify-between pt-1">
              <dt className="text-muted-foreground">Outstanding to supplier</dt>
              <dd className={cn("num font-medium", total - paidPaisa > 0 ? "text-warning" : "text-success")}>{money(Math.max(total - paidPaisa, 0))}</dd>
            </div>
          </dl>
          <div className="mt-5 flex gap-2">
            <Button type="button" variant="outline" className="flex-1" asChild>
              <Link href="/purchases">Cancel</Link>
            </Button>
            <Button type="submit" className="flex-1" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Save />}
              Save purchase
            </Button>
          </div>
        </FormSection>
      </div>
    </form>
  );
}
