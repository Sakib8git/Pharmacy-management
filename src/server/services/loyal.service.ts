import type { ServiceContext } from "@/server/auth/current-user";
import type { Repositories } from "@/server/repositories/types";
import { AppError, conflict, notFound } from "@/lib/errors";
import { addDaysKey, daysUntil, todayKey } from "@/lib/dates";
import type { Customer, RegularMedicine, RegularMedicineWithCustomer, User } from "@/types/domain";
import { logActivity } from "./activity";

/** Items running out within this many days appear in "Refill due". */
export const REFILL_ALERT_DAYS = 7;

export type RefillStatus = "overdue" | "today" | "soon" | "ok";

export interface RefillInfo {
  /** Date key when the current supply runs out. */
  runsOutOn: string;
  /** Negative when already finished. */
  daysLeft: number;
  status: RefillStatus;
  /** 0–1 share of the supply that is left (for progress bars). */
  remaining: number;
}

export function refillInfo(item: Pick<RegularMedicine, "lastDispensedAt" | "daysSupply">, today = todayKey()): RefillInfo {
  const runsOutOn = addDaysKey(item.lastDispensedAt, item.daysSupply);
  const daysLeft = daysUntil(runsOutOn, today);
  const status: RefillStatus = daysLeft < 0 ? "overdue" : daysLeft === 0 ? "today" : daysLeft <= REFILL_ALERT_DAYS ? "soon" : "ok";
  const remaining = item.daysSupply > 0 ? Math.min(Math.max(daysLeft / item.daysSupply, 0), 1) : 0;
  return { runsOutOn, daysLeft, status, remaining };
}

/* -------------------------------- Customers ------------------------------- */
export async function makeLoyal(ctx: ServiceContext, input: { customerId: string } | { name: string; phone: string | null; address: string | null }): Promise<Customer> {
  return ctx.repos.transaction(async (r) => {
    let customer: Customer | null;
    if ("customerId" in input) {
      customer = await r.customers.findById(input.customerId);
      if (!customer) throw notFound("Customer");
    } else {
      const phone = input.phone?.trim() || null;
      customer = phone ? await r.customers.findByPhone(phone) : null;
      if (!customer) customer = await r.customers.create({ name: input.name.trim(), phone, address: input.address });
    }
    if (!customer.isLoyal) {
      await r.customers.setLoyal(customer.id, true);
      await logActivity(r, ctx.user, "customer.updated", "customer", customer.id, `${customer.name} added to loyal customers`);
    }
    return { ...customer, isLoyal: true };
  });
}

export async function removeLoyal(ctx: ServiceContext, customerId: string) {
  const customer = await ctx.repos.customers.findById(customerId);
  if (!customer) throw notFound("Customer");
  await ctx.repos.transaction(async (r) => {
    await r.customers.setLoyal(customerId, false);
    await logActivity(r, ctx.user, "customer.updated", "customer", customerId, `${customer.name} removed from loyal customers (history kept)`);
  });
}

/* ---------------------------- Regular medicines ---------------------------- */
export interface RegularMedicineInput {
  medicineId: string;
  dosePerDay: number | null;
  daysSupply: number;
  lastDispensedAt: string;
  notes: string | null;
}

export async function addRegularMedicine(ctx: ServiceContext, customerId: string, input: RegularMedicineInput) {
  if (input.lastDispensedAt > todayKey()) throw new AppError("The last given date cannot be in the future.", "VALIDATION", { lastDispensedAt: "Cannot be in the future." });
  return ctx.repos.transaction(async (r) => {
    const customer = await r.customers.findById(customerId);
    if (!customer) throw notFound("Customer");
    if (!customer.isLoyal) throw new AppError(`${customer.name} is not a loyal customer.`);
    const medicine = await r.medicines.findById(input.medicineId);
    if (!medicine) throw notFound("Medicine");
    if (await r.regularMedicines.findActive(customerId, medicine.id)) throw conflict(`${medicine.name} is already in ${customer.name}'s regular medicines.`);
    const item = await r.regularMedicines.create({
      customerId,
      medicineId: medicine.id,
      medicineName: [medicine.name, medicine.strength].filter(Boolean).join(" "),
      dosePerDay: input.dosePerDay,
      daysSupply: input.daysSupply,
      lastDispensedAt: input.lastDispensedAt,
      notes: input.notes,
      isActive: true,
    });
    await logActivity(r, ctx.user, "customer.updated", "customer", customerId, `Regular medicine added for ${customer.name}: ${item.medicineName}`);
    return item;
  });
}

