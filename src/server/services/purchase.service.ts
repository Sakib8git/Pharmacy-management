import type { ServiceContext } from "@/server/auth/current-user";
import type { SupplierInput } from "@/server/repositories/types";
import { AppError, conflict, notFound } from "@/lib/errors";
import { isExpired, todayKey } from "@/lib/dates";
import type { PaymentMethod } from "@/types/domain";
import { logActivity } from "./activity";
import { nextDocumentNumber } from "./numbering";
import { paymentStatusFor } from "./pricing";

export interface PurchaseLineInput {
  medicineId: string;
  batchNumber: string;
  unit: "unit" | "pack";
  quantity: number;
  /** Cost per selected unit (paisa). */
  unitCost: number;
  mfgDate: string | null;
  expiryDate: string;
}

export interface CreatePurchaseInput {
  supplierId: string;
  supplierInvoice: string | null;
  purchaseDate: string;
  lines: PurchaseLineInput[];
  discount: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  notes: string | null;
}

/**
 * Records a supplier purchase atomically: each line increases (or creates) its
 * batch, writes a "purchase" stock movement, and the purchase, its lines and
 * any upfront payment are saved together with a sequential purchase number.
 */
export async function createPurchase(ctx: ServiceContext, input: CreatePurchaseInput) {
  if (input.lines.length === 0) throw new AppError("Add at least one medicine to the purchase.");
  if (input.purchaseDate > todayKey()) throw new AppError("Purchase date cannot be in the future.", "VALIDATION", { purchaseDate: "Cannot be in the future." });

  return ctx.repos.transaction(async (r) => {
    const supplier = await r.suppliers.findById(input.supplierId);
    if (!supplier) throw new AppError("Choose a valid supplier.", "VALIDATION", { supplierId: "Supplier not found." });

    const seen = new Set<string>();
    const prepared = [];
    for (const [i, line] of input.lines.entries()) {
      const row = i + 1;
      const medicine = await r.medicines.findById(line.medicineId);
      if (!medicine || !medicine.isActive) throw new AppError(`Line ${row}: medicine not found.`);
      const key = `${medicine.id}|${line.batchNumber.trim().toLowerCase()}`;
      if (seen.has(key)) throw new AppError(`Line ${row}: ${medicine.name} batch ${line.batchNumber} appears twice. Combine the lines.`);
      seen.add(key);
      if (isExpired(line.expiryDate)) throw new AppError(`Line ${row}: ${medicine.name} batch ${line.batchNumber} is already expired.`);
      if (line.mfgDate && line.mfgDate >= line.expiryDate) throw new AppError(`Line ${row}: expiry must be after the manufacturing date.`);
      if (line.unit === "pack" && (!medicine.packUnit || medicine.packSize <= 1)) throw new AppError(`Line ${row}: ${medicine.name} has no pack unit.`);
      const factor = line.unit === "pack" ? medicine.packSize : 1;
      prepared.push({
        medicine,
        line,
        baseQty: line.quantity * factor,
        // Cost per base unit; rounding to the nearest paisa is negligible (< ৳0.005 per unit).
        baseCost: Math.round(line.unitCost / factor),
        lineTotal: line.quantity * line.unitCost,
      });
    }

    const subtotal = prepared.reduce((s, p) => s + p.lineTotal, 0);
    if (input.discount > subtotal) throw new AppError("Discount cannot exceed the subtotal.", "VALIDATION", { discount: "Too large." });
    const total = subtotal - input.discount;
    if (input.paidAmount > total) throw new AppError("Paid amount cannot exceed the total.", "VALIDATION", { paidAmount: "Cannot exceed the total." });

    const createdAt = new Date().toISOString();
    const purchaseNumber = await nextDocumentNumber(r, "purchase", "PUR");
    const items = [];
    const movements = [];
    for (const p of prepared) {
      const existing = await r.batches.findByNumber(p.medicine.id, ctx.branchId, p.line.batchNumber);
      let batch;
      if (existing) {
        if (existing.expiryDate !== p.line.expiryDate) {
          throw new AppError(
            `${p.medicine.name} batch ${existing.batchNumber} already exists with expiry ${existing.expiryDate}. Check the batch number or expiry date.`,
            "CONFLICT",
          );
        }
        batch = await r.batches.increment(existing.id, p.baseQty, { addToInitial: true });
      } else {
        batch = await r.batches.create({
          medicineId: p.medicine.id,
          branchId: ctx.branchId,
          batchNumber: p.line.batchNumber,
          quantity: p.baseQty,
          initialQuantity: p.baseQty,
          purchasePrice: p.baseCost,
          mfgDate: p.line.mfgDate,
          expiryDate: p.line.expiryDate,
          supplierId: supplier.id,
        });
      }
      // Keep the catalog's default cost in line with the latest purchase.
      if (p.baseCost > 0 && p.baseCost !== p.medicine.purchasePrice) await r.medicines.update(p.medicine.id, { purchasePrice: p.baseCost });
      items.push({
        medicineId: p.medicine.id,
        batchId: batch.id,
        medicineName: [p.medicine.name, p.medicine.strength].filter(Boolean).join(" "),
        batchNumber: batch.batchNumber,
        quantity: p.baseQty,
        unitCost: p.baseCost,
        mfgDate: p.line.mfgDate,
        expiryDate: p.line.expiryDate,
        lineTotal: p.lineTotal,
      });
      movements.push({ medicineId: p.medicine.id, batchId: batch.id, qty: p.baseQty, balance: batch.quantity });
    }

    const purchase = await r.purchases.create(
      {
        branchId: ctx.branchId,
        purchaseNumber,
        supplierId: supplier.id,
        supplierInvoice: input.supplierInvoice,
        purchaseDate: input.purchaseDate,
        subtotal,
        discount: input.discount,
        total,
        paidAmount: input.paidAmount,
        paymentStatus: paymentStatusFor(total, input.paidAmount),
        notes: input.notes,
        userId: ctx.user.id,
        createdAt,
      },
      items,
    );
    for (const m of movements) {
      await r.movements.create({
        branchId: ctx.branchId,
        medicineId: m.medicineId,
        batchId: m.batchId,
        type: "purchase",
        quantity: m.qty,
        balanceAfter: m.balance,
        reason: `Purchase ${purchaseNumber}`,
        refType: "purchase",
        refId: purchase.id,
        userId: ctx.user.id,
        userName: ctx.user.name,
      });
    }
    if (input.paidAmount > 0) {
      await r.supplierPayments.create({
        supplierId: supplier.id,
        purchaseId: purchase.id,
        amount: input.paidAmount,
        method: input.paymentMethod,
        note: "Paid on purchase",
        userId: ctx.user.id,
      });
    }
    await logActivity(r, ctx.user, "purchase.created", "purchase", purchase.id, `Purchase ${purchaseNumber} from ${supplier.companyName ?? supplier.name} (${items.length} lines)`);
    return purchase;
  });
}

