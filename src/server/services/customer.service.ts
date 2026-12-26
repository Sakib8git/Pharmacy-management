import type { ServiceContext } from "@/server/auth/current-user";
import type { CustomerInput, ExpenseInput } from "@/server/repositories/types";
import { AppError, conflict, notFound } from "@/lib/errors";
import type { PaymentMethod } from "@/types/domain";
import { logActivity } from "./activity";

/* -------------------------------- Customers ------------------------------- */
async function assertPhoneFree(ctx: ServiceContext, phone: string | null, exceptId?: string) {
  if (!phone) return;
  const existing = await ctx.repos.customers.findByPhone(phone);
  if (existing && existing.id !== exceptId) {
    throw new AppError(`This phone number belongs to ${existing.name}.`, "CONFLICT", { phone: "Already used by another customer." });
  }
}

export async function createCustomer(ctx: ServiceContext, input: CustomerInput) {
  await assertPhoneFree(ctx, input.phone);
  return ctx.repos.transaction(async (r) => {
    const c = await r.customers.create(input);
    await logActivity(r, ctx.user, "customer.created", "customer", c.id, `Added customer ${c.name}`);
    return c;
  });
}

export async function updateCustomer(ctx: ServiceContext, id: string, input: CustomerInput) {
  if (!(await ctx.repos.customers.findById(id))) throw notFound("Customer");
  await assertPhoneFree(ctx, input.phone, id);
  return ctx.repos.transaction(async (r) => {
    const c = await r.customers.update(id, input);
    await logActivity(r, ctx.user, "customer.updated", "customer", id, `Updated customer ${c.name}`);
    return c;
  });
}

/** Customers with sales are kept so purchase history and dues remain traceable. */
export async function deleteCustomer(ctx: ServiceContext, id: string) {
  const c = await ctx.repos.customers.findById(id);
  if (!c) throw notFound("Customer");
  const n = await ctx.repos.sales.countByCustomer(id);
  if (n > 0) throw conflict(`${c.name} has ${n} sale${n > 1 ? "s" : ""} on record and cannot be deleted.`);
  await ctx.repos.transaction(async (r) => {
    await r.customers.delete(id);
    await logActivity(r, ctx.user, "customer.deleted", "customer", id, `Deleted customer ${c.name}`);
  });
}

export async function getCustomerDetail(ctx: ServiceContext, id: string) {
  const customer = await ctx.repos.customers.findWithTotals(id);
  if (!customer) return null;
  const [sales, payments, dueSales] = await Promise.all([
    ctx.repos.sales.list({ customerId: id, page: 1, pageSize: 50 }),
    ctx.repos.payments.listByCustomer(id),
    ctx.repos.sales.listDueByCustomer(id),
  ]);
  return { customer, sales: sales.items, saleTotal: sales.total, payments, dueSales };
}

/**
 * Collects a customer's due. The amount is applied to the oldest unpaid
 * sales first; every affected sale's paid/due figures are updated in the
 * same transaction as the payment record.
 */
export async function collectDue(ctx: ServiceContext, input: { customerId: string; amount: number; method: PaymentMethod; reference: string | null }) {
  if (input.amount <= 0) throw new AppError("Enter an amount greater than zero.", "VALIDATION", { amount: "Must be greater than zero." });
  return ctx.repos.transaction(async (r) => {
    const customer = await r.customers.findById(input.customerId);
    if (!customer) throw notFound("Customer");
    const dueSales = await r.sales.listDueByCustomer(customer.id);
    const outstanding = dueSales.reduce((s, x) => s + x.dueAmount, 0);
    if (outstanding <= 0) throw new AppError(`${customer.name} has no outstanding due.`);
    if (input.amount > outstanding) throw new AppError("Amount is more than the outstanding due.", "VALIDATION", { amount: "Exceeds the outstanding due." });

    let remaining = input.amount;
    const settled: string[] = [];
    for (const sale of dueSales) {
      if (remaining <= 0) break;
      const pay = Math.min(remaining, sale.dueAmount);
      await r.sales.updateDue(sale.id, sale.paidAmount + pay, sale.dueAmount - pay);
      remaining -= pay;
      settled.push(sale.invoiceNumber);
    }
    await r.payments.create({ saleId: null, customerId: customer.id, type: "due_collection", amount: input.amount, method: input.method, reference: input.reference, userId: ctx.user.id });
    await logActivity(r, ctx.user, "customer.due_collected", "customer", customer.id, `Collected due from ${customer.name} (${settled.join(", ")})`);
    return { outstanding: outstanding - input.amount, settled };
  });
}

/* -------------------------------- Expenses -------------------------------- */
export async function createExpense(ctx: ServiceContext, input: ExpenseInput) {
  return ctx.repos.transaction(async (r) => {
    const e = await r.expenses.create({ ...input, branchId: ctx.branchId, userId: ctx.user.id });
    await logActivity(r, ctx.user, "expense.created", "expense", e.id, `Expense added: ${e.category}`);
    return e;
  });
}

export async function updateExpense(ctx: ServiceContext, id: string, input: ExpenseInput) {
  const existing = await ctx.repos.expenses.findById(id);
  if (!existing || existing.branchId !== ctx.branchId) throw notFound("Expense");
  return ctx.repos.transaction(async (r) => {
    const e = await r.expenses.update(id, input);
    await logActivity(r, ctx.user, "expense.updated", "expense", id, `Expense updated: ${e.category}`);
    return e;
  });
}

export async function deleteExpense(ctx: ServiceContext, id: string) {
  const existing = await ctx.repos.expenses.findById(id);
  if (!existing || existing.branchId !== ctx.branchId) throw notFound("Expense");
  await ctx.repos.transaction(async (r) => {
    await r.expenses.delete(id);
    await logActivity(r, ctx.user, "expense.deleted", "expense", id, `Expense deleted: ${existing.category}`);
  });
}
