import Papa from "papaparse";
import ExcelJS from "exceljs";
import type { ServiceContext } from "@/server/auth/current-user";
import { initialBatchSchema, medicineSchema } from "@/features/medicines/schema";
import { AppError } from "@/lib/errors";
import { todayKey, toDateKey } from "@/lib/dates";
import { moneyPlain } from "@/lib/money";
import type { ExportTable } from "@/server/export/table";
import { logActivity } from "./activity";

/** Column keys accepted in import files (header row, case-insensitive). */
export const IMPORT_COLUMNS = [
  ["name", "Medicine name (required)"],
  ["generic_name", "Generic name"],
  ["brand_name", "Brand"],
  ["manufacturer", "Manufacturer"],
  ["category", "Category name (created if missing)"],
  ["strength", "e.g. 500mg"],
  ["dosage_form", "Tablet, Capsule, Syrup…"],
  ["unit_type", "Base unit (required): tablet, capsule, bottle…"],
  ["pack_unit", "strip, box… (optional)"],
  ["pack_size", "Units per pack (default 1)"],
  ["purchase_price", "Cost per base unit"],
  ["selling_price", "Price per base unit (required)"],
  ["discount_percent", "0-100"],
  ["min_stock", "Low-stock threshold"],
  ["barcode", "Unique barcode"],
  ["description", "Free text"],
  ["batch_number", "Opening stock batch (optional)"],
  ["quantity", "Opening stock quantity in base units"],
  ["mfg_date", "YYYY-MM-DD"],
  ["expiry_date", "YYYY-MM-DD (required with a batch)"],
] as const;

export const MAX_IMPORT_ROWS = 2000;

export interface ImportError {
  row: number;
  message: string;
}

function normalise(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return toDateKey(v);
  if (typeof v === "object" && v && "result" in v) return normalise((v as { result: unknown }).result);
  if (typeof v === "object" && v && "text" in v) return String((v as { text: unknown }).text);
  return String(v).trim();
}

export async function parseImportFile(file: File): Promise<Record<string, string>[]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) {
    const text = await file.text();
    const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (h) => h.trim().toLowerCase().replace(/\s+/g, "_"),
    });
    if (parsed.errors.length && !parsed.data.length) throw new AppError(`Could not read CSV: ${parsed.errors[0].message}`);
    return parsed.data.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, normalise(v)])));
  }
  if (name.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const ws = wb.worksheets[0];
    if (!ws) throw new AppError("The Excel file has no worksheets.");
    const headers: string[] = [];
    ws.getRow(1).eachCell((c, col) => (headers[col] = normalise(c.value).toLowerCase().replace(/\s+/g, "_")));
    const rows: Record<string, string>[] = [];
    ws.eachRow((row, idx) => {
      if (idx === 1) return;
      const rec: Record<string, string> = {};
      row.eachCell({ includeEmpty: true }, (c, col) => {
        if (headers[col]) rec[headers[col]] = normalise(c.value);
      });
      if (Object.values(rec).some((v) => v !== "")) rows.push(rec);
    });
    return rows;
  }
  throw new AppError("Upload a .csv or .xlsx file.");
}

