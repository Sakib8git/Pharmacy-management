"use client";

import { useEffect, useState, useTransition } from "react";
import { CalendarX2, Loader2, MinusCircle, PackagePlus, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/shared/form";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { MedicinePicker, type PickedMedicine } from "@/components/shared/medicine-picker";
import { useFormat } from "@/components/layout/app-settings";
import { ADJUST_REASONS, STOCK_OUT_REASONS } from "@/server/services/inventory-constants";
import type { ActionResult } from "@/lib/errors";
import { adjustStockAction, medicineBatchesAction, stockInAction, stockOutAction, writeOffExpiredAction, type BatchOption } from "./actions";

/** Shared submit handling: toast, field errors, close on success. */
function useSubmit(onDone: () => void) {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = (fn: () => Promise<ActionResult>) =>
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          toast.success(res.message);
          setErrors({});
          onDone();
        } else {
          setErrors(res.fieldErrors ?? {});
          toast.error(res.message);
        }
      } catch (err) {
        console.error(err);
        toast.error("The request failed. Please try again.");
      }
    });
  return { pending, errors, submit, setErrors };
}

/* -------------------------------- Stock in -------------------------------- */
export function StockInDialog({ medicine, trigger }: { medicine?: PickedMedicine; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<PickedMedicine | null>(medicine ?? null);
  const [info, setInfo] = useState<{ unitType: string; purchasePrice: number; batches: BatchOption[] } | null>(null);
  const [batchNumber, setBatchNumber] = useState("");
  const { pending, errors, submit, setErrors } = useSubmit(() => setOpen(false));
  const { date } = useFormat();

  useEffect(() => {
    if (!open || !picked) return;
    let cancelled = false;
    medicineBatchesAction(picked.id)
      .then((res) => !cancelled && setInfo(res))
      .catch(() => !cancelled && setInfo(null));
    return () => {
      cancelled = true;
    };
  }, [open, picked]);

  const existing = info?.batches.find((b) => b.batchNumber.toLowerCase() === batchNumber.trim().toLowerCase()) ?? null;

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!picked) {
      setErrors({ medicineId: "Choose a medicine." });
      return;
    }
    const fd = Object.fromEntries(new FormData(e.currentTarget));
    submit(() => stockInAction({ ...fd, medicineId: picked.id, batchNumber: existing ? existing.batchNumber : fd.batchNumber, expiryDate: existing ? "" : fd.expiryDate }));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (o) {
          setPicked(medicine ?? null);
          setBatchNumber("");
          setErrors({});
          setInfo(null);
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <PackagePlus /> Stock in
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Stock in</DialogTitle>
          <DialogDescription>Receive stock outside a purchase (opening stock, transfer, donation). Supplier deliveries should be recorded as Purchases.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label="Medicine" required error={errors.medicineId}>
            {medicine ? (
              <div className="flex h-9 items-center rounded-lg border bg-muted/40 px-3 text-sm font-medium">{medicine.name}</div>
            ) : (
              <MedicinePicker
                value={picked}
                onChange={(m) => {
                  setPicked(m);
                  setInfo(null);
                  setBatchNumber("");
                }}
                invalid={!!errors.medicineId}
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Batch number"
              htmlFor="si-batch"
              required
              error={errors.batchNumber}
              hint={existing ? `Adds to existing batch · ${existing.quantity} on hand · expires ${date(existing.expiryDate)}` : info?.batches.length ? "Type a new number or pick an existing batch" : undefined}
            >
              <Input id="si-batch" name="batchNumber" list="si-batches" value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} autoComplete="off" />
              <datalist id="si-batches">
                {info?.batches.filter((b) => !b.expired).map((b) => (
                  <option key={b.id} value={b.batchNumber}>{`${b.quantity} on hand · exp ${b.expiryDate}`}</option>
                ))}
              </datalist>
            </Field>
            <Field label={`Quantity${info ? ` (${info.unitType})` : ""}`} htmlFor="si-qty" required error={errors.quantity}>
              <Input id="si-qty" name="quantity" type="number" min={1} step={1} />
            </Field>
            {!existing && (
              <>
                <Field label="Expiry date" htmlFor="si-exp" required error={errors.expiryDate}>
                  <Input id="si-exp" name="expiryDate" type="date" />
                </Field>
                <Field label="Manufacturing date" htmlFor="si-mfg" error={errors.mfgDate}>
                  <Input id="si-mfg" name="mfgDate" type="date" />
                </Field>
                <Field label="Cost per unit" htmlFor="si-cost" error={errors.unitCost} hint="Leave empty to use the default purchase price">
                  <Input id="si-cost" name="unitCost" type="number" min={0} step="0.01" placeholder={info ? (info.purchasePrice / 100).toFixed(2) : "0.00"} />
                </Field>
              </>
            )}
            <Field label="Note" htmlFor="si-reason" error={errors.reason} className={existing ? "sm:col-span-2" : ""}>
              <Input id="si-reason" name="reason" placeholder="e.g. Opening stock" />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <PackagePlus />}
              Add stock
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface BatchRef {
  id: string;
  batchNumber: string;
  quantity: number;
  medicineName: string;
  unitType: string;
}

/* -------------------------------- Stock out ------------------------------- */
export function StockOutDialog({ batch, trigger }: { batch: BatchRef; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(STOCK_OUT_REASONS[0]);
  const { pending, errors, submit, setErrors } = useSubmit(() => setOpen(false));

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const note = String(fd.get("note") ?? "").trim();
    submit(() => stockOutAction({ batchId: batch.id, quantity: fd.get("quantity"), reason: note ? `${reason}: ${note}` : reason }));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (o) setErrors({});
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm">
            <MinusCircle /> Stock out
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Stock out</DialogTitle>
          <DialogDescription>
            {batch.medicineName} · batch {batch.batchNumber} · {batch.quantity} {batch.unitType} on hand
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <Field label={`Quantity to remove (${batch.unitType})`} htmlFor="so-qty" required error={errors.quantity}>
            <Input id="so-qty" name="quantity" type="number" min={1} max={batch.quantity} step={1} autoFocus />
          </Field>
          <Field label="Reason" htmlFor="so-reason" required error={errors.reason}>
            <NativeSelect id="so-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
              {STOCK_OUT_REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Details" htmlFor="so-note" hint={reason === "Other" ? "Required for 'Other'" : "Optional"}>
            <Input id="so-note" name="note" required={reason === "Other"} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={pending || batch.quantity === 0}>
              {pending ? <Loader2 className="animate-spin" /> : <MinusCircle />}
              Remove stock
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------- Adjustment ------------------------------- */
export function AdjustStockDialog({ batch, trigger }: { batch: BatchRef; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [counted, setCounted] = useState(String(batch.quantity));
  const [reason, setReason] = useState<string>(ADJUST_REASONS[0]);
  const { pending, errors, submit, setErrors } = useSubmit(() => setOpen(false));
  const diff = Number(counted) - batch.quantity;

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const note = String(new FormData(e.currentTarget).get("note") ?? "").trim();
    submit(() => adjustStockAction({ batchId: batch.id, countedQuantity: counted, reason: note ? `${reason}: ${note}` : reason }));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (o) {
          setCounted(String(batch.quantity));
          setErrors({});
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm">
            <SlidersHorizontal /> Adjust
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>
            Enter the physically counted quantity for {batch.medicineName} batch {batch.batchNumber}. The difference is recorded in stock history.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-xs text-muted-foreground">System quantity</div>
              <div className="num text-lg font-semibold">{batch.quantity}</div>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-xs text-muted-foreground">Difference</div>
              <div className={`num text-lg font-semibold ${diff > 0 ? "text-success" : diff < 0 ? "text-destructive" : ""}`}>
                {Number.isFinite(diff) ? `${diff > 0 ? "+" : ""}${diff}` : "—"}
              </div>
            </div>
          </div>
          <Field label={`Counted quantity (${batch.unitType})`} htmlFor="adj-qty" required error={errors.countedQuantity}>
            <Input id="adj-qty" type="number" min={0} step={1} value={counted} onChange={(e) => setCounted(e.target.value)} autoFocus />
          </Field>
          <Field label="Reason" htmlFor="adj-reason" required error={errors.reason}>
            <NativeSelect id="adj-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
              {ADJUST_REASONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Details" htmlFor="adj-note" hint="Optional">
            <Input id="adj-note" name="note" required={reason === "Other"} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || diff === 0 || !Number.isFinite(diff)}>
              {pending ? <Loader2 className="animate-spin" /> : <SlidersHorizontal />}
              Save adjustment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ Write off -------------------------------- */
export function WriteOffButton({ batch }: { batch: BatchRef & { valueAtCost: number } }) {
  const { money } = useFormat();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="destructive" size="sm">
          <CalendarX2 /> Write off
        </Button>
      }
      title={`Write off batch ${batch.batchNumber}?`}
      description={
        <>
          Removes all <strong>{batch.quantity} {batch.unitType}</strong> of {batch.medicineName} from stock as expired ({money(batch.valueAtCost)} at cost). This is
          recorded in stock history and the activity log.
        </>
      }
      confirmLabel="Write off"
      onConfirm={() => writeOffExpiredAction(batch.id)}
    />
  );
}
