"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Clock, HeartPlus, Loader2, Pencil, Plus, RefreshCw, Trash2, UserMinus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Field } from "@/components/shared/form";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { MedicinePicker, type PickedMedicine } from "@/components/shared/medicine-picker";
import { customerSearchAction } from "@/features/trade/actions";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";
import type { ActionResult } from "@/lib/errors";
import type { RefillStatus } from "@/server/services/loyal.service";
import { deleteRegularMedicineAction, makeLoyalAction, recordRefillAction, removeLoyalAction, saveRegularMedicineAction } from "./actions";

/* ------------------------------ Countdown UI ------------------------------ */
export function RefillBadge({ daysLeft, status, className }: { daysLeft: number; status: RefillStatus; className?: string }) {
  const t = useT();
  const tone =
    status === "overdue" || status === "today" ? "bg-destructive/10 text-destructive" : status === "soon" ? "bg-warning/15 text-warning" : "bg-success/12 text-success";
  const label =
    status === "overdue" ? t("loyal.finishedAgo", { n: Math.abs(daysLeft) }) : status === "today" ? t("loyal.runsOutToday") : daysLeft === 1 ? t("loyal.dayLeft") : t("loyal.daysLeft", { n: daysLeft });
  const Icon = status === "ok" ? CheckCircle2 : Clock;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", tone, className)}>
      <Icon className="size-3" /> {label}
    </span>
  );
}

export function SupplyBar({ remaining, status }: { remaining: number; status: RefillStatus }) {
  const color = status === "overdue" || status === "today" ? "bg-destructive" : status === "soon" ? "bg-warning" : "bg-success";
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={Math.round(remaining * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all", color)} style={{ width: `${Math.max(remaining * 100, status === "ok" ? 4 : 2)}%` }} />
    </div>
  );
}

function useSubmit(onOk: () => void) {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const run = (fn: () => Promise<ActionResult<unknown>>) =>
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          toast.success(res.message);
          setErrors({});
          onOk();
        } else {
          setErrors(res.fieldErrors ?? {});
          toast.error(res.message);
        }
      } catch (err) {
        console.error(err);
        toast.error("The request failed. Please try again.");
      }
    });
  return { pending, errors, run, setErrors };
}

