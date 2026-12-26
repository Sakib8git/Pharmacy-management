import type { ServiceContext } from "@/server/auth/current-user";
import type { Repositories } from "@/server/repositories/types";
import { AppError, notFound } from "@/lib/errors";
import { addDaysKey, dayEndISO, dayStartISO, isExpired, todayKey } from "@/lib/dates";
import type { Batch, MovementType, User } from "@/types/domain";
import { logActivity } from "./activity";

/*
 * Every stock change goes through this service: one transaction updates the
 * batch quantity, writes a stock movement (who/what/why/balance) and an activity
 * log entry. Decrements are conditional, so stock can never go negative.
 */

export { ADJUST_REASONS, STOCK_OUT_REASONS } from "./inventory-constants";

async function recordMovement(
  r: Repositories,
  user: User,
  branchId: string,
  batch: Batch,
  type: MovementType,
  quantity: number,
  reason: string | null,
) {
  await r.movements.create({
    branchId,
    medicineId: batch.medicineId,
    batchId: batch.id,
    type,
    quantity,
    balanceAfter: batch.quantity,
    reason,
    refType: null,
    refId: null,
    userId: user.id,
    userName: user.name,
  });
}

async function loadBatch(r: Repositories, ctx: ServiceContext, batchId: string) {
  const batch = await r.batches.findById(batchId);
  if (!batch || batch.branchId !== ctx.branchId) throw notFound("Batch");
  const medicine = await r.medicines.findById(batch.medicineId);
  if (!medicine) throw notFound("Medicine");
  return { batch, medicine };
}

export interface StockInInput {
  medicineId: string;
  batchNumber: string;
  quantity: number;
  /** Cost per base unit (paisa); 0 = use the medicine's default purchase price. */
  unitCost: number;
  mfgDate: string | null;
  expiryDate: string | null;
  reason: string | null;
}

/** Adds stock to an existing batch (matched by batch number) or creates a new batch. */
export async function stockIn(ctx: ServiceContext, input: StockInInput) {
  return ctx.repos.transaction(async (r) => {
    const medicine = await r.medicines.findById(input.medicineId);
    if (!medicine || !medicine.isActive) throw notFound("Medicine");
    const existing = await r.batches.findByNumber(medicine.id, ctx.branchId, input.batchNumber);
    let batch: Batch;
    if (existing) {
      if (input.expiryDate && input.expiryDate !== existing.expiryDate) {
        throw new AppError(
          `Batch ${existing.batchNumber} already exists with expiry ${existing.expiryDate}. Use a different batch number for a different expiry.`,
          "CONFLICT",
          { expiryDate: "Does not match the existing batch." },
        );
      }
      batch = await r.batches.increment(existing.id, input.quantity, { addToInitial: true });
    } else {
      if (!input.expiryDate) throw new AppError("Expiry date is required for a new batch.", "VALIDATION", { expiryDate: "Required for a new batch." });
      if (isExpired(input.expiryDate)) throw new AppError("You cannot receive stock that is already expired.", "VALIDATION", { expiryDate: "Must be in the future." });
      if (input.mfgDate && input.mfgDate >= input.expiryDate) {
        throw new AppError("Expiry must be after the manufacturing date.", "VALIDATION", { expiryDate: "Must be after the manufacturing date." });
      }
      batch = await r.batches.create({
        medicineId: medicine.id,
        branchId: ctx.branchId,
        batchNumber: input.batchNumber,
        quantity: input.quantity,
        initialQuantity: input.quantity,
        purchasePrice: input.unitCost || medicine.purchasePrice,
        mfgDate: input.mfgDate,
        expiryDate: input.expiryDate,
        supplierId: null,
      });
    }
    await recordMovement(r, ctx.user, ctx.branchId, batch, "stock_in", input.quantity, input.reason ?? "Stock received");
    await logActivity(r, ctx.user, "stock.in", "medicine", medicine.id, `Stock in: +${input.quantity} ${medicine.unitType} of ${medicine.name} (batch ${batch.batchNumber})`);
    return batch;
  });
}

/** Removes stock from a specific batch (damage, loss, supplier return…). */
export async function stockOut(ctx: ServiceContext, input: { batchId: string; quantity: number; reason: string }) {
  return ctx.repos.transaction(async (r) => {
    const { batch, medicine } = await loadBatch(r, ctx, input.batchId);
    const updated = await r.batches.decrement(batch.id, input.quantity);
    if (!updated) {
      throw new AppError(`Only ${batch.quantity} ${medicine.unitType} left in batch ${batch.batchNumber}.`, "STOCK", { quantity: `Maximum ${batch.quantity}.` });
    }
    await recordMovement(r, ctx.user, ctx.branchId, updated, "stock_out", -input.quantity, input.reason);
    await logActivity(r, ctx.user, "stock.out", "medicine", medicine.id, `Stock out: −${input.quantity} ${medicine.unitType} of ${medicine.name} (batch ${batch.batchNumber}) — ${input.reason}`);
    return updated;
  });
}

