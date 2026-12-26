import type { ServiceContext } from "@/server/auth/current-user";
import { AppError, notFound } from "@/lib/errors";
import { dayEndISO, dayStartISO, todayKey } from "@/lib/dates";
import type { Customer, PaymentMethod } from "@/types/domain";
import { logActivity } from "./activity";
import { applySaleToRegularMedicines } from "./loyal.service";
import { nextDocumentNumber } from "./numbering";
import { allocateFefo, computeTotals, percentOf, pricePortion, type CartDiscount, type PricedPortion } from "./pricing";
import { getSettings } from "./settings.service";

export interface SaleLineInput {
  medicineId: string;
  unit: "unit" | "pack";
  quantity: number;
}

export interface CompleteSaleInput {
  lines: SaleLineInput[];
  discount: CartDiscount | null;
  paymentMethod: PaymentMethod;
  paymentReference: string | null;
  /** Money handed over by the customer (paisa). */
  amountReceived: number;
  /** Settle the full total now. Cash still requires amountReceived ≥ total (change is returned). */
  payInFull: boolean;
  customer: { id: string } | { name: string; phone: string | null } | null;
}

/**
 * Completes a sale atomically:
 *  1. validates every line and the available (non-expired) stock,
 *  2. allocates batches first-expiry-first-out,
 *  3. prices everything server-side (client prices are never trusted),
 *  4. saves the sale, its lines and the payment, decrements each batch
 *     with a conditional update and records stock movements,
 *  5. assigns the next sequential invoice number.
 * Any failure rolls the whole sale back.
 */
