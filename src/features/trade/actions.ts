"use server";

import { revalidatePath } from "next/cache";
import { authorize } from "@/server/auth/current-user";
import { parseInput, runAction } from "@/server/actions";
import { completeSale } from "@/server/services/sale.service";
import { createPurchase, createSupplier, deleteSupplier, recordPurchasePayment, updateSupplier } from "@/server/services/purchase.service";
import { todayKey } from "@/lib/dates";
import { id as idSchema } from "@/lib/validation";
import type { ActionResult } from "@/lib/errors";
import { purchasePaymentSchema, purchaseSchema, saleSchema, supplierSchema } from "./schema";

/* ---------------------------------- POS ----------------------------------- */
export interface PosProduct {
  id: string;
  name: string;
  strength: string | null;
  genericName: string | null;
  dosageForm: string | null;
  imageKey: string | null;
  unitType: string;
  packUnit: string | null;
  packSize: number;
  sellingPrice: number;
  discountPercent: number;
  barcode: string | null;
  stock: number;
  nearestExpiry: string | null;
}

/** POS product search. An exact barcode match is returned first (scanner support). */
export async function posSearchAction(term: string): Promise<PosProduct[]> {
  const ctx = await authorize("pos:use");
  const q = typeof term === "string" ? term.trim().slice(0, 100) : "";
  const today = todayKey();
  const res = await ctx.repos.medicines.search({ branchId: ctx.branchId, today, search: q || undefined, page: 1, pageSize: q ? 24 : 36, sort: q ? "name" : "stock", dir: q ? "asc" : "desc" });
  const map = (m: (typeof res.items)[number]): PosProduct => ({
    id: m.id,
    name: m.name,
    strength: m.strength,
    genericName: m.genericName,
    dosageForm: m.dosageForm,
    imageKey: m.imageKey,
    unitType: m.unitType,
    packUnit: m.packUnit,
    packSize: m.packSize,
    sellingPrice: m.sellingPrice,
    discountPercent: m.discountPercent,
    barcode: m.barcode,
    stock: m.stock,
    nearestExpiry: m.nearestExpiry,
  });
  const items = res.items.map(map);
  const exact = items.findIndex((i) => i.barcode && i.barcode === q);
  if (exact > 0) items.unshift(...items.splice(exact, 1));
  return items;
}

export async function customerSearchAction(term: string) {
  const ctx = await authorize("pos:use");
  if (typeof term !== "string" || term.trim().length < 2) return [];
  const list = await ctx.repos.customers.list(term.slice(0, 60));
  return list.map((c) => ({ id: c.id, name: c.name, phone: c.phone }));
}

export async function completeSaleAction(input: unknown): Promise<ActionResult<{ id: string; invoiceNumber: string; total: number; change: number; due: number }>> {
  return runAction(async () => {
    const ctx = await authorize("pos:use");
    const data = parseInput(saleSchema, input);
    const sale = await completeSale(ctx, data);
    revalidatePath("/", "layout");
    return {
      ok: true,
      message: `Sale ${sale.invoiceNumber} completed.`,
      data: { id: sale.id, invoiceNumber: sale.invoiceNumber, total: sale.total, change: sale.changeAmount, due: sale.dueAmount },
    };
  });
}

/* -------------------------------- Purchases ------------------------------- */
export interface PurchaseMedicineInfo {
  id: string;
  unitType: string;
  packUnit: string | null;
  packSize: number;
  purchasePrice: number;
}

export async function purchaseMedicineInfoAction(medicineId: string): Promise<PurchaseMedicineInfo | null> {
  const ctx = await authorize("purchases:manage");
  const m = await ctx.repos.medicines.findById(parseInput(idSchema("Medicine"), medicineId));
  return m ? { id: m.id, unitType: m.unitType, packUnit: m.packUnit, packSize: m.packSize, purchasePrice: m.purchasePrice } : null;
}

export async function createPurchaseAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const ctx = await authorize("purchases:manage");
    const purchase = await createPurchase(ctx, parseInput(purchaseSchema, input));
    revalidatePath("/", "layout");
    return { ok: true, message: `Purchase ${purchase.purchaseNumber} saved and stock updated.`, data: { id: purchase.id } };
  });
}

export async function recordPurchasePaymentAction(input: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("purchases:manage");
    const res = await recordPurchasePayment(ctx, parseInput(purchasePaymentSchema, input));
    revalidatePath("/purchases", "layout");
    revalidatePath("/suppliers", "layout");
    return { ok: true, message: res.outstanding > 0 ? "Payment recorded." : "Payment recorded — purchase fully paid." };
  });
}

/* -------------------------------- Suppliers ------------------------------- */
export async function saveSupplierAction(input: Record<string, unknown> & { id?: string }): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const ctx = await authorize("suppliers:manage");
    const data = parseInput(supplierSchema, input);
    const s = input.id ? await updateSupplier(ctx, parseInput(idSchema(), input.id), data) : await createSupplier(ctx, data);
    revalidatePath("/suppliers", "layout");
    revalidatePath("/purchases/new");
    return { ok: true, message: input.id ? "Supplier updated." : "Supplier added.", data: { id: s.id } };
  });
}

export async function deleteSupplierAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("suppliers:manage");
    await deleteSupplier(ctx, parseInput(idSchema(), id));
    revalidatePath("/suppliers", "layout");
    return { ok: true, message: "Supplier deleted." };
  });
}
