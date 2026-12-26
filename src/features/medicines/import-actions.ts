"use server";

import { revalidatePath } from "next/cache";
import { authorize } from "@/server/auth/current-user";
import { runAction } from "@/server/actions";
import { importMedicines, parseImportFile, type ImportError } from "@/server/services/medicine-import.service";
import { AppError, type ActionResult } from "@/lib/errors";

const MAX_FILE_BYTES = 2.5 * 1024 * 1024;

export interface ImportOutcome {
  created: number;
  errors: ImportError[];
}

/**
 * Returns ok:true with data when the file imported, ok:true with row errors in
 * data when validation failed (nothing imported), or ok:false for file-level errors.
 */
export async function importMedicinesAction(formData: FormData): Promise<ActionResult<ImportOutcome>> {
  return runAction(async () => {
    const ctx = await authorize("medicines:manage");
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) throw new AppError("Choose a CSV or Excel file to import.");
    if (file.size > MAX_FILE_BYTES) throw new AppError("The file is larger than 2.5 MB. Split it into smaller files.");
    const rows = await parseImportFile(file);
    const result = await importMedicines(ctx, rows);
    if (result.errors.length) {
      return { ok: true, message: `Nothing was imported — ${result.errors.length} row(s) need fixing.`, data: result };
    }
    revalidatePath("/medicines", "layout");
    return { ok: true, message: `Imported ${result.created} medicines.`, data: result };
  });
}
