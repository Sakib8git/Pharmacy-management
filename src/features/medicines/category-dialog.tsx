"use client";

import { useState, useTransition } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/shared/form";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import type { CategoryWithCount } from "@/types/domain";
import { deleteCategoryAction, saveCategory } from "./actions";

export function CategoryDialog({ category, trigger }: { category?: CategoryWithCount; trigger?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await saveCategory({ id: category?.id, name: String(fd.get("name") ?? ""), description: String(fd.get("description") ?? "") });
      if (res.ok) {
        toast.success(res.message);
        setOpen(false);
        setErrors({});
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
            <Plus /> New category
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{category ? "Edit category" : "New category"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Name" htmlFor="cat-name" required error={errors.name}>
            <Input id="cat-name" name="name" defaultValue={category?.name} autoFocus />
          </Field>
          <Field label="Description" htmlFor="cat-desc" error={errors.description}>
            <Textarea id="cat-desc" name="description" defaultValue={category?.description ?? ""} rows={2} />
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

export function CategoryRowActions({ category }: { category: CategoryWithCount }) {
  return (
    <div className="flex gap-1">
      <CategoryDialog
        category={category}
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${category.name}`}>
            <Pencil />
          </Button>
        }
      />
      <ConfirmDialog
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label={`Delete ${category.name}`}>
            <Trash2 />
          </Button>
        }
        title={`Delete ${category.name}?`}
        description={
          category.medicineCount > 0
            ? `This category is used by ${category.medicineCount} medicine(s); move them to another category first.`
            : "This cannot be undone."
        }
        confirmLabel="Delete"
        onConfirm={() => deleteCategoryAction(category.id)}
      />
    </div>
  );
}
