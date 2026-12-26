import { z } from "zod";
import { PAYMENT_METHODS } from "@/types/domain";
import { dateKey, id, integer, money, optionalDateKey, optionalEmail, optionalMoney, optionalPhone, optionalText, requiredText } from "@/lib/validation";

const discount = z
  .object({ type: z.enum(["amount", "percent"]), value: z.coerce.number().min(0).max(100_000_000) })
  .nullable()
  .transform((d) => (d && d.value > 0 ? { type: d.type, value: d.type === "amount" ? Math.round(d.value * 100) : Math.min(d.value, 100) } : null));

export const saleSchema = z
  .object({
    lines: z
      .array(z.object({ medicineId: id("Medicine"), unit: z.enum(["unit", "pack"]), quantity: integer("Quantity", { min: 1, max: 100_000 }) }))
      .min(1, "The cart is empty.")
      .max(200, "Too many lines in one sale."),
    discount,
    paymentMethod: z.enum(PAYMENT_METHODS),
    paymentReference: optionalText(80),
    amountReceived: money("Amount received"),
    payInFull: z.boolean(),
    customer: z.union([z.object({ id: id("Customer") }), z.object({ name: requiredText("Customer name", 120), phone: optionalPhone() }), z.null()]),
  })
  .superRefine((v, ctx) => {
    if (v.paymentMethod !== "cash" && !v.paymentReference) {
      ctx.addIssue({ code: "custom", path: ["paymentReference"], message: "Enter the transaction / approval reference." });
    }
  });

export const supplierSchema = z.object({
  name: requiredText("Contact name", 120),
  companyName: optionalText(160),
  phone: optionalPhone(),
  email: optionalEmail(),
  address: optionalText(300),
});

export const purchaseSchema = z.object({
  supplierId: id("Supplier"),
  supplierInvoice: optionalText(60),
  purchaseDate: dateKey("Purchase date"),
  lines: z
    .array(
      z.object({
        medicineId: id("Medicine"),
        batchNumber: requiredText("Batch number", 40),
        unit: z.enum(["unit", "pack"]),
        quantity: integer("Quantity", { min: 1, max: 10_000_000 }),
        unitCost: money("Cost"),
        mfgDate: optionalDateKey("Manufacturing date"),
        expiryDate: dateKey("Expiry date"),
      }),
    )
    .min(1, "Add at least one medicine.")
    .max(300),
  discount: optionalMoney("Discount"),
  paidAmount: optionalMoney("Paid amount"),
  paymentMethod: z.enum(PAYMENT_METHODS),
  notes: optionalText(500),
});

export const purchasePaymentSchema = z.object({
  purchaseId: id("Purchase"),
  amount: money("Amount"),
  method: z.enum(PAYMENT_METHODS),
  note: optionalText(200),
});