/** Sets a batch to the physically counted quantity, recording the difference. */
export async function adjustStock(ctx: ServiceContext, input: { batchId: string; countedQuantity: number; reason: string }) {
  return ctx.repos.transaction(async (r) => {
    const { batch, medicine } = await loadBatch(r, ctx, input.batchId);
    const diff = input.countedQuantity - batch.quantity;
    if (diff === 0) throw new AppError("The counted quantity matches the system quantity — nothing to adjust.", "VALIDATION", { countedQuantity: "No change." });
    const updated = diff > 0 ? await r.batches.increment(batch.id, diff) : await r.batches.decrement(batch.id, -diff);
    if (!updated) throw new AppError("Stock changed while you were editing. Reload and try again.", "CONFLICT");
    await recordMovement(r, ctx.user, ctx.branchId, updated, "adjustment", diff, input.reason);
    await logActivity(
      r,
      ctx.user,
      "stock.adjusted",
      "medicine",
      medicine.id,
      `Stock adjusted: ${medicine.name} batch ${batch.batchNumber} ${batch.quantity} → ${updated.quantity} (${diff > 0 ? "+" : ""}${diff}) — ${input.reason}`,
    );
    return updated;
  });
}

/** Writes off the full remaining quantity of an expired batch. */
export async function writeOffExpired(ctx: ServiceContext, batchId: string) {
  return ctx.repos.transaction(async (r) => {
    const { batch, medicine } = await loadBatch(r, ctx, batchId);
    if (!isExpired(batch.expiryDate)) throw new AppError("This batch has not expired yet. Use Stock out instead.", "VALIDATION");
    if (batch.quantity <= 0) throw new AppError("This batch has no stock left to write off.", "VALIDATION");
    const qty = batch.quantity;
    const updated = await r.batches.decrement(batch.id, qty);
    if (!updated) throw new AppError("Stock changed while you were editing. Reload and try again.", "CONFLICT");
    await recordMovement(r, ctx.user, ctx.branchId, updated, "expired_removal", -qty, `Expired on ${batch.expiryDate} — removed from shelf`);
    await logActivity(r, ctx.user, "stock.out", "medicine", medicine.id, `Expired stock written off: ${qty} ${medicine.unitType} of ${medicine.name} (batch ${batch.batchNumber})`);
    return { quantity: qty, value: qty * batch.purchasePrice };
  });
}

/* --------------------------------- Queries -------------------------------- */

export type ExpiryWindow = "expired" | "30" | "60" | "90";

export async function getExpiryOverview(ctx: ServiceContext, search?: string) {
  const today = todayKey();
  const all = await ctx.repos.batches.listWithMedicine({
    branchId: ctx.branchId,
    inStockOnly: true,
    expiryOnOrBefore: addDaysKey(today, 90),
    search,
  });
  const buckets: Record<ExpiryWindow, typeof all> = { expired: [], "30": [], "60": [], "90": [] };
  for (const b of all) {
    if (b.expiryDate <= today) buckets.expired.push(b);
    else if (b.expiryDate <= addDaysKey(today, 30)) buckets["30"].push(b);
    else if (b.expiryDate <= addDaysKey(today, 60)) buckets["60"].push(b);
    else buckets["90"].push(b);
  }
  const value = (list: typeof all) => list.reduce((s, b) => s + b.quantity * b.purchasePrice, 0);
  return {
    today,
    buckets,
    summary: (Object.keys(buckets) as ExpiryWindow[]).map((k) => ({ key: k, count: buckets[k].length, value: value(buckets[k]) })),
  };
}

export async function listMovements(
  ctx: ServiceContext,
  q: { page: number; pageSize: number; type?: MovementType; search?: string; from?: string; to?: string; medicineId?: string },
) {
  return ctx.repos.movements.list({
    branchId: ctx.branchId,
    page: q.page,
    pageSize: q.pageSize,
    type: q.type,
    search: q.search,
    medicineId: q.medicineId,
    fromISO: q.from ? dayStartISO(q.from) : undefined,
    toISO: q.to ? dayEndISO(q.to) : undefined,
  });
}
