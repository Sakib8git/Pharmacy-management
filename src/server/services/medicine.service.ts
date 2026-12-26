import type { ServiceContext } from "@/server/auth/current-user";
import type { MedicineSearch, NewMedicine } from "@/server/repositories/types";
import type { StorageProvider, StoredFile } from "@/server/storage/types";
import { AppError, conflict, notFound } from "@/lib/errors";
import { todayKey } from "@/lib/dates";
import type { MedicineInput, InitialBatchInput } from "@/features/medicines/schema";
import { logActivity } from "./activity";

export async function searchMedicines(ctx: ServiceContext, q: Omit<MedicineSearch, "branchId" | "today">) {
  return ctx.repos.medicines.search({ ...q, branchId: ctx.branchId, today: todayKey() });
}

export async function getMedicineDetail(ctx: ServiceContext, id: string) {
  const today = todayKey();
  const medicine = await ctx.repos.medicines.findWithStock(id, ctx.branchId, today);
  if (!medicine) return null;
  const [batches, movements] = await Promise.all([
    ctx.repos.batches.listByMedicine(id, ctx.branchId),
    ctx.repos.movements.list({ branchId: ctx.branchId, medicineId: id, page: 1, pageSize: 15 }),
  ]);
  return { medicine, batches, movements: movements.items, movementTotal: movements.total };
}

async function assertBarcodeFree(ctx: ServiceContext, barcode: string | null, exceptId?: string) {
  if (!barcode) return;
  const existing = await ctx.repos.medicines.findByBarcode(barcode);
  if (existing && existing.id !== exceptId) {
    throw new AppError(`Barcode is already used by "${existing.name}".`, "CONFLICT", { barcode: "This barcode is already in use." });
  }
}

async function assertCategory(ctx: ServiceContext, categoryId: string | null) {
  if (categoryId && !(await ctx.repos.categories.findById(categoryId))) {
    throw new AppError("Selected category no longer exists.", "VALIDATION", { categoryId: "Choose a valid category." });
  }
}

function toRecord(input: MedicineInput): Omit<NewMedicine, "imageKey" | "isActive"> {
  return { ...input, packUnit: input.packUnit, packSize: input.packUnit ? input.packSize : 1 };
}

export async function createMedicine(
  ctx: ServiceContext,
  storage: StorageProvider,
  input: MedicineInput,
  batch: InitialBatchInput | null,
  image: StoredFile | null,
) {
  await assertBarcodeFree(ctx, input.barcode);
  await assertCategory(ctx, input.categoryId);
  if (batch?.batchExpiryDate && batch.batchExpiryDate <= todayKey()) {
    throw new AppError("Opening stock cannot be already expired.", "VALIDATION", { batchExpiryDate: "Expiry date must be in the future." });
  }

  // Save the image first; remove it again if the database write fails.
  const saved = image ? await storage.save("medicines", image) : null;
  try {
    return await ctx.repos.transaction(async (r) => {
      const medicine = await r.medicines.create({ ...toRecord(input), imageKey: saved?.key ?? null, isActive: true });
      if (batch?.batchNumber && batch.batchQuantity && batch.batchExpiryDate) {
        const cost = batch.batchCost || input.purchasePrice;
        const created = await r.batches.create({
          medicineId: medicine.id,
          branchId: ctx.branchId,
          batchNumber: batch.batchNumber,
          quantity: batch.batchQuantity,
          initialQuantity: batch.batchQuantity,
          purchasePrice: cost,
          mfgDate: batch.batchMfgDate,
          expiryDate: batch.batchExpiryDate,
          supplierId: null,
        });
        await r.movements.create({
          branchId: ctx.branchId,
          medicineId: medicine.id,
          batchId: created.id,
          type: "initial",
          quantity: batch.batchQuantity,
          balanceAfter: batch.batchQuantity,
          reason: "Opening stock",
          refType: null,
          refId: null,
          userId: ctx.user.id,
          userName: ctx.user.name,
        });
      }
      await logActivity(r, ctx.user, "medicine.created", "medicine", medicine.id, `Added medicine ${medicine.name}`);
      return medicine;
    });
  } catch (err) {
    if (saved) await storage.delete(saved.key).catch(() => undefined);
    throw err;
  }
}

