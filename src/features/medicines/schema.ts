import { z } from "zod";
import { integer, money, optionalDateKey, optionalMoney, optionalText, percent, requiredText } from "@/lib/validation";

export const medicineSchema = z
  .object({
    name: requiredText("Medicine name", 120),
    genericName: optionalText(160),
    brandName: optionalText(80),
    manufacturer: optionalText(160),
    categoryId: optionalText(64),
    strength: optionalText(60),
    dosageForm: optionalText(40),
    description: optionalText(2000),
    unitType: requiredText("Unit type", 30),
    packUnit: optionalText(30),
    packSize: integer("Pack size", { min: 1, max: 10000 }),
    purchasePrice: money("Purchase price"),
    sellingPrice: money("Selling price"),
    discountPercent: percent("Discount"),
    minStock: integer("Minimum stock", { min: 0, max: 1_000_000 }),
    barcode: optionalText(64).refine((v) => v === null || /^[A-Za-z0-9-]+$/.test(v), "Barcode may only contain letters, numbers and dashes."),
  })
  .superRefine((v, ctx) => {
    if (v.sellingPrice <= 0) ctx.addIssue({ code: "custom", path: ["sellingPrice"], message: "Selling price must be greater than zero." });
    if (!v.packUnit && v.packSize > 1) ctx.addIssue({ code: "custom", path: ["packUnit"], message: "Choose a pack unit, or set pack size to 1." });
  });

export type MedicineInput = z.output<typeof medicineSchema>;

/** Optional opening stock when creating a medicine. */
export const initialBatchSchema = z
  .object({
    batchNumber: optionalText(40),
    batchQuantity: z.preprocess((v) => (v === "" || v === undefined ? undefined : v), z.coerce.number().int("Quantity must be a whole number.").min(1, "Quantity must be at least 1.").max(10_000_000).optional()),
    batchMfgDate: optionalDateKey("Manufacturing date"),
    batchExpiryDate: optionalDateKey("Expiry date"),
    batchCost: optionalMoney("Batch cost"),
  })
  .superRefine((v, ctx) => {
    const any = v.batchNumber || v.batchQuantity || v.batchExpiryDate;
    if (!any) return;
    if (!v.batchNumber) ctx.addIssue({ code: "custom", path: ["batchNumber"], message: "Batch number is required for opening stock." });
    if (!v.batchQuantity) ctx.addIssue({ code: "custom", path: ["batchQuantity"], message: "Quantity is required for opening stock." });
    if (!v.batchExpiryDate) ctx.addIssue({ code: "custom", path: ["batchExpiryDate"], message: "Expiry date is required for opening stock." });
    if (v.batchMfgDate && v.batchExpiryDate && v.batchMfgDate >= v.batchExpiryDate)
      ctx.addIssue({ code: "custom", path: ["batchExpiryDate"], message: "Expiry must be after the manufacturing date." });
  });

export type InitialBatchInput = z.output<typeof initialBatchSchema>;

export const categorySchema = z.object({
  name: requiredText("Category name", 80),
  description: optionalText(300),
});
