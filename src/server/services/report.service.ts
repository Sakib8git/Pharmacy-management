import { addDays, addMonths, addWeeks, addYears, format, parseISO, startOfMonth, startOfWeek, startOfYear } from "date-fns";
import type { ServiceContext } from "@/server/auth/current-user";
import type { ExportColumn } from "@/server/export/table";
import { addDaysKey, dayEndISO, dayStartISO, daysUntil, isoToDateKey, toDateKey, todayKey } from "@/lib/dates";
import { AppError } from "@/lib/errors";

/*
 * Reports are computed from stored transactions for a date range. Each report
 * returns a format-neutral table (money in paisa) that the page renders and the
 * CSV / Excel / PDF exporters consume unchanged.
 */

export const REPORT_DEFS = {
  sales: { label: "Sales report", description: "Invoices, discounts, VAT, net sales and profit per period.", range: true, grouping: true },
  profit: { label: "Profit & loss", description: "Revenue, cost of goods, gross profit, expenses and net profit.", range: true, grouping: true },
  products: { label: "Medicine sales", description: "Quantity, revenue and profit per medicine.", range: true, grouping: false },
  purchases: { label: "Purchase report", description: "Purchases with paid and outstanding amounts.", range: true, grouping: false },
  stock: { label: "Stock report", description: "Current stock and value per medicine (not date based).", range: false, grouping: false },
  expiry: { label: "Expiry report", description: "Expired and expiring (90 days) batches with value at cost.", range: false, grouping: false },
  suppliers: { label: "Supplier report", description: "Purchases and payments per supplier.", range: true, grouping: false },
  customers: { label: "Customer report", description: "Sales and outstanding dues per customer.", range: true, grouping: false },
  expenses: { label: "Expense report", description: "Expenses with a per-category breakdown.", range: true, grouping: false },
} as const;

export type ReportType = keyof typeof REPORT_DEFS;
export const REPORT_TYPES = Object.keys(REPORT_DEFS) as ReportType[];
export const GROUPINGS = ["day", "week", "month", "year"] as const;
export type Grouping = (typeof GROUPINGS)[number];

export interface ReportResult {
  type: ReportType;
  title: string;
  subtitle: string;
  columns: ExportColumn[];
  rows: Record<string, string | number | null>[];
  summary: { label: string; value: number; kind: "money" | "number" | "percent" }[];
  chart?: { label: string; value: number }[];
  chartLabel?: string;
}

export interface ReportQuery {
  type: ReportType;
  from: string;
  to: string;
  grouping: Grouping;
}

const MAX_PERIODS = 400;

function periodKey(dateKey: string, g: Grouping): string {
  const d = parseISO(dateKey);
  if (g === "day") return dateKey;
  if (g === "week") return toDateKey(startOfWeek(d, { weekStartsOn: 6 })); // weeks start on Saturday in Bangladesh
  if (g === "month") return format(d, "yyyy-MM");
  return format(d, "yyyy");
}

function periodLabel(key: string, g: Grouping): string {
  if (g === "day") return format(parseISO(key), "EEE, d MMM yyyy");
  if (g === "week") return `Week of ${format(parseISO(key), "d MMM yyyy")}`;
  if (g === "month") return format(parseISO(`${key}-01`), "MMMM yyyy");
  return key;
}

/** Every period in the range, so empty periods show as zero rows. */
function periodsBetween(from: string, to: string, g: Grouping): string[] {
  const keys: string[] = [];
  const end = parseISO(to);
  let cursor = g === "day" ? parseISO(from) : g === "week" ? startOfWeek(parseISO(from), { weekStartsOn: 6 }) : g === "month" ? startOfMonth(parseISO(from)) : startOfYear(parseISO(from));
  const step = g === "day" ? (d: Date) => addDays(d, 1) : g === "week" ? (d: Date) => addWeeks(d, 1) : g === "month" ? (d: Date) => addMonths(d, 1) : (d: Date) => addYears(d, 1);
  while (cursor <= end) {
    keys.push(periodKey(toDateKey(cursor), g));
    if (keys.length > MAX_PERIODS) throw new AppError("That range has too many periods. Choose a larger grouping (week, month or year).");
    cursor = step(cursor);
  }
  return keys;
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);