export async function updateMedicine(
  ctx: ServiceContext,
  storage: StorageProvider,
  id: string,
  input: MedicineInput,
  image: { file: StoredFile | null; remove: boolean },
) {
  const existing = await ctx.repos.medicines.findById(id);
  if (!existing) throw notFound("Medicine");
  await assertBarcodeFree(ctx, input.barcode, id);
  await assertCategory(ctx, input.categoryId);

  const saved = image.file ? await storage.save("medicines", image.file) : null;
  const nextKey = saved ? saved.key : image.remove ? null : existing.imageKey;
  try {
    const updated = await ctx.repos.transaction(async (r) => {
      const m = await r.medicines.update(id, { ...toRecord(input), imageKey: nextKey });
      await logActivity(r, ctx.user, "medicine.updated", "medicine", id, `Updated medicine ${m.name}${saved ? " (new image)" : ""}`);
      return m;
    });
    if (existing.imageKey && existing.imageKey !== nextKey) await storage.delete(existing.imageKey).catch(() => undefined);
    return updated;
  } catch (err) {
    if (saved) await storage.delete(saved.key).catch(() => undefined);
    throw err;
  }
}

/**
 * Medicines with stock history are archived instead of deleted so sales,
 * purchases and audit records stay intact. Brand-new items are removed.
 */
export async function deleteMedicine(ctx: ServiceContext, storage: StorageProvider, id: string): Promise<"deleted" | "archived"> {
  const existing = await ctx.repos.medicines.findById(id);
  if (!existing) throw notFound("Medicine");
  const history = await ctx.repos.movements.countForMedicine(id);
  if (history > 0) {
    await ctx.repos.transaction(async (r) => {
      await r.medicines.update(id, { isActive: false });
      await logActivity(r, ctx.user, "medicine.archived", "medicine", id, `Archived medicine ${existing.name} (has stock history)`);
    });
    return "archived";
  }
  await ctx.repos.transaction(async (r) => {
    await r.medicines.delete(id);
    await logActivity(r, ctx.user, "medicine.deleted", "medicine", id, `Deleted medicine ${existing.name}`);
  });
  if (existing.imageKey) await storage.delete(existing.imageKey).catch(() => undefined);
  return "deleted";
}

export async function restoreMedicine(ctx: ServiceContext, id: string) {
  const existing = await ctx.repos.medicines.findById(id);
  if (!existing) throw notFound("Medicine");
  if (existing.barcode) await assertBarcodeFree(ctx, existing.barcode, id);
  await ctx.repos.transaction(async (r) => {
    await r.medicines.update(id, { isActive: true });
    await logActivity(r, ctx.user, "medicine.restored", "medicine", id, `Restored medicine ${existing.name}`);
  });
}

/* ------------------------------- Categories ------------------------------- */
export async function createCategory(ctx: ServiceContext, input: { name: string; description: string | null }) {
  if (await ctx.repos.categories.findByName(input.name)) throw conflict(`A category named "${input.name}" already exists.`);
  return ctx.repos.transaction(async (r) => {
    const c = await r.categories.create(input);
    await logActivity(r, ctx.user, "category.created", "category", c.id, `Created category ${c.name}`);
    return c;
  });
}

export async function updateCategory(ctx: ServiceContext, id: string, input: { name: string; description: string | null }) {
  if (!(await ctx.repos.categories.findById(id))) throw notFound("Category");
  const clash = await ctx.repos.categories.findByName(input.name);
  if (clash && clash.id !== id) throw conflict(`A category named "${input.name}" already exists.`);
  return ctx.repos.transaction(async (r) => {
    const c = await r.categories.update(id, input);
    await logActivity(r, ctx.user, "category.updated", "category", id, `Updated category ${c.name}`);
    return c;
  });
}

export async function deleteCategory(ctx: ServiceContext, id: string) {
  const c = await ctx.repos.categories.findById(id);
  if (!c) throw notFound("Category");
  const n = await ctx.repos.medicines.countByCategory(id);
  if (n > 0) throw conflict(`"${c.name}" is used by ${n} medicine${n > 1 ? "s" : ""}. Move them to another category first.`);
  await ctx.repos.transaction(async (r) => {
    await r.categories.delete(id);
    await logActivity(r, ctx.user, "category.deleted", "category", id, `Deleted category ${c.name}`);
  });
}