/** Validates every row first; imports nothing unless the whole file is valid. */
export async function importMedicines(ctx: ServiceContext, rows: Record<string, string>[]): Promise<{ created: number; errors: ImportError[] }> {
  if (rows.length === 0) throw new AppError("The file has no data rows.");
  if (rows.length > MAX_IMPORT_ROWS) throw new AppError(`Import at most ${MAX_IMPORT_ROWS} rows at a time.`);

  const errors: ImportError[] = [];
  const seenBarcodes = new Map<string, number>();
  const prepared: { row: number; medicine: ReturnType<typeof medicineSchema.parse>; batch: ReturnType<typeof initialBatchSchema.parse>; category: string }[] = [];
  const today = todayKey();

  for (const [i, r] of rows.entries()) {
    const rowNo = i + 2; // header is row 1
    const m = medicineSchema.safeParse({
      name: r.name,
      genericName: r.generic_name,
      brandName: r.brand_name,
      manufacturer: r.manufacturer,
      categoryId: "",
      strength: r.strength,
      dosageForm: r.dosage_form,
      description: r.description,
      unitType: r.unit_type,
      packUnit: r.pack_unit,
      packSize: r.pack_size || "1",
      purchasePrice: r.purchase_price || "0",
      sellingPrice: r.selling_price,
      discountPercent: r.discount_percent,
      minStock: r.min_stock || "10",
      barcode: r.barcode,
    });
    const b = initialBatchSchema.safeParse({
      batchNumber: r.batch_number,
      batchQuantity: r.quantity,
      batchMfgDate: r.mfg_date,
      batchExpiryDate: r.expiry_date,
      batchCost: "",
    });
    if (!m.success) {
      errors.push({ row: rowNo, message: m.error.issues.map((x) => x.message).join(" ") });
      continue;
    }
    if (!b.success) {
      errors.push({ row: rowNo, message: b.error.issues.map((x) => x.message).join(" ") });
      continue;
    }
    if (b.data.batchExpiryDate && b.data.batchExpiryDate <= today) {
      errors.push({ row: rowNo, message: "Opening stock is already expired." });
      continue;
    }
    if (m.data.barcode) {
      const dup = seenBarcodes.get(m.data.barcode);
      if (dup) {
        errors.push({ row: rowNo, message: `Barcode ${m.data.barcode} repeats row ${dup}.` });
        continue;
      }
      seenBarcodes.set(m.data.barcode, rowNo);
      const existing = await ctx.repos.medicines.findByBarcode(m.data.barcode);
      if (existing) {
        errors.push({ row: rowNo, message: `Barcode ${m.data.barcode} already belongs to "${existing.name}".` });
        continue;
      }
    }
    prepared.push({ row: rowNo, medicine: m.data, batch: b.data, category: (r.category ?? "").trim() });
  }

  if (errors.length) return { created: 0, errors: errors.slice(0, 50) };

  await ctx.repos.transaction(async (tx) => {
    const categoryCache = new Map<string, string>();
    for (const p of prepared) {
      let categoryId: string | null = null;
      if (p.category) {
        const key = p.category.toLowerCase();
        categoryId = categoryCache.get(key) ?? null;
        if (!categoryId) {
          const c = (await tx.categories.findByName(p.category)) ?? (await tx.categories.create({ name: p.category, description: null }));
          categoryId = c.id;
          categoryCache.set(key, c.id);
        }
      }
      const med = await tx.medicines.create({
        ...p.medicine,
        categoryId,
        packSize: p.medicine.packUnit ? p.medicine.packSize : 1,
        imageKey: null,
        isActive: true,
      });
      if (p.batch.batchNumber && p.batch.batchQuantity && p.batch.batchExpiryDate) {
        const batch = await tx.batches.create({
          medicineId: med.id,
          branchId: ctx.branchId,
          batchNumber: p.batch.batchNumber,
          quantity: p.batch.batchQuantity,
          initialQuantity: p.batch.batchQuantity,
          purchasePrice: p.medicine.purchasePrice,
          mfgDate: p.batch.batchMfgDate,
          expiryDate: p.batch.batchExpiryDate,
          supplierId: null,
        });
        await tx.movements.create({
          branchId: ctx.branchId,
          medicineId: med.id,
          batchId: batch.id,
          type: "initial",
          quantity: batch.quantity,
          balanceAfter: batch.quantity,
          reason: "Opening stock (import)",
          refType: null,
          refId: null,
          userId: ctx.user.id,
          userName: ctx.user.name,
        });
      }
    }
    await logActivity(tx, ctx.user, "medicine.imported", "medicine", null, `Imported ${prepared.length} medicines from file`);
  });
  return { created: prepared.length, errors: [] };
}

export async function medicineExportTable(ctx: ServiceContext): Promise<ExportTable> {
  const today = todayKey();
  const items = await ctx.repos.medicines.listAllWithStock(ctx.branchId, today);
  return {
    title: "Medicine Catalog",
    subtitle: `Exported ${today} · ${items.length} active products`,
    columns: [
      { key: "name", label: "name" },
      { key: "generic_name", label: "generic_name" },
      { key: "brand_name", label: "brand_name" },
      { key: "manufacturer", label: "manufacturer" },
      { key: "category", label: "category" },
      { key: "strength", label: "strength" },
      { key: "dosage_form", label: "dosage_form" },
      { key: "unit_type", label: "unit_type" },
      { key: "pack_unit", label: "pack_unit" },
      { key: "pack_size", label: "pack_size", type: "number" },
      { key: "purchase_price", label: "purchase_price" },
      { key: "selling_price", label: "selling_price" },
      { key: "discount_percent", label: "discount_percent", type: "number" },
      { key: "min_stock", label: "min_stock", type: "number" },
      { key: "barcode", label: "barcode" },
      { key: "stock", label: "current_stock", type: "number" },
      { key: "expired_stock", label: "expired_stock", type: "number" },
      { key: "nearest_expiry", label: "nearest_expiry" },
    ],
    rows: items.map((m) => ({
      name: m.name,
      generic_name: m.genericName,
      brand_name: m.brandName,
      manufacturer: m.manufacturer,
      category: m.categoryName,
      strength: m.strength,
      dosage_form: m.dosageForm,
      unit_type: m.unitType,
      pack_unit: m.packUnit,
      pack_size: m.packSize,
      // Plain decimals so the export can be re-imported unchanged.
      purchase_price: moneyPlain(m.purchasePrice),
      selling_price: moneyPlain(m.sellingPrice),
      discount_percent: m.discountPercent,
      min_stock: m.minStock,
      barcode: m.barcode,
      stock: m.stock,
      expired_stock: m.expiredStock,
      nearest_expiry: m.nearestExpiry,
    })),
  };
}

export function importTemplateTable(): ExportTable {
  return {
    title: "Medicine import template",
    columns: IMPORT_COLUMNS.map(([key]) => ({ key, label: key })),
    rows: [
      {
        name: "Napa",
        generic_name: "Paracetamol",
        brand_name: "Beximco",
        manufacturer: "Beximco Pharmaceuticals Ltd.",
        category: "Analgesics & Antipyretics",
        strength: "500mg",
        dosage_form: "Tablet",
        unit_type: "tablet",
        pack_unit: "strip",
        pack_size: 10,
        purchase_price: "0.95",
        selling_price: "1.20",
        discount_percent: 0,
        min_stock: 100,
        barcode: "",
        description: "",
        batch_number: "BX26A101",
        quantity: 500,
        mfg_date: "2026-06-01",
        expiry_date: "2028-05-31",
      },
    ],
  };
}
