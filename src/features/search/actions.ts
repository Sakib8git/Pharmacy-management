"use server";

import { authorize } from "@/server/auth/current-user";
import { todayKey } from "@/lib/dates";

export interface QuickMedicineResult {
  id: string;
  name: string;
  detail: string;
  stock: number;
  unitType: string;
}

/** Top-bar search: medicines by name / generic / brand / barcode. */
export async function quickSearchMedicines(term: string): Promise<QuickMedicineResult[]> {
  if (typeof term !== "string" || term.trim().length < 2) return [];
  const ctx = await authorize("medicines:view");
  const res = await ctx.repos.medicines.search({
    branchId: ctx.branchId,
    today: todayKey(),
    search: term.slice(0, 100),
    page: 1,
    pageSize: 8,
    sort: "name",
  });
  return res.items.map((m) => ({
    id: m.id,
    name: [m.name, m.strength].filter(Boolean).join(" "),
    detail: [m.genericName, m.dosageForm, m.brandName].filter(Boolean).join(" · "),
    stock: m.stock,
    unitType: m.unitType,
  }));
}