/* ---------------------------- Add loyal customer --------------------------- */
export function AddLoyalCustomerDialog() {
  const router = useRouter();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; phone: string | null }[]>([]);
  const [picked, setPicked] = useState<{ id: string; name: string; phone: string | null } | null>(null);
  const { pending, errors, run, setErrors } = useSubmit(() => setOpen(false));

  useEffect(() => {
    if (term.trim().length < 2) return;
    const t = setTimeout(() => customerSearchAction(term).then(setResults).catch(() => setResults([])), 200);
    return () => clearTimeout(t);
  }, [term]);

  const submitNew = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    run(async () => {
      const res = await makeLoyalAction(fd);
      if (res.ok && res.data) router.push(`/loyal/${res.data.id}`);
      return res;
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (o) {
          setPicked(null);
          setTerm("");
          setErrors({});
        }
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <HeartPlus /> {t("loyal.add")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add loyal customer</DialogTitle>
          <DialogDescription>Loyal customers get regular-medicine tracking and refill reminders.</DialogDescription>
        </DialogHeader>
        <div className="flex rounded-lg border p-0.5 text-sm">
          {(["existing", "new"] as const).map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={cn("flex-1 rounded-md py-1.5", mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>
              {m === "existing" ? "Existing customer" : "New customer"}
            </button>
          ))}
        </div>
        {mode === "existing" ? (
          <div className="space-y-3">
            <Command shouldFilter={false} className="rounded-lg border">
              <CommandInput placeholder="Search name or phone…" value={term} onValueChange={setTerm} />
              <CommandList className="max-h-56">
                <CommandEmpty>{term.trim().length < 2 ? "Type at least 2 characters." : "No customer found — use 'New customer'."}</CommandEmpty>
                {term.trim().length >= 2 && results.length > 0 && (
                  <CommandGroup>
                    {results.map((c) => (
                      <CommandItem key={c.id} value={c.id} onSelect={() => setPicked(c)}>
                        <UserRound />
                        <span className="flex-1">{c.name}</span>
                        <span className="text-xs text-muted-foreground">{c.phone}</span>
                        {picked?.id === c.id && <Check className="text-primary" />}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
              </CommandList>
            </Command>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={!picked || pending}
                onClick={() =>
                  picked &&
                  run(async () => {
                    const res = await makeLoyalAction({ customerId: picked.id });
                    if (res.ok && res.data) router.push(`/loyal/${res.data.id}`);
                    return res;
                  })
                }
              >
                {pending && <Loader2 className="animate-spin" />}
                Add {picked ? picked.name : ""}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={submitNew} className="space-y-4">
            <Field label="Name" htmlFor="lc-name" required error={errors.name}>
              <Input id="lc-name" name="name" autoFocus />
            </Field>
            <Field label="Phone" htmlFor="lc-phone" error={errors.phone} hint="Recommended — used for refill calls">
              <Input id="lc-phone" name="phone" placeholder="01XXXXXXXXX" />
            </Field>
            <Field label="Address" htmlFor="lc-address" error={errors.address}>
              <Textarea id="lc-address" name="address" rows={2} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                Add customer
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RemoveLoyalButton({ customerId, name }: { customerId: string; name: string }) {
  const router = useRouter();
  const t = useT();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline">
          <UserMinus /> {t("loyal.remove")}
        </Button>
      }
      title={`Remove ${name} from loyal customers?`}
      description="Refill reminders stop. The customer, their purchases and regular-medicine list are kept, so you can add them back later."
      confirmLabel="Remove"
      onConfirm={() => removeLoyalAction(customerId)}
      onDone={() => router.push("/loyal")}
    />
  );
}

/* ---------------------------- Regular medicines --------------------------- */
export interface RegularItemView {
  id: string;
  medicineId: string;
  medicineName: string;
  dosePerDay: number | null;
  daysSupply: number;
  lastDispensedAt: string;
  notes: string | null;
}

export function RegularMedicineDialog({ customerId, item, today, trigger }: { customerId: string; item?: RegularItemView; today: string; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [medicine, setMedicine] = useState<PickedMedicine | null>(item ? { id: item.medicineId, name: item.medicineName } : null);
  const [dose, setDose] = useState(item?.dosePerDay ? String(item.dosePerDay) : "");
  const [qty, setQty] = useState("");
  const [days, setDays] = useState(item ? String(item.daysSupply) : "30");
  const { pending, errors, run, setErrors } = useSubmit(() => setOpen(false));
  const t = useT();

  // Helper: quantity given ÷ daily dose = days of supply.
  const fromQty = Number(dose) > 0 && Number(qty) > 0 ? Math.max(1, Math.floor(Number(qty) / Number(dose))) : null;

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.currentTarget));
    run(() => saveRegularMedicineAction({ ...fd, id: item?.id, customerId, medicineId: medicine?.id ?? "", dosePerDay: dose, daysSupply: days }));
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
          <Button>
            <Plus /> {t("loyal.addRegular")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{item ? "Edit regular medicine" : "Add regular medicine"}</DialogTitle>
          <DialogDescription>The countdown runs from the last given date for the number of days the supply lasts.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Medicine" required error={errors.medicineId}>
            {item ? <div className="flex h-9 items-center rounded-lg border bg-muted/40 px-3 text-sm font-medium">{item.medicineName}</div> : <MedicinePicker value={medicine} onChange={setMedicine} invalid={!!errors.medicineId} />}
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Daily dose (units)" htmlFor="rm-dose" error={errors.dosePerDay} hint="e.g. 2 tablets a day">
              <Input id="rm-dose" type="number" min={0} step="0.5" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="Optional" />
            </Field>
            <Field label="Quantity given" htmlFor="rm-qty" hint="Optional — calculates the days">
              <Input
                id="rm-qty"
                type="number"
                min={0}
                step={1}
                value={qty}
                onChange={(e) => {
                  setQty(e.target.value);
                  const d = Number(dose) > 0 && Number(e.target.value) > 0 ? Math.max(1, Math.floor(Number(e.target.value) / Number(dose))) : null;
                  if (d) setDays(String(d));
                }}
                placeholder="e.g. 60"
              />
            </Field>
            <Field label="Days of supply" htmlFor="rm-days" required error={errors.daysSupply} hint={fromQty ? `${qty} ÷ ${dose} per day = ${fromQty} days` : undefined}>
              <Input id="rm-days" type="number" min={1} max={365} step={1} value={days} onChange={(e) => setDays(e.target.value)} />
            </Field>
            <Field label="Last given on" htmlFor="rm-date" required error={errors.lastDispensedAt}>
              <Input id="rm-date" name="lastDispensedAt" type="date" max={today} defaultValue={item?.lastDispensedAt ?? today} />
            </Field>
          </div>
          <Field label="Notes" htmlFor="rm-notes" error={errors.notes}>
            <Input id="rm-notes" name="notes" defaultValue={item?.notes ?? ""} placeholder="e.g. after breakfast, prescribed by Dr. Rahman" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !medicine}>
              {pending && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RefillDialog({ item, today, trigger }: { item: RegularItemView; today: string; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const { pending, errors, run } = useSubmit(() => setOpen(false));
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.currentTarget));
    run(() => recordRefillAction({ ...fd, id: item.id }));
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm">
            <RefreshCw /> {t("loyal.markRefilled")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Record refill</DialogTitle>
          <DialogDescription>{item.medicineName} — use this when the medicine was given outside the POS. Sales through the POS update the countdown automatically.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Given on" htmlFor="rf-date" required error={errors.date}>
              <Input id="rf-date" name="date" type="date" max={today} defaultValue={today} />
            </Field>
            <Field label="Days of supply" htmlFor="rf-days" required error={errors.daysSupply}>
              <Input id="rf-days" name="daysSupply" type="number" min={1} max={365} defaultValue={item.daysSupply} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Save refill
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RegularItemActions({ customerId, item, today }: { customerId: string; item: RegularItemView; today: string }) {
  return (
    <div className="flex gap-1">
      <RegularMedicineDialog
        customerId={customerId}
        item={item}
        today={today}
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${item.medicineName}`}>
            <Pencil />
          </Button>
        }
      />
      <ConfirmDialog
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label={`Remove ${item.medicineName}`}>
            <Trash2 />
          </Button>
        }
        title={`Remove ${item.medicineName}?`}
        description="It will no longer be tracked for refills."
        confirmLabel="Remove"
        onConfirm={() => deleteRegularMedicineAction(item.id)}
      />
    </div>
  );
}
