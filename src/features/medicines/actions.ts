"use server";

import { revalidatePath } from "next/cache";
import { authorize } from "@/server/auth/current-user";
import { getStorage } from "@/server/container";
import { parseInput, runAction } from "@/server/actions";
import { readImageUpload } from "@/server/storage/types";
import {
  createCategory,
  createMedicine,
  deleteCategory,
  deleteMedicine,
  restoreMedicine,
  updateCategory,
  updateMedicine,
} from "@/server/services/medicine.service";
import { AppError, type ActionResult } from "@/lib/errors";
import { id as idSchema } from "@/lib/validation";
import { categorySchema, initialBatchSchema, medicineSchema } from "./schema";

async function imageFrom(formData: FormData) {
  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) return null;
  try {
    return await readImageUpload(file);
  } catch (err) {
    throw new AppError((err as Error).message, "VALIDATION", { image: (err as Error).message });
  }
}

export async function saveMedicine(_prev: ActionResult<{ id: string }> | null, formData: FormData): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const ctx = await authorize("medicines:manage");
    const storage = await getStorage();
    const input = parseInput(medicineSchema, formData);
    const image = await imageFrom(formData);
    const id = formData.get("id");

    if (typeof id === "string" && id) {
      const m = await updateMedicine(ctx, storage, id, input, { file: image, remove: formData.get("removeImage") === "1" });
      revalidatePath("/medicines", "layout");
      return { ok: true, message: `${m.name} updated.`, data: { id: m.id } };
    }
    const batch = parseInput(initialBatchSchema, formData);
    const m = await createMedicine(ctx, storage, input, batch.batchNumber ? batch : null, image);
    revalidatePath("/medicines", "layout");
    return { ok: true, message: `${m.name} added to the catalog.`, data: { id: m.id } };
  });
}

export async function deleteMedicineAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("medicines:manage");
    const result = await deleteMedicine(ctx, await getStorage(), parseInput(idSchema(), id));
    revalidatePath("/medicines", "layout");
    return {
      ok: true,
      message:
        result === "archived"
          ? "Medicine archived. It has stock history, so it was hidden instead of deleted."
          : "Medicine deleted.",
    };
  });
}

export async function restoreMedicineAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("medicines:manage");
    await restoreMedicine(ctx, parseInput(idSchema(), id));
    revalidatePath("/medicines", "layout");
    return { ok: true, message: "Medicine restored." };
  });
}

export async function saveCategory(input: { id?: string; name: string; description?: string }): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("medicines:manage");
    const data = parseInput(categorySchema, input);
    if (input.id) await updateCategory(ctx, input.id, data);
    else await createCategory(ctx, data);
    revalidatePath("/categories");
    revalidatePath("/medicines", "layout");
    return { ok: true, message: input.id ? "Category updated." : "Category created." };
  });
}

export async function deleteCategoryAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("medicines:manage");
    await deleteCategory(ctx, parseInput(idSchema(), id));
    revalidatePath("/categories");
    return { ok: true, message: "Category deleted." };
  });
}
