/**
 * Pure pricing + FEFO allocation logic. Used by the sale service and the seed,
 * and safe to unit-test in isolation. All money values are integer paisa.
 */
import type { Batch } from "@/types/domain";

export interface Allocation {
  batch: Batch;
  quantity: number;
}

/**
 * First-Expiry-First-Out allocation across sellable batches.
 * `batches` must already exclude expired/empty batches and be sorted by expiry.
 * Returns null when there is not enough stock.
 */
export function allocateFefo(batches: Batch[], quantity: number): Allocation[] | null {
  const result: Allocation[] = [];
  let remaining = quantity;
  for (const batch of batches) {
    if (remaining <= 0) break;
    if (batch.quantity <= 0) continue;
    const take = Math.min(batch.quantity, remaining);
    result.push({ batch, quantity: take });
    remaining -= take;
  }
  return remaining > 0 ? null : result;
}

export function percentOf(amount: number, percent: number): number {
  return Math.round((amount * percent) / 100);
}

export interface LinePortion {
  quantity: number;
  unitPrice: number;
  unitCost: number;
  discountPercent: number;
}

export interface PricedPortion extends LinePortion {
  gross: number;
  discount: number;
  lineTotal: number;
  cost: number;
}

export function pricePortion(p: LinePortion): PricedPortion {
  const gross = p.quantity * p.unitPrice;
  const discount = percentOf(gross, p.discountPercent);
  return { ...p, gross, discount, lineTotal: gross - discount, cost: p.quantity * p.unitCost };
}

export interface CartDiscount {
  type: "amount" | "percent";
  value: number; // paisa for "amount", percent for "percent"
}

export interface Totals {
  subtotal: number;
  itemDiscount: number;
  discount: number;
  vatAmount: number;
  total: number;
  totalCost: number;
  profit: number;
}

export function computeTotals(portions: PricedPortion[], cartDiscount: CartDiscount | null, vatPercent: number): Totals {
  const subtotal = portions.reduce((s, p) => s + p.gross, 0);
  const itemDiscount = portions.reduce((s, p) => s + p.discount, 0);
  const afterItems = subtotal - itemDiscount;
  let discount = 0;
  if (cartDiscount && cartDiscount.value > 0) {
    discount = cartDiscount.type === "percent" ? percentOf(afterItems, Math.min(cartDiscount.value, 100)) : cartDiscount.value;
  }
  discount = Math.min(Math.max(discount, 0), afterItems);
  const taxable = afterItems - discount;
  const vatAmount = percentOf(taxable, vatPercent);
  const total = taxable + vatAmount;
  const totalCost = portions.reduce((s, p) => s + p.cost, 0);
  return { subtotal, itemDiscount, discount, vatAmount, total, totalCost, profit: total - vatAmount - totalCost };
}

export function paymentStatusFor(total: number, paid: number): "paid" | "partial" | "unpaid" {
  if (paid >= total) return "paid";
  if (paid <= 0) return "unpaid";
  return "partial";
}
