"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Download, FileSpreadsheet, FileText, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { importMedicinesAction, type ImportOutcome } from "./import-actions";

export function ImportExportMenu({ canImport }: { canImport: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline">
            <FileSpreadsheet /> Import / Export
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="text-xs text-muted-foreground">Export catalog</DropdownMenuLabel>
          <DropdownMenuItem asChild>
            <a href="/api/medicines/export?format=xlsx">
              <FileSpreadsheet /> Excel (.xlsx)
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href="/api/medicines/export?format=csv">
              <FileText /> CSV
            </a>
          </DropdownMenuItem>
          {canImport && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">Bulk import</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => setOpen(true)}>
                <Upload /> Import from file…
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {canImport && <ImportDialog open={open} onOpenChange={setOpen} />}
    </>
  );
}

function ImportDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [pending, startTransition] = useTransition();
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [fileName, setFileName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        const res = await importMedicinesAction(fd);
        if (!res.ok) {
          toast.error(res.message);
          return;
        }
        if (res.data && res.data.errors.length) {
          setOutcome(res.data);
          toast.error(res.message);
          return;
        }
        toast.success(res.message);
        setOutcome(null);
        setFileName("");
        onOpenChange(false);
        router.refresh();
      } catch (err) {
        console.error(err);
        toast.error("Upload failed. The file may be too large (max 2.5 MB).");
      }
    });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        onOpenChange(o);
        if (!o) setOutcome(null);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import medicines</DialogTitle>
          <DialogDescription>
            Upload a CSV or Excel file using the template columns. Every row is validated first — if any row has a problem, nothing is
            imported. Categories are created automatically; batch columns add opening stock.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="flex gap-2 text-sm">
            <a href="/api/medicines/template?format=xlsx" className="inline-flex items-center gap-1.5 text-primary hover:underline">
              <Download className="size-3.5" /> Excel template
            </a>
            <span className="text-muted-foreground">·</span>
            <a href="/api/medicines/template?format=csv" className="inline-flex items-center gap-1.5 text-primary hover:underline">
              <Download className="size-3.5" /> CSV template
            </a>
          </div>
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed bg-muted/30 px-4 py-8 text-center transition-colors hover:border-primary/40 hover:bg-accent/40">
            <Upload className="size-6 text-muted-foreground" />
            <span className="text-sm font-medium">{fileName || "Choose a .csv or .xlsx file"}</span>
            <span className="text-xs text-muted-foreground">Up to 2,000 rows · 2.5 MB</span>
            <input
              ref={inputRef}
              type="file"
              name="file"
              accept=".csv,.xlsx"
              className="sr-only"
              required
              onChange={(e) => {
                setFileName(e.target.files?.[0]?.name ?? "");
                setOutcome(null);
              }}
            />
          </label>
          {outcome && outcome.errors.length > 0 && (
            <div className="max-h-48 overflow-y-auto rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              <div className="mb-2 flex items-center gap-2 font-medium text-destructive">
                <AlertCircle className="size-4" /> Fix these rows and upload again
              </div>
              <ul className="space-y-1 text-xs">
                {outcome.errors.map((e) => (
                  <li key={`${e.row}-${e.message}`}>
                    <span className="num font-medium">Row {e.row}:</span> {e.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending || !fileName}>
              {pending ? <Loader2 className="animate-spin" /> : <Upload />}
              Import
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
