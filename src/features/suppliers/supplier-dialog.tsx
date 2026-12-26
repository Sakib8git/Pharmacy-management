"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { Supplier } from "@/types/domain";
import { deleteSupplierAction, saveSupplierAction } from "@/features/trade/actions";

export function SupplierDialog({ supplier, trigger, onSaved }: { supplier?: Supplier; trigger?: React.ReactNode; onSaved?: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    e.stopPropagation(); // the dialog may be rendered inside another form (purchase form)
    const data = Object.fromEntries(new FormData(e.currentTarget));
    startTransition(async () => {
      const res = await saveSupplierAction({ ...data, id: supplier?.id });
      if (res.ok) {
        toast.success(res.message);
        setOpen(false);
        setErrors({});
        if (res.data) onSaved?.(res.data.id);
      } else {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus /> Add supplier
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{supplier ? "Edit supplier" : "New supplier"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Company name" htmlFor="sup-company" error={errors.companyName} className="sm:col-span-2">
              <Input id="sup-company" name="companyName" defaultValue={supplier?.companyName ?? ""} placeholder="e.g. Dhaka Pharma Distributors" autoFocus />
            </Field>
            <Field label="Contact person" htmlFor="sup-name" required error={errors.name}>
              <Input id="sup-name" name="name" defaultValue={supplier?.name} />
            </Field>
            <Field label="Phone" htmlFor="sup-phone" error={errors.phone}>
              <Input id="sup-phone" name="phone" defaultValue={supplier?.phone ?? ""} placeholder="01XXXXXXXXX" />
            </Field>
            <Field label="Email" htmlFor="sup-email" error={errors.email} className="sm:col-span-2">
              <Input id="sup-email" name="email" type="email" defaultValue={supplier?.email ?? ""} />
            </Field>
            <Field label="Address" htmlFor="sup-address" error={errors.address} className="sm:col-span-2">
              <Textarea id="sup-address" name="address" rows={2} defaultValue={supplier?.address ?? ""} />
            </Field>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Save supplier
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteSupplierButton({ supplier, purchaseCount }: { supplier: Supplier; purchaseCount: number }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="outline" disabled={purchaseCount > 0} title={purchaseCount > 0 ? "Suppliers with purchases cannot be deleted" : undefined}>
          <Trash2 /> Delete
        </Button>
      }
      title={`Delete ${supplier.companyName ?? supplier.name}?`}
      description="This supplier has no purchases on record. This cannot be undone."
      confirmLabel="Delete"
      onConfirm={() => deleteSupplierAction(supplier.id)}
      onDone={() => router.push("/suppliers")}
    />
  );
}