export async function buildReport(ctx: ServiceContext, q: ReportQuery): Promise<ReportResult> {
  if (q.from > q.to) throw new AppError("The start date must be before the end date.");
  const r = ctx.repos;
  const def = REPORT_DEFS[q.type];
  const range = { fromISO: dayStartISO(q.from), toISO: dayEndISO(q.to) };
  const subtitle = def.range ? `${q.from} to ${q.to}${def.grouping ? ` · grouped by ${q.grouping}` : ""}` : `As of ${todayKey()}`;
  const base = { type: q.type, title: def.label, subtitle };

  switch (q.type) {
    case "sales": {
      const sales = await r.sales.listInRange(range);
      const buckets = new Map(periodsBetween(q.from, q.to, q.grouping).map((k) => [k, { invoices: 0, gross: 0, discounts: 0, vat: 0, net: 0, cost: 0, profit: 0, due: 0 }]));
      for (const s of sales) {
        const b = buckets.get(periodKey(isoToDateKey(s.createdAt), q.grouping));
        if (!b) continue;
        b.invoices += 1;
        b.gross += s.subtotal;
        b.discounts += s.itemDiscount + s.discount;
        b.vat += s.vatAmount;
        b.net += s.total;
        b.cost += s.totalCost;
        b.profit += s.profit;
        b.due += s.dueAmount;
      }
      const rows = [...buckets].map(([k, b]) => ({ period: periodLabel(k, q.grouping), ...b }));
      const sum = (f: keyof (typeof rows)[number]) => rows.reduce((s, x) => s + (x[f] as number), 0);
      return {
        ...base,
        columns: [
          { key: "period", label: "Period" },
          { key: "invoices", label: "Invoices", type: "number" },
          { key: "gross", label: "Gross sales", type: "money" },
          { key: "discounts", label: "Discounts", type: "money" },
          { key: "vat", label: "VAT", type: "money" },
          { key: "net", label: "Net sales", type: "money" },
          { key: "cost", label: "Cost of goods", type: "money" },
          { key: "profit", label: "Gross profit", type: "money" },
          { key: "due", label: "Due", type: "money" },
        ],
        rows,
        summary: [
          { label: "Invoices", value: sum("invoices"), kind: "number" },
          { label: "Net sales", value: sum("net"), kind: "money" },
          { label: "Gross profit", value: sum("profit"), kind: "money" },
          { label: "Average sale", value: sum("invoices") ? Math.round(sum("net") / sum("invoices")) : 0, kind: "money" },
          { label: "Discounts given", value: sum("discounts"), kind: "money" },
          { label: "Outstanding due", value: sum("due"), kind: "money" },
        ],
        chart: rows.map((x) => ({ label: x.period, value: x.net })),
        chartLabel: "Net sales",
      };
    }

    case "profit": {
      const [sales, expenses] = await Promise.all([r.sales.listInRange(range), r.expenses.listByDate(q.from, q.to)]);
      const buckets = new Map(periodsBetween(q.from, q.to, q.grouping).map((k) => [k, { revenue: 0, cogs: 0, gross: 0, expenses: 0, net: 0 }]));
      for (const s of sales) {
        const b = buckets.get(periodKey(isoToDateKey(s.createdAt), q.grouping));
        if (!b) continue;
        b.revenue += s.total - s.vatAmount;
        b.cogs += s.totalCost;
        b.gross += s.profit;
      }
      for (const e of expenses) {
        const b = buckets.get(periodKey(e.date, q.grouping));
        if (b) b.expenses += e.amount;
      }
      const rows = [...buckets].map(([k, b]) => ({ period: periodLabel(k, q.grouping), ...b, net: b.gross - b.expenses, margin: pct(b.gross - b.expenses, b.revenue) }));
      const sum = (f: "revenue" | "cogs" | "gross" | "expenses" | "net") => rows.reduce((s, x) => s + x[f], 0);
      return {
        ...base,
        columns: [
          { key: "period", label: "Period" },
          { key: "revenue", label: "Revenue (ex VAT)", type: "money" },
          { key: "cogs", label: "Cost of goods", type: "money" },
          { key: "gross", label: "Gross profit", type: "money" },
          { key: "expenses", label: "Expenses", type: "money" },
          { key: "net", label: "Net profit", type: "money" },
          { key: "margin", label: "Net margin %", type: "number" },
        ],
        rows,
        summary: [
          { label: "Revenue (ex VAT)", value: sum("revenue"), kind: "money" },
          { label: "Gross profit", value: sum("gross"), kind: "money" },
          { label: "Expenses", value: sum("expenses"), kind: "money" },
          { label: "Net profit", value: sum("net"), kind: "money" },
          { label: "Gross margin", value: pct(sum("gross"), sum("revenue")), kind: "percent" },
          { label: "Net margin", value: pct(sum("net"), sum("revenue")), kind: "percent" },
        ],
        chart: rows.map((x) => ({ label: x.period, value: x.net })),
        chartLabel: "Net profit",
      };
    }

    case "products": {
      const items = await r.sales.itemsInRange(range);
      const map = new Map<string, { medicine: string; quantity: number; revenue: number; cost: number; invoices: Set<string> }>();
      for (const i of items) {
        const m = map.get(i.medicineId) ?? { medicine: i.medicineName, quantity: 0, revenue: 0, cost: 0, invoices: new Set<string>() };
        m.quantity += i.quantity;
        m.revenue += i.lineTotal;
        m.cost += i.unitCost * i.quantity;
        m.invoices.add(i.saleId);
        map.set(i.medicineId, m);
      }
      const rows = [...map.values()]
        .map((m) => ({ medicine: m.medicine, invoices: m.invoices.size, quantity: m.quantity, revenue: m.revenue, cost: m.cost, profit: m.revenue - m.cost, margin: pct(m.revenue - m.cost, m.revenue) }))
        .sort((a, b) => b.revenue - a.revenue);
      const sum = (f: "quantity" | "revenue" | "profit") => rows.reduce((s, x) => s + x[f], 0);
      return {
        ...base,
        columns: [
          { key: "medicine", label: "Medicine" },
          { key: "invoices", label: "Invoices", type: "number" },
          { key: "quantity", label: "Units sold", type: "number" },
          { key: "revenue", label: "Revenue", type: "money" },
          { key: "cost", label: "Cost", type: "money" },
          { key: "profit", label: "Profit", type: "money" },
          { key: "margin", label: "Margin %", type: "number" },
        ],
        rows,
        summary: [
          { label: "Medicines sold", value: rows.length, kind: "number" },
          { label: "Units sold", value: sum("quantity"), kind: "number" },
          { label: "Revenue (before cart discount)", value: sum("revenue"), kind: "money" },
          { label: "Profit (before cart discount)", value: sum("profit"), kind: "money" },
        ],
        chart: rows.slice(0, 12).map((x) => ({ label: x.medicine, value: x.revenue })),
        chartLabel: "Revenue — top 12",
      };
    }

    case "purchases": {
      const purchases = await r.purchases.listByDate(q.from, q.to);
      const rows = purchases.map((p) => ({ number: p.purchaseNumber, date: p.purchaseDate, supplier: p.supplierName, invoice: p.supplierInvoice, items: p.itemCount, total: p.total, paid: p.paidAmount, due: p.total - p.paidAmount, status: p.paymentStatus }));
      const sum = (f: "total" | "paid" | "due") => rows.reduce((s, x) => s + x[f], 0);
      return {
        ...base,
        columns: [
          { key: "number", label: "Purchase" },
          { key: "date", label: "Date", type: "date" },
          { key: "supplier", label: "Supplier" },
          { key: "invoice", label: "Supplier invoice" },
          { key: "items", label: "Lines", type: "number" },
          { key: "total", label: "Total", type: "money" },
          { key: "paid", label: "Paid", type: "money" },
          { key: "due", label: "Outstanding", type: "money" },
          { key: "status", label: "Status" },
        ],
        rows,
        summary: [
          { label: "Purchases", value: rows.length, kind: "number" },
          { label: "Total purchased", value: sum("total"), kind: "money" },
          { label: "Paid", value: sum("paid"), kind: "money" },
          { label: "Outstanding", value: sum("due"), kind: "money" },
        ],
      };
    }

    case "stock": {
      const today = todayKey();
      const [medicines, live] = await Promise.all([
        r.medicines.listAllWithStock(ctx.branchId, today),
        r.batches.listWithMedicine({ branchId: ctx.branchId, inStockOnly: true, expiryAfter: today }),
      ]);
      const cost = new Map<string, number>();
      for (const b of live) cost.set(b.medicineId, (cost.get(b.medicineId) ?? 0) + b.quantity * b.purchasePrice);
      const rows = medicines.map((m) => ({
        medicine: [m.name, m.strength].filter(Boolean).join(" "),
        category: m.categoryName,
        stock: m.stock,
        unit: m.unitType,
        expired: m.expiredStock,
        min: m.minStock,
        costValue: cost.get(m.id) ?? 0,
        retailValue: m.stock * m.sellingPrice,
        status: m.stock === 0 ? "Out of stock" : m.stock <= m.minStock ? "Low stock" : "In stock",
      }));
      const sum = (f: "stock" | "costValue" | "retailValue") => rows.reduce((s, x) => s + x[f], 0);
      return {
        ...base,
        columns: [
          { key: "medicine", label: "Medicine" },
          { key: "category", label: "Category" },
          { key: "stock", label: "Sellable", type: "number" },
          { key: "unit", label: "Unit" },
          { key: "expired", label: "Expired on shelf", type: "number" },
          { key: "min", label: "Min level", type: "number" },
          { key: "costValue", label: "Value (cost)", type: "money" },
          { key: "retailValue", label: "Value (retail)", type: "money" },
          { key: "status", label: "Status" },
        ],
        rows,
        summary: [
          { label: "Products", value: rows.length, kind: "number" },
          { label: "Sellable units", value: sum("stock"), kind: "number" },
          { label: "Stock value (cost)", value: sum("costValue"), kind: "money" },
          { label: "Stock value (retail)", value: sum("retailValue"), kind: "money" },
          { label: "Low stock items", value: rows.filter((x) => x.status === "Low stock").length, kind: "number" },
          { label: "Out of stock items", value: rows.filter((x) => x.status === "Out of stock").length, kind: "number" },
        ],
      };
    }

    case "expiry": {
      const today = todayKey();
      const batches = await r.batches.listWithMedicine({ branchId: ctx.branchId, inStockOnly: true, expiryOnOrBefore: addDaysKey(today, 90) });
      const rows = batches.map((b) => {
        const days = daysUntil(b.expiryDate, today);
        return {
          medicine: [b.medicineName, b.strength].filter(Boolean).join(" "),
          batch: b.batchNumber,
          quantity: b.quantity,
          expiry: b.expiryDate,
          days,
          value: b.quantity * b.purchasePrice,
          status: days <= 0 ? "Expired" : days <= 30 ? "≤ 30 days" : days <= 60 ? "31–60 days" : "61–90 days",
        };
      });
      const valueOf = (pred: (d: number) => boolean) => rows.filter((x) => pred(x.days)).reduce((s, x) => s + x.value, 0);
      return {
        ...base,
        columns: [
          { key: "medicine", label: "Medicine" },
          { key: "batch", label: "Batch" },
          { key: "quantity", label: "Quantity", type: "number" },
          { key: "expiry", label: "Expiry", type: "date" },
          { key: "days", label: "Days left", type: "number" },
          { key: "value", label: "Value (cost)", type: "money" },
          { key: "status", label: "Status" },
        ],
        rows,
        summary: [
          { label: "Batches at risk", value: rows.length, kind: "number" },
          { label: "Expired value", value: valueOf((d) => d <= 0), kind: "money" },
          { label: "Expiring ≤ 30 days", value: valueOf((d) => d > 0 && d <= 30), kind: "money" },
          { label: "Expiring 31–90 days", value: valueOf((d) => d > 30), kind: "money" },
        ],
      };
    }

    case "suppliers": {
      const [suppliers, purchases] = await Promise.all([r.suppliers.listWithTotals(), r.purchases.listByDate(q.from, q.to)]);
      const inRange = new Map<string, { count: number; total: number; paid: number }>();
      for (const p of purchases) {
        const x = inRange.get(p.supplierId) ?? { count: 0, total: 0, paid: 0 };
        x.count += 1;
        x.total += p.total;
        x.paid += p.paidAmount;
        inRange.set(p.supplierId, x);
      }
      const rows = suppliers.map((s) => {
        const x = inRange.get(s.id) ?? { count: 0, total: 0, paid: 0 };
        return { supplier: s.companyName ?? s.name, contact: s.phone, purchases: x.count, amount: x.total, paid: x.paid, outstanding: s.outstanding };
      });
      const sum = (f: "amount" | "paid" | "outstanding") => rows.reduce((s, x) => s + x[f], 0);
      return {
        ...base,
        columns: [
          { key: "supplier", label: "Supplier" },
          { key: "contact", label: "Phone" },
          { key: "purchases", label: "Purchases (range)", type: "number" },
          { key: "amount", label: "Amount (range)", type: "money" },
          { key: "paid", label: "Paid on these", type: "money" },
          { key: "outstanding", label: "Total outstanding", type: "money" },
        ],
        rows,
        summary: [
          { label: "Suppliers", value: rows.length, kind: "number" },
          { label: "Purchased in range", value: sum("amount"), kind: "money" },
          { label: "Total outstanding", value: sum("outstanding"), kind: "money" },
        ],
      };
    }

    case "customers": {
      const [customers, sales] = await Promise.all([r.customers.listWithTotals(), r.sales.listInRange(range)]);
      const inRange = new Map<string, { count: number; total: number }>();
      for (const s of sales) {
        if (!s.customerId) continue;
        const x = inRange.get(s.customerId) ?? { count: 0, total: 0 };
        x.count += 1;
        x.total += s.total;
        inRange.set(s.customerId, x);
      }
      const walkIn = sales.filter((s) => !s.customerId);
      const rows = customers
        .map((c) => {
          const x = inRange.get(c.id) ?? { count: 0, total: 0 };
          return { customer: c.name, phone: c.phone, sales: x.count, amount: x.total, lifetime: c.totalPurchases, due: c.outstanding };
        })
        .sort((a, b) => b.amount - a.amount);
      const sum = (f: "amount" | "due") => rows.reduce((s, x) => s + x[f], 0);
      return {
        ...base,
        columns: [
          { key: "customer", label: "Customer" },
          { key: "phone", label: "Phone" },
          { key: "sales", label: "Sales (range)", type: "number" },
          { key: "amount", label: "Amount (range)", type: "money" },
          { key: "lifetime", label: "Lifetime purchases", type: "money" },
          { key: "due", label: "Outstanding due", type: "money" },
        ],
        rows,
        summary: [
          { label: "Registered customers", value: rows.length, kind: "number" },
          { label: "Customer sales (range)", value: sum("amount"), kind: "money" },
          { label: "Walk-in sales (range)", value: walkIn.reduce((s, x) => s + x.total, 0), kind: "money" },
          { label: "Total outstanding due", value: sum("due"), kind: "money" },
        ],
      };
    }

    case "expenses": {
      const expenses = await r.expenses.listByDate(q.from, q.to);
      const byCategory = new Map<string, number>();
      for (const e of expenses) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
      const total = expenses.reduce((s, e) => s + e.amount, 0);
      return {
        ...base,
        columns: [
          { key: "date", label: "Date", type: "date" },
          { key: "category", label: "Category" },
          { key: "description", label: "Description" },
          { key: "amount", label: "Amount", type: "money" },
        ],
        rows: expenses.map((e) => ({ date: e.date, category: e.category, description: e.description, amount: e.amount })),
        summary: [
          { label: "Total expenses", value: total, kind: "money" },
          ...[...byCategory].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value, kind: "money" as const })),
        ],
        chart: [...byCategory].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })),
        chartLabel: "By category",
      };
    }
  }
}
