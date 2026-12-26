import { format, startOfMonth, subDays, subMonths } from "date-fns";
import type { Repositories } from "@/server/repositories/types";
import { addDaysKey, dayEndISO, dayStartISO, isoToDateKey, toDateKey, todayKey } from "@/lib/dates";
import type { ActivityLog, BatchWithMedicine, MedicineWithStock, Sale } from "@/types/domain";

export interface DashboardData {
  stats: {
    totalProducts: number;
    totalMedicines: number;
    availableUnits: number;
    stockValue: number;
    lowStock: number;
    outOfStock: number;
    expiringSoon: number;
    expired: number;
    expiredValue: number;
    todaySales: number;
    todaySaleCount: number;
    yesterdaySales: number;
    monthSales: number;
    lastMonthSamePeriod: number;
    todayProfit: number;
    monthProfit: number;
    monthPurchases: number;
    totalPurchases: number;
    outstandingDue: number;
  };
  daily: { date: string; revenue: number; profit: number; count: number }[];
  monthly: { month: string; label: string; revenue: number; profit: number }[];
  topSelling: { medicineId: string; name: string; quantity: number; revenue: number }[];
  recentSales: Sale[];
  recentActivity: ActivityLog[];
  lowStockItems: MedicineWithStock[];
  expiryItems: BatchWithMedicine[];
  expiryAlertDays: number;
}

/** All figures are computed from stored transactions — nothing is hardcoded. */
export async function getDashboardData(repos: Repositories, branchId: string, expiryAlertDays: number): Promise<DashboardData> {
  const now = new Date();
  const today = todayKey();
  const monthStartKey = toDateKey(startOfMonth(now));
  const twelveMonthsStartKey = toDateKey(startOfMonth(subMonths(now, 11)));
  const thirtyDaysStartKey = toDateKey(subDays(now, 29));
  const lastMonthStartKey = toDateKey(startOfMonth(subMonths(now, 1)));
  const lastMonthSameDayKey = toDateKey(subMonths(now, 1));

  const [medicines, expiring, expired, sales, items30, recentActivity, purchasesMonth, purchasesAll] = await Promise.all([
    repos.medicines.listAllWithStock(branchId, today),
    repos.batches.listWithMedicine({ branchId, inStockOnly: true, expiryAfter: today, expiryOnOrBefore: addDaysKey(today, expiryAlertDays) }),
    repos.batches.listWithMedicine({ branchId, inStockOnly: true, expiryOnOrBefore: today }),
    repos.sales.listInRange({ fromISO: dayStartISO(twelveMonthsStartKey), toISO: dayEndISO(today) }),
    repos.sales.itemsInRange({ fromISO: dayStartISO(thirtyDaysStartKey), toISO: dayEndISO(today) }),
    repos.activity.recent(8),
    repos.purchases.listByDate(monthStartKey, today),
    repos.purchases.listByDate("0000-01-01", today),
  ]);
  const stockBatches = await repos.batches.listWithMedicine({ branchId, inStockOnly: true, expiryAfter: today });

  // Daily buckets for the last 30 days (including empty days).
  const daily = new Map<string, { date: string; revenue: number; profit: number; count: number }>();
  for (let i = 29; i >= 0; i--) {
    const key = toDateKey(subDays(now, i));
    daily.set(key, { date: key, revenue: 0, profit: 0, count: 0 });
  }
  const monthly = new Map<string, { month: string; label: string; revenue: number; profit: number }>();
  for (let i = 11; i >= 0; i--) {
    const d = startOfMonth(subMonths(now, i));
    const key = format(d, "yyyy-MM");
    monthly.set(key, { month: key, label: format(d, "MMM yy"), revenue: 0, profit: 0 });
  }

  const yesterday = toDateKey(subDays(now, 1));
  let todaySales = 0,
    todayCount = 0,
    todayProfit = 0,
    yesterdaySales = 0,
    monthSales = 0,
    monthProfit = 0,
    lastMonthSame = 0,
    outstandingDue = 0;

  for (const s of sales) {
    const key = isoToDateKey(s.createdAt);
    const d = daily.get(key);
    if (d) {
      d.revenue += s.total;
      d.profit += s.profit;
      d.count += 1;
    }
    const m = monthly.get(key.slice(0, 7));
    if (m) {
      m.revenue += s.total;
      m.profit += s.profit;
    }
    if (key === today) {
      todaySales += s.total;
      todayCount += 1;
      todayProfit += s.profit;
    }
    if (key === yesterday) yesterdaySales += s.total;
    if (key >= monthStartKey) {
      monthSales += s.total;
      monthProfit += s.profit;
    }
    if (key >= lastMonthStartKey && key <= lastMonthSameDayKey) lastMonthSame += s.total;
    outstandingDue += s.dueAmount;
  }

  const top = new Map<string, { medicineId: string; name: string; quantity: number; revenue: number }>();
  for (const it of items30) {
    const t = top.get(it.medicineId) ?? { medicineId: it.medicineId, name: it.medicineName, quantity: 0, revenue: 0 };
    t.quantity += it.quantity;
    t.revenue += it.lineTotal;
    top.set(it.medicineId, t);
  }

  const recent = await repos.sales.list({ page: 1, pageSize: 6 });

  return {
    stats: {
      totalProducts: medicines.length,
      totalMedicines: medicines.filter((m) => m.dosageForm !== "Device").length,
      availableUnits: medicines.reduce((s, m) => s + m.stock, 0),
      stockValue: stockBatches.reduce((s, b) => s + b.quantity * b.purchasePrice, 0),
      lowStock: medicines.filter((m) => m.stock > 0 && m.stock <= m.minStock).length,
      outOfStock: medicines.filter((m) => m.stock === 0).length,
      expiringSoon: expiring.length,
      expired: expired.length,
      expiredValue: expired.reduce((s, b) => s + b.quantity * b.purchasePrice, 0),
      todaySales,
      todaySaleCount: todayCount,
      yesterdaySales,
      monthSales,
      lastMonthSamePeriod: lastMonthSame,
      todayProfit,
      monthProfit,
      monthPurchases: purchasesMonth.reduce((s, p) => s + p.total, 0),
      totalPurchases: purchasesAll.reduce((s, p) => s + p.total, 0),
      outstandingDue,
    },
    daily: [...daily.values()],
    monthly: [...monthly.values()],
    topSelling: [...top.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 6),
    recentSales: recent.items,
    recentActivity,
    lowStockItems: medicines
      .filter((m) => m.stock <= m.minStock)
      .sort((a, b) => a.stock / Math.max(a.minStock, 1) - b.stock / Math.max(b.minStock, 1))
      .slice(0, 6),
    expiryItems: [...expired, ...expiring].slice(0, 6),
    expiryAlertDays,
  };
}