export async function recordPurchasePayment(ctx: ServiceContext, input: { purchaseId: string; amount: number; method: PaymentMethod; note: string | null }) {
  return ctx.repos.transaction(async (r) => {
    const purchase = await r.purchases.findById(input.purchaseId);
    if (!purchase || purchase.branchId !== ctx.branchId) throw notFound("Purchase");
    const outstanding = purchase.total - purchase.paidAmount;
    if (outstanding <= 0) throw new AppError("This purchase is already fully paid.");
    if (input.amount <= 0) throw new AppError("Enter an amount greater than zero.", "VALIDATION", { amount: "Must be greater than zero." });
    if (input.amount > outstanding) throw new AppError("Payment exceeds the outstanding amount.", "VALIDATION", { amount: "Exceeds the outstanding amount." });
    const paid = purchase.paidAmount + input.amount;
    await r.purchases.updatePayment(purchase.id, paid, paymentStatusFor(purchase.total, paid));
    await r.supplierPayments.create({ supplierId: purchase.supplierId, purchaseId: purchase.id, amount: input.amount, method: input.method, note: input.note, userId: ctx.user.id });
    await logActivity(r, ctx.user, "purchase.payment", "purchase", purchase.id, `Payment recorded for ${purchase.purchaseNumber}`);
    return { paid, outstanding: purchase.total - paid };
  });
}

export async function getPurchaseDetail(ctx: ServiceContext, id: string) {
  const purchase = await ctx.repos.purchases.findById(id);
  if (!purchase || purchase.branchId !== ctx.branchId) return null;
  const [items, payments] = await Promise.all([ctx.repos.purchases.items(id), ctx.repos.supplierPayments.listBySupplier(purchase.supplierId)]);
  return { purchase, items, payments: payments.filter((p) => p.purchaseId === id) };
}

/* -------------------------------- Suppliers ------------------------------- */
export async function createSupplier(ctx: ServiceContext, input: SupplierInput) {
  return ctx.repos.transaction(async (r) => {
    const s = await r.suppliers.create(input);
    await logActivity(r, ctx.user, "supplier.created", "supplier", s.id, `Added supplier ${s.companyName ?? s.name}`);
    return s;
  });
}

export async function updateSupplier(ctx: ServiceContext, id: string, input: SupplierInput) {
  if (!(await ctx.repos.suppliers.findById(id))) throw notFound("Supplier");
  return ctx.repos.transaction(async (r) => {
    const s = await r.suppliers.update(id, input);
    await logActivity(r, ctx.user, "supplier.updated", "supplier", id, `Updated supplier ${s.companyName ?? s.name}`);
    return s;
  });
}

export async function deleteSupplier(ctx: ServiceContext, id: string) {
  const s = await ctx.repos.suppliers.findById(id);
  if (!s) throw notFound("Supplier");
  const n = await ctx.repos.purchases.countBySupplier(id);
  if (n > 0) throw conflict(`${s.companyName ?? s.name} has ${n} purchase${n > 1 ? "s" : ""} on record and cannot be deleted.`);
  await ctx.repos.transaction(async (r) => {
    await r.suppliers.delete(id);
    await logActivity(r, ctx.user, "supplier.deleted", "supplier", id, `Deleted supplier ${s.companyName ?? s.name}`);
  });
}
