"use client";

import Link from "next/link";
import { Archive, ArchiveRestore, Eye, MoreHorizontal, Pencil } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { deleteMedicineAction, restoreMedicineAction } from "./actions";

export function MedicineRowActions({ id, name, canManage, archived }: { id: string; name: string; canManage: boolean; archived?: boolean }) {
  const [pending, startTransition] = useTransition();
  const restore = () =>
    startTransition(async () => {
      const res = await restoreMedicineAction(id);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${name}`} disabled={pending}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem asChild>
          <Link href={`/medicines/${id}`}>
            <Eye /> View details
          </Link>
        </DropdownMenuItem>
        {canManage && !archived && (
          <DropdownMenuItem asChild>
            <Link href={`/medicines/${id}/edit`}>
              <Pencil /> Edit
            </Link>
          </DropdownMenuItem>
        )}
        {canManage && archived && (
          <DropdownMenuItem onClick={restore}>
            <ArchiveRestore /> Restore
          </DropdownMenuItem>
        )}
        {canManage && !archived && (
          <>
            <DropdownMenuSeparator />
            <ConfirmDialog
              trigger={
                <DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}>
                  <Archive /> Delete
                </DropdownMenuItem>
              }
              title={`Delete ${name}?`}
              description={
                <>
                  If this medicine has any stock history (purchases, sales or adjustments) it will be <strong>archived</strong> instead, so
                  your records stay accurate. Otherwise it is permanently removed.
                </>
              }
              confirmLabel="Delete"
              onConfirm={() => deleteMedicineAction(id)}
            />
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