export async function completeSale(ctx: ServiceContext, input: CompleteSaleInput) {
  if (input.lines.length === 0) throw new AppError("The cart is empty.");
  const settings = await getSettings(ctx.repos, ctx.branchId);
  const today = todayKey();

  return ctx.repos.transaction(async (r) => {
    // Customer (optional). A new customer with an existing phone reuses that record.
    let customer: Customer | null = null;
    if (input.customer && "id" in input.customer) {
      customer = await r.customers.findById(input.customer.id);
      if (!customer) throw new AppError("The selected customer no longer exists.", "NOT_FOUND");
    } else if (input.customer) {
      const phone = input.customer.phone?.trim() || null;
      customer = (phone && (await r.customers.findByPhone(phone))) || null;
      if (!customer) {
        customer = await r.customers.create({ name: input.customer.name.trim(), phone, address: null });
        await logActivity(r, ctx.user, "customer.created", "customer", customer.id, `Customer ${customer.name} added at POS`);
      }
    }

    // Allocate stock and price each portion. Lines are processed in order; batches are
    // re-read after each allocation so two lines of the same medicine never double-count.
    const portions: (PricedPortion & { medicineId: string; medicineName: string; batchId: string; batchNumber: string; expiryDate: string; balanceAfter: number })[] = [];
    const bought = new Map<string, number>();
    for (const line of input.lines) {
      const medicine = await r.medicines.findById(line.medicineId);
      if (!medicine || !medicine.isActive) throw new AppError("A product in the cart is no longer available.", "NOT_FOUND");
      if (line.unit === "pack" && (!medicine.packUnit || medicine.packSize <= 1)) {
        throw new AppError(`${medicine.name} is not sold by pack.`);
      }
      const baseQty = line.unit === "pack" ? line.quantity * medicine.packSize : line.quantity;
      bought.set(medicine.id, (bought.get(medicine.id) ?? 0) + baseQty);
      const sellable = await r.batches.listSellable(medicine.id, ctx.branchId, today);
      const allocation = allocateFefo(sellable, baseQty);
      if (!allocation) {
        const available = sellable.reduce((s, b) => s + b.quantity, 0);
        throw new AppError(
          `Not enough stock for ${medicine.name}: requested ${baseQty} ${medicine.unitType}, only ${available} available (expired batches are excluded).`,
          "STOCK",
        );
      }
      // Item discount is rounded once per cart line (exactly as the POS preview does),
      // then spread across the FEFO batch portions so totals match to the paisa.
      const lineDiscount = percentOf(baseQty * medicine.sellingPrice, medicine.discountPercent);
      let discountLeft = lineDiscount;
      for (const [idx, a] of allocation.entries()) {
        const updated = await r.batches.decrement(a.batch.id, a.quantity);
        if (!updated) throw new AppError(`Stock for ${medicine.name} changed during checkout. Please try again.`, "STOCK");
        const portionDiscount = idx === allocation.length - 1 ? discountLeft : Math.round((lineDiscount * a.quantity) / baseQty);
        discountLeft -= portionDiscount;
        const base = pricePortion({ quantity: a.quantity, unitPrice: medicine.sellingPrice, unitCost: a.batch.purchasePrice, discountPercent: 0 });
        portions.push({
          ...base,
          discountPercent: medicine.discountPercent,
          discount: portionDiscount,
          lineTotal: base.gross - portionDiscount,
          medicineId: medicine.id,
          medicineName: [medicine.name, medicine.strength].filter(Boolean).join(" "),
          batchId: a.batch.id,
          batchNumber: a.batch.batchNumber,
          expiryDate: a.batch.expiryDate,
          balanceAfter: updated.quantity,
        });
      }
    }

    const totals = computeTotals(portions, input.discount, settings.vatPercent);
    if (input.amountReceived < 0) throw new AppError("Amount received cannot be negative.");
    if (input.paymentMethod === "cash" && input.payInFull && input.amountReceived < totals.total) {
      throw new AppError("Cash received is less than the total.", "VALIDATION", { amountReceived: "Less than the total." });
    }
    if (input.paymentMethod !== "cash" && !input.payInFull && input.amountReceived > totals.total) {
      throw new AppError("Card and mobile payments cannot exceed the total.", "VALIDATION", { amountReceived: "Must not exceed the total." });
    }
    const paid = input.payInFull ? totals.total : Math.min(input.amountReceived, totals.total);
    const change = input.paymentMethod === "cash" ? Math.max(input.amountReceived - totals.total, 0) : 0;
    const due = totals.total - paid;
    if (due > 0 && !customer) {
      throw new AppError("Partial payment needs a customer so the due can be tracked. Select or add a customer.", "VALIDATION", {
        amountReceived: "Not enough for a walk-in sale.",
      });
    }

    const now = new Date();
    const sale = await r.sales.create(
      {
        branchId: ctx.branchId,
        invoiceNumber: await nextDocumentNumber(r, "invoice", settings.invoicePrefix, now),
        customerId: customer?.id ?? null,
        customerName: customer?.name ?? null,
        customerPhone: customer?.phone ?? null,
        subtotal: totals.subtotal,
        itemDiscount: totals.itemDiscount,
        discount: totals.discount,
        vatPercent: settings.vatPercent,
        vatAmount: totals.vatAmount,
        total: totals.total,
        paidAmount: paid,
        dueAmount: due,
        changeAmount: change,
        paymentMethod: input.paymentMethod,
        paymentReference: input.paymentReference,
        totalCost: totals.totalCost,
        profit: totals.profit,
        status: "completed",
        userId: ctx.user.id,
        userName: ctx.user.name,
      },
      portions.map((p) => ({
        medicineId: p.medicineId,
        batchId: p.batchId,
        medicineName: p.medicineName,
        batchNumber: p.batchNumber,
        expiryDate: p.expiryDate,
        quantity: p.quantity,
        unitPrice: p.unitPrice,
        unitCost: p.unitCost,
        discount: p.discount,
        lineTotal: p.lineTotal,
      })),
    );

    for (const p of portions) {
      await r.movements.create({
        branchId: ctx.branchId,
        medicineId: p.medicineId,
        batchId: p.batchId,
        type: "sale",
        quantity: -p.quantity,
        balanceAfter: p.balanceAfter,
        reason: `Sale ${sale.invoiceNumber}`,
        refType: "sale",
        refId: sale.id,
        userId: ctx.user.id,
        userName: ctx.user.name,
      });
    }
    if (paid > 0) {
      await r.payments.create({
        saleId: sale.id,
        customerId: customer?.id ?? null,
        type: "sale",
        amount: paid,
        method: input.paymentMethod,
        reference: input.paymentReference,
        userId: ctx.user.id,
      });
    }
    if (customer) await applySaleToRegularMedicines(r, ctx.user, customer, bought);
    await logActivity(r, ctx.user, "sale.completed", "sale", sale.id, `Sale ${sale.invoiceNumber} completed (${portions.length} line${portions.length > 1 ? "s" : ""})`);
    return sale;
  });
}

export async function getSaleDetail(ctx: ServiceContext, id: string) {
  const sale = await ctx.repos.sales.findById(id);
  if (!sale || sale.branchId !== ctx.branchId) return null;
  const items = await ctx.repos.sales.items(id);
  return { sale, items };
}

export async function listSales(
  ctx: ServiceContext,
  q: { page: number; pageSize: number; search?: string; paymentMethod?: string; from?: string; to?: string; customerId?: string },
) {
  return ctx.repos.sales.list({
    page: q.page,
    pageSize: q.pageSize,
    search: q.search,
    paymentMethod: q.paymentMethod,
    customerId: q.customerId,
    fromISO: q.from ? dayStartISO(q.from) : undefined,
    toISO: q.to ? dayEndISO(q.to) : undefined,
  });
}

/** Totals for the sales matching a date range (for the sales history header). */
export async function salesSummary(ctx: ServiceContext, from?: string, to?: string) {
  const sales = await ctx.repos.sales.listInRange({ fromISO: from ? dayStartISO(from) : undefined, toISO: to ? dayEndISO(to) : undefined });
  return sales.reduce(
    (s, x) => ({ count: s.count + 1, total: s.total + x.total, profit: s.profit + x.profit, due: s.due + x.dueAmount }),
    { count: 0, total: 0, profit: 0, due: 0 },
  );
}

export async function requireSale(ctx: ServiceContext, id: string) {
  const detail = await getSaleDetail(ctx, id);
  if (!detail) throw notFound("Sale");
  return detail;
}
