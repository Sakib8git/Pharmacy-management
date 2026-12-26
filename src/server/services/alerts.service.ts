import type { Repositories } from "@/server/repositories/types";
import { addDaysKey, todayKey } from "@/lib/dates";
import type { BatchWithMedicine, MedicineWithStock } from "@/types/domain";

export interface StockAlerts {
  lowStock: MedicineWithStock[];
  outOfStock: MedicineWithStock[];
  expiringSoon: BatchWithMedicine[];
  expired: BatchWithMedicine[];
}

/** Live stock & expiry alerts computed from batch data. */
export async function getStockAlerts(repos: Repositories, branchId: string, expiryAlertDays: number): Promise<StockAlerts> {
  const today = todayKey();
  const [medicines, expiringSoon, expired] = await Promise.all([
    repos.medicines.listAllWithStock(branchId, today),
    repos.batches.listWithMedicine({ branchId, inStockOnly: true, expiryAfter: today, expiryOnOrBefore: addDaysKey(today, expiryAlertDays) }),
    repos.batches.listWithMedicine({ branchId, inStockOnly: true, expiryOnOrBefore: today }),
  ]);
  return {
    lowStock: medicines.filter((m) => m.stock > 0 && m.stock <= m.minStock),
    outOfStock: medicines.filter((m) => m.stock === 0),
    expiringSoon,
    expired,
  };
}

export interface AlertSummary {
  lowStock: number;
  outOfStock: number;
  expiringSoon: number;
  expired: number;
  items: { id: string; kind: "out" | "low" | "expired" | "expiring"; title: string; detail: string; href: string }[];
}

export async function getAlertSummary(repos: Repositories, branchId: string, expiryAlertDays: number): Promise<AlertSummary> {
  const a = await getStockAlerts(repos, branchId, expiryAlertDays);
  const items: AlertSummary["items"] = [
    ...a.expired.slice(0, 4).map((b) => ({
      id: `exp-${b.id}`,
      kind: "expired" as const,
      title: `${b.medicineName} expired`,
      detail: `Batch ${b.batchNumber} · ${b.quantity} ${b.unitType} on shelf`,
      href: "/expiry?tab=expired",
    })),
    ...a.outOfStock.slice(0, 4).map((m) => ({
      id: `out-${m.id}`,
      kind: "out" as const,
      title: `${m.name} is out of stock`,
      detail: m.genericName ?? "Reorder required",
      href: `/medicines/${m.id}`,
    })),
    ...a.lowStock.slice(0, 4).map((m) => ({
      id: `low-${m.id}`,
      kind: "low" as const,
      title: `${m.name} is running low`,
      detail: `${m.stock} ${m.unitType} left (min ${m.minStock})`,
      href: `/medicines/${m.id}`,
    })),
    ...a.expiringSoon.slice(0, 4).map((b) => ({
      id: `soon-${b.id}`,
      kind: "expiring" as const,
      title: `${b.medicineName} expires soon`,
      detail: `Batch ${b.batchNumber} · ${b.expiryDate}`,
      href: "/expiry",
    })),
  ];
  return {
    lowStock: a.lowStock.length,
    outOfStock: a.outOfStock.length,
    expiringSoon: a.expiringSoon.length,
    expired: a.expired.length,
    items,
  };
}