export async function updateRegularMedicine(ctx: ServiceContext, id: string, input: Omit<RegularMedicineInput, "medicineId">) {
  if (input.lastDispensedAt > todayKey()) throw new AppError("The last given date cannot be in the future.", "VALIDATION", { lastDispensedAt: "Cannot be in the future." });
  const item = await ctx.repos.regularMedicines.findById(id);
  if (!item) throw notFound("Regular medicine");
  return ctx.repos.transaction((r) => r.regularMedicines.update(id, input));
}

/** Records that the medicine was given today (or on `date`) for `daysSupply` days. */
export async function recordRefill(ctx: ServiceContext, id: string, input: { date: string; daysSupply: number }) {
  if (input.date > todayKey()) throw new AppError("The refill date cannot be in the future.", "VALIDATION", { date: "Cannot be in the future." });
  const item = await ctx.repos.regularMedicines.findById(id);
  if (!item) throw notFound("Regular medicine");
  return ctx.repos.transaction(async (r) => {
    const updated = await r.regularMedicines.update(id, { lastDispensedAt: input.date, daysSupply: input.daysSupply });
    await logActivity(r, ctx.user, "customer.updated", "customer", item.customerId, `Refill recorded: ${item.medicineName} for ${input.daysSupply} days`);
    return updated;
  });
}

export async function deleteRegularMedicine(ctx: ServiceContext, id: string) {
  const item = await ctx.repos.regularMedicines.findById(id);
  if (!item) throw notFound("Regular medicine");
  await ctx.repos.transaction(async (r) => {
    await r.regularMedicines.delete(id);
    await logActivity(r, ctx.user, "customer.updated", "customer", item.customerId, `Regular medicine removed: ${item.medicineName}`);
  });
}

/**
 * Called inside the sale transaction: when a loyal customer buys one of their
 * regular medicines, the countdown restarts from today. If a daily dose is
 * set, the new days of supply = quantity bought ÷ daily dose.
 */
export async function applySaleToRegularMedicines(r: Repositories, user: Pick<User, "id" | "name">, customer: Customer, bought: Map<string, number>, today = todayKey()) {
  if (!customer.isLoyal) return;
  for (const [medicineId, quantity] of bought) {
    const item = await r.regularMedicines.findActive(customer.id, medicineId);
    if (!item) continue;
    const daysSupply = item.dosePerDay && item.dosePerDay > 0 ? Math.max(1, Math.floor(quantity / item.dosePerDay)) : item.daysSupply;
    await r.regularMedicines.update(item.id, { lastDispensedAt: today, daysSupply });
    await logActivity(r, user, "customer.updated", "customer", customer.id, `Refill via sale: ${item.medicineName} (${quantity} units, ${daysSupply} days)`);
  }
}

/* --------------------------------- Queries -------------------------------- */
export type RegularWithRefill = RegularMedicineWithCustomer & RefillInfo;

export async function getLoyalOverview(ctx: ServiceContext) {
  const today = todayKey();
  const [customers, items] = await Promise.all([ctx.repos.customers.listLoyal(), ctx.repos.regularMedicines.listActiveWithCustomer()]);
  const withInfo: RegularWithRefill[] = items.map((i) => ({ ...i, ...refillInfo(i, today) }));
  const due = withInfo.filter((i) => i.status !== "ok").sort((a, b) => a.daysLeft - b.daysLeft);
  const byCustomer = new Map<string, RegularWithRefill[]>();
  for (const i of withInfo) byCustomer.set(i.customerId, [...(byCustomer.get(i.customerId) ?? []), i]);
  return {
    today,
    due,
    customers: customers.map((c) => {
      const list = (byCustomer.get(c.id) ?? []).sort((a, b) => a.daysLeft - b.daysLeft);
      return { customer: c, items: list, next: list[0] ?? null };
    }),
  };
}

export async function countRefillsDue(repos: Repositories) {
  const today = todayKey();
  return (await repos.regularMedicines.listActiveWithCustomer()).filter((i) => refillInfo(i, today).status !== "ok").length;
}

export async function getLoyalCustomer(ctx: ServiceContext, customerId: string) {
  const customer = await ctx.repos.customers.findWithTotals(customerId);
  if (!customer) return null;
  const today = todayKey();
  const items = (await ctx.repos.regularMedicines.listByCustomer(customerId)).map((i) => ({ ...i, ...refillInfo(i, today) }));
  return { customer, items: items.sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.daysLeft - b.daysLeft), today };
}
