import { z } from "zod";
import { id, integer, optionalDateKey, optionalMoney, optionalText, requiredText } from "@/lib/validation";

export const stockInSchema = z.object({
  medicineId: id("Medicine"),
  batchNumber: requiredText("Batch number", 40),
  quantity: integer("Quantity", { min: 1, max: 10_000_000 }),
  unitCost: optionalMoney("Cost per unit"),
  mfgDate: optionalDateKey("Manufacturing date"),
  expiryDate: optionalDateKey("Expiry date"),
  reason: optionalText(200),
});

export const stockOutSchema = z.object({
  batchId: id("Batch"),
  quantity: integer("Quantity", { min: 1, max: 10_000_000 }),
  reason: requiredText("Reason", 200),
});

export const adjustSchema = z.object({
  batchId: id("Batch"),
  countedQuantity: integer("Counted quantity", { min: 0, max: 10_000_000 }),
  reason: requiredText("Reason", 200),
});
