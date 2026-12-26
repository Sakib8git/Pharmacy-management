"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize } from "@/server/auth/current-user";
import { parseInput, runAction } from "@/server/actions";
import { collectDue, createCustomer, createExpense, deleteCustomer, deleteExpense, updateCustomer, updateExpense } from "@/server/services/customer.service";
import { dateKey, id, money, optionalPhone, optionalText, requiredText } from "@/lib/validation";
import type { ActionResult } from "@/lib/errors";
import { PAYMENT_METHODS } from "@/types/domain";
import { todayKey } from "@/lib/dates";

const customerSchema = z.object({
  name: requiredText("Name", 120),
  phone: optionalPhone(),
  address: optionalText(300),
});

const dueSchema = z.object({
  customerId: id("Customer"),
  amount: money("Amount"),
  method: z.enum(PAYMENT_METHODS),
  reference: optionalText(80),
});

const expenseSchema = z.object({
  category: requiredText("Category", 60),
  amount: money("Amount").refine((v) => v > 0, "Amount must be greater than zero."),
  date: dateKey("Date").refine((d) => d <= todayKey(), "Date cannot be in the future."),
  description: optionalText(300),
});

export async function saveCustomerAction(input: Record<string, unknown> & { id?: string }): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const ctx = await authorize("customers:manage");
    const data = parseInput(customerSchema, input);
    const c = input.id ? await updateCustomer(ctx, parseInput(id(), input.id), data) : await createCustomer(ctx, data);
    revalidatePath("/customers", "layout");
    return { ok: true, message: input.id ? "Customer updated." : "Customer added.", data: { id: c.id } };
  });
}

export async function deleteCustomerAction(customerId: string): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("customers:manage");
    await deleteCustomer(ctx, parseInput(id(), customerId));
    revalidatePath("/customers", "layout");
    return { ok: true, message: "Customer deleted." };
  });
}

export async function collectDueAction(input: Record<string, unknown>): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("customers:manage");
    const res = await collectDue(ctx, parseInput(dueSchema, input));
    revalidatePath("/", "layout");
    return { ok: true, message: res.outstanding > 0 ? "Payment collected." : "Payment collected — all dues cleared." };
  });
}

export async function saveExpenseAction(input: Record<string, unknown> & { id?: string }): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("expenses:manage");
    const data = parseInput(expenseSchema, input);
    if (input.id) await updateExpense(ctx, parseInput(id(), input.id), data);
    else await createExpense(ctx, data);
    revalidatePath("/expenses");
    revalidatePath("/reports");
    return { ok: true, message: input.id ? "Expense updated." : "Expense added." };
  });
}

export async function deleteExpenseAction(expenseId: string): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("expenses:manage");
    await deleteExpense(ctx, parseInput(id(), expenseId));
    revalidatePath("/expenses");
    return { ok: true, message: "Expense deleted." };
  });
}
