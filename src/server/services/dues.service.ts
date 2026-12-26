import type { ServiceContext } from "@/server/auth/current-user";
import type { Repositories } from "@/server/repositories/types";
import { daysUntil, isoToDateKey, todayKey } from "@/lib/dates";
import type { Sale } from "@/types/domain";

export interface CustomerDue {
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  isLoyal: boolean;
  totalDue: number;
  invoices: Pick<Sale, "id" | "invoiceNumber" | "createdAt" | "total" | "paidAmount" | "dueAmount">[];
  oldestDueAt: string;
  /** Days since the oldest unpaid invoice. */
  oldestDays: number;
  lastPaymentAt: string | null;
}

/** Everyone who owes money, largest balance first (computed from unpaid invoices). */
export async function getDueOverview(ctx: ServiceContext) {
  const today = todayKey();
  const sales = await ctx.repos.sales.listWithDue();
  const map = new Map<string, CustomerDue>();
  for (const s of sales) {
    if (!s.customerId) continue; // dues always belong to a customer
    let entry = map.get(s.customerId);
    if (!entry) {
      entry = {
        customerId: s.customerId,
        customerName: s.customerName ?? "Customer",
        customerPhone: s.customerPhone,
        isLoyal: false,
        totalDue: 0,
        invoices: [],
        oldestDueAt: s.createdAt,
        oldestDays: -daysUntil(isoToDateKey(s.createdAt), today),
        lastPaymentAt: null,
      };
      map.set(s.customerId, entry);
    }
    entry.totalDue += s.dueAmount;
    entry.invoices.push({ id: s.id, invoiceNumber: s.invoiceNumber, createdAt: s.createdAt, total: s.total, paidAmount: s.paidAmount, dueAmount: s.dueAmount });
  }
  // Current names / loyalty and the latest payment for each debtor.
  for (const entry of map.values()) {
    const customer = await ctx.repos.customers.findById(entry.customerId);
    if (customer) {
      entry.customerName = customer.name;
      entry.customerPhone = customer.phone;
      entry.isLoyal = customer.isLoyal;
    }
    const payments = await ctx.repos.payments.listByCustomer(entry.customerId);
    entry.lastPaymentAt = payments[0]?.createdAt ?? null;
  }
  const customers = [...map.values()].sort((a, b) => b.totalDue - a.totalDue);
  return {
    customers,
    totalDue: customers.reduce((s, c) => s + c.totalDue, 0),
    invoiceCount: customers.reduce((s, c) => s + c.invoices.length, 0),
    overThirtyDays: customers.filter((c) => c.oldestDays > 30).length,
  };
}

/** Number of customers who owe money (sidebar badge). */
export async function countDebtors(repos: Repositories) {
  const sales = await repos.sales.listWithDue();
  return new Set(sales.filter((s) => s.customerId).map((s) => s.customerId)).size;
}
