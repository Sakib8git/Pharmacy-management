"use client";

import { useState, useTransition } from "react";
import { Loader2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, NativeSelect } from "@/components/shared/form";
import { PAYMENT_METHOD_LABELS } from "@/components/shared/status-badges";
import { useFormat } from "@/components/layout/app-settings";
import { PAYMENT_METHODS } from "@/types/domain";
import { recordPurchasePaymentAction } from "@/features/trade/actions";

export function PurchasePaymentDialog({ purchaseId, outstanding }: { purchaseId: string; outstanding: number }) {
  const { money } = useFormat();
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    startTransition(async () => {
      const res = await recordPurchasePaymentAction({ ...data, purchaseId });
      if (res.ok) {
        toast.success(res.message);
        setOpen(false);
      } else {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button>
          <Wallet /> Record payment
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Record supplier payment</DialogTitle>
          <DialogDescription>Outstanding: {money(outstanding)}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Amount" htmlFor="pay-amount" required error={errors.amount}>
            <Input id="pay-amount" name="amount" type="number" min={0.01} step="0.01" max={outstanding / 100} defaultValue={(outstanding / 100).toFixed(2)} autoFocus />
          </Field>
          <Field label="Method" htmlFor="pay-method">
            <NativeSelect id="pay-method" name="method" defaultValue="cash">
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABELS[m]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Note" htmlFor="pay-note" error={errors.note}>
            <Input id="pay-note" name="note" placeholder="e.g. Cheque no., bKash TrxID" />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Save payment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
