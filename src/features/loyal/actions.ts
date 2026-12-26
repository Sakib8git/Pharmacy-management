"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize } from "@/server/auth/current-user";
import { parseInput, runAction } from "@/server/actions";
import { addRegularMedicine, deleteRegularMedicine, makeLoyal, recordRefill, removeLoyal, updateRegularMedicine } from "@/server/services/loyal.service";
import { dateKey, id, integer, optionalPhone, optionalText, requiredText } from "@/lib/validation";
import type { ActionResult } from "@/lib/errors";

const newLoyalSchema = z.object({ name: requiredText("Name", 120), phone: optionalPhone(), address: optionalText(300) });

const dose = z
  .preprocess((v) => (v === "" || v === undefined || v === null ? undefined : v), z.coerce.number({ error: "Dose must be a number." }).positive("Dose must be greater than zero.").max(1000).optional())
  .transform((v) => v ?? null);

const regularSchema = z.object({
  medicineId: id("Medicine"),
  dosePerDay: dose,
  daysSupply: integer("Days of supply", { min: 1, max: 365 }),
  lastDispensedAt: dateKey("Last given date"),
  notes: optionalText(300),
});

const refillSchema = z.object({ date: dateKey("Date"), daysSupply: integer("Days of supply", { min: 1, max: 365 }) });

function revalidateLoyal() {
  revalidatePath("/loyal", "layout");
  revalidatePath("/customers", "layout");
  revalidatePath("/dashboard");
}

export async function makeLoyalAction(input: { customerId?: string; name?: string; phone?: string; address?: string }): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const ctx = await authorize("customers:manage");
    const customer = input.customerId ? await makeLoyal(ctx, { customerId: parseInput(id("Customer"), input.customerId) }) : await makeLoyal(ctx, parseInput(newLoyalSchema, input));
    revalidateLoyal();
    return { ok: true, message: `${customer.name} is now a loyal customer.`, data: { id: customer.id } };
  });
}

export async function removeLoyalAction(customerId: string): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("customers:manage");
    await removeLoyal(ctx, parseInput(id("Customer"), customerId));
    revalidateLoyal();
    return { ok: true, message: "Removed from loyal customers. Their purchase history is kept." };
  });
}

export async function saveRegularMedicineAction(input: Record<string, unknown> & { id?: string; customerId: string }): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("customers:manage");
    const data = parseInput(regularSchema, input);
    if (input.id) {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { medicineId, ...rest } = data;
      await updateRegularMedicine(ctx, parseInput(id(), input.id), rest);
    } else {
      await addRegularMedicine(ctx, parseInput(id("Customer"), input.customerId), data);
    }
    revalidateLoyal();
    return { ok: true, message: input.id ? "Regular medicine updated." : "Regular medicine added." };
  });
}

export async function recordRefillAction(input: Record<string, unknown> & { id: string }): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("customers:manage");
    const data = parseInput(refillSchema, input);
    await recordRefill(ctx, parseInput(id(), input.id), data);
    revalidateLoyal();
    return { ok: true, message: `Refill recorded — countdown restarted for ${data.daysSupply} days.` };
  });
}

export async function deleteRegularMedicineAction(itemId: string): Promise<ActionResult> {
  return runAction(async () => {
    const ctx = await authorize("customers:manage");
    await deleteRegularMedicine(ctx, parseInput(id(), itemId));
    revalidateLoyal();
    return { ok: true, message: "Regular medicine removed." };
  });
}
