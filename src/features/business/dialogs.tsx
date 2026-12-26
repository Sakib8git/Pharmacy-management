"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { HandCoins, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, NativeSelect } from "@/components/shared/form";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { PAYMENT_METHOD_LABELS } from "@/lib/labels";
import { useFormat } from "@/components/layout/app-settings";
import type { ActionResult } from "@/lib/errors";
import { useT } from "@/i18n/client";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS, type Customer, type Expense } from "@/types/domain";
import { collectDueAction, deleteCustomerAction, deleteExpenseAction, saveCustomerAction, saveExpenseAction } from "./actions";

function useFormSubmit<T>(action: (data: Record<string, unknown>) => Promise<ActionResult<T>>, onOk: (res: ActionResult<T>) => void) {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = (e: React.FormEvent<HTMLFormElement>, extra: Record<string, unknown> = {}) => {
    e.preventDefault();
    const data = { ...Object.fromEntries(new FormData(e.currentTarget)), ...extra };
    startTransition(async () => {
      try {
        const res = await action(data);
        if (res.ok) {
          toast.success(res.message);
          setErrors({});
          onOk(res);
        } else {
          setErrors(res.fieldErrors ?? {});
          toast.error(res.message);
        }
      } catch (err) {
        console.error(err);
        toast.error("The request failed. Please try again.");
      }
    });
  };
  return { pending, errors, submit, setErrors };
}

/* -------------------------------- Customers ------------------------------- */
export function CustomerDialog({ customer, trigger }: { customer?: Customer; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const router = useRouter();
  const { pending, errors, submit, setErrors } = useFormSubmit(saveCustomerAction, (res) => {
    setOpen(false);
    if (!customer && res.ok && res.data) router.push(`/customers/${res.data.id}`);
  });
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
            <Plus /> {t("customers.add")}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{customer ? "Edit customer" : "New customer"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={(e) => submit(e, { id: customer?.id })} className="space-y-4">
          <Field label="Name" htmlFor="cu-name" required error={errors.name}>
            <Input id="cu-name" name="name" defaultValue={customer?.name} autoFocus />
          </Field>
          <Field label="Phone" htmlFor="cu-phone" error={errors.phone} hint="Used to find the customer at the POS">
            <Input id="cu-phone" name="phone" defaultValue={customer?.phone ?? ""} placeholder="01XXXXXXXXX" />
          </Field>
          <Field label="Address" htmlFor="cu-address" error={errors.address}>
            <Textarea id="cu-address" name="address" rows={2} defaultValue={customer?.address ?? ""} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CollectDueDialog({ customerId, outstanding }: { customerId: string; outstanding: number }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const { money } = useFormat();
  const { pending, errors, submit } = useFormSubmit(collectDueAction, () => setOpen(false));
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button>
          <HandCoins /> {t("dues.collect")}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Collect due</DialogTitle>
          <DialogDescription>Outstanding {money(outstanding)}. Payment is applied to the oldest unpaid invoices first.</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => submit(e, { customerId })} className="space-y-4">
          <Field label="Amount" htmlFor="due-amount" required error={errors.amount}>
            <Input id="due-amount" name="amount" type="number" min={0.01} step="0.01" max={outstanding / 100} defaultValue={(outstanding / 100).toFixed(2)} autoFocus />
          </Field>
          <Field label="Method" htmlFor="due-method">
            <NativeSelect id="due-method" name="method" defaultValue="cash">
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Reference" htmlFor="due-ref" error={errors.reference}>
            <Input id="due-ref" name="reference" placeholder="Optional (TrxID, receipt no.)" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Collect
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteCustomerButton({ customer, saleCount }: { customer: Customer; saleCount: number }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" disabled={saleCount > 0} title={saleCount > 0 ? "Customers with sales cannot be deleted" : undefined}>
          <Trash2 /> Delete
        </Button>
      }
      title={`Delete ${customer.name}?`}
      description="This customer has no sales on record. This cannot be undone."
      confirmLabel="Delete"
      onConfirm={() => deleteCustomerAction(customer.id)}
      onDone={() => router.push("/customers")}
    />
  );
}

/* -------------------------------- Expenses -------------------------------- */
export function ExpenseDialog({ expense, today, trigger }: { expense?: Expense; today: string; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pending, errors, submit, setErrors } = useFormSubmit(saveExpenseAction, () => setOpen(false));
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
            <Plus /> Add expense
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{expense ? "Edit expense" : "New expense"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={(e) => submit(e, { id: expense?.id })} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Category" htmlFor="ex-cat" required error={errors.category}>
              <NativeSelect id="ex-cat" name="category" defaultValue={expense?.category ?? "Utilities"}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Date" htmlFor="ex-date" required error={errors.date}>
              <Input id="ex-date" name="date" type="date" max={today} defaultValue={expense?.date ?? today} />
            </Field>
          </div>
          <Field label="Amount" htmlFor="ex-amount" required error={errors.amount}>
            <Input id="ex-amount" name="amount" type="number" min={0.01} step="0.01" defaultValue={expense ? (expense.amount / 100).toFixed(2) : ""} autoFocus />
          </Field>
          <Field label="Description" htmlFor="ex-desc" error={errors.description}>
            <Textarea id="ex-desc" name="description" rows={2} defaultValue={expense?.description ?? ""} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ExpenseRowActions({ expense, today }: { expense: Expense; today: string }) {
  return (
    <div className="flex justify-end gap-1">
      <ExpenseDialog
        expense={expense}
        today={today}
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label="Edit expense">
            <Pencil />
          </Button>
        }
      />
      <ConfirmDialog
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label="Delete expense">
            <Trash2 />
          </Button>
        }
        title="Delete this expense?"
        description="It will be removed from expense and profit reports."
        confirmLabel="Delete"
        onConfirm={() => deleteExpenseAction(expense.id)}
      />
    </div>
  );
}
