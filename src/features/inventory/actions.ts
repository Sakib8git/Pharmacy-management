"use server";

import { revalidatePath } from "next/cache";
import { authorize } from "@/server/auth/current-user";
import { parseInput, runAction } from "@/server/actions";
import { adjustStock, stockIn, stockOut, writeOffExpired } from "@/server/services/inventory.service";
import { todayKey } from "@/lib/dates";
import { id as idSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/errors";
import { adjustSchema, stockInSchema, stockOutSchema } from "./schema";

function revalidateStock() {
  revalidatePath("/", "layout"); // stock figures appear in the dashboard, alerts, medicines and inventory
}

export async function stockInAction(input: Record<string, unknown>): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("inventory:manage");
    const data = parseInput(stockInSchema, input);
    const batch = await stockIn(ctx, data);
    revalidateStock();
    return { ok: true, message: `Added ${data.quantity} to batch ${batch.batchNumber}. New balance: ${batch.quantity}.` };
  });
}

export async function stockOutAction(input: Record<string, unknown>): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("inventory:manage");
    const data = parseInput(stockOutSchema, input);
    const batch = await stockOut(ctx, data);
    revalidateStock();
    return { ok: true, message: `Removed ${data.quantity}. Batch ${batch.batchNumber} now has ${batch.quantity}.` };
  });
}

export async function adjustStockAction(input: Record<string, unknown>): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("inventory:manage");
    const data = parseInput(adjustSchema, input);
    const batch = await adjustStock(ctx, data);
    revalidateStock();
    return { ok: true, message: `Batch ${batch.batchNumber} set to ${batch.quantity}.` };
  });
}

export async function writeOffExpiredAction(batchId: string): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("inventory:manage");
    const res = await writeOffExpired(ctx, parseInput(idSchema("Batch"), batchId));
    revalidateStock();
    return { ok: true, message: `Wrote off ${res.quantity} expired units.` };
  });
}

export interface BatchOption {
  id: string;
  batchNumber: string;
  quantity: number;
  expiryDate: string;
  expired: boolean;
}

/** Batches of one medicine, for the stock-in dialog. */
export async function medicineBatchesAction(medicineId: string): Promise<{ unitType: string; purchasePrice: number; batches: BatchOption[] } | null> {
  const ctx = await authorize("inventory:manage");
  const medicine = await ctx.repos.medicines.findById(parseInput(idSchema("Medicine"), medicineId));
  if (!medicine) return null;
  const today = todayKey();
  const batches = await ctx.repos.batches.listByMedicine(medicine.id, ctx.branchId);
  return {
    unitType: medicine.unitType,
    purchasePrice: medicine.purchasePrice,
    batches: batches.map((b) => ({ id: b.id, batchNumber: b.batchNumber, quantity: b.quantity, expiryDate: b.expiryDate, expired: b.expiryDate <= today })),
  };
}
