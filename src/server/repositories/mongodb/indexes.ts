import type { Db, IndexDescription } from "mongodb";
import { COLLECTIONS as C } from "./util";

/** Mirrors every index in src/server/db/schema.ts. Safe to run repeatedly (createIndexes is idempotent). */
export const INDEXES: Record<string, IndexDescription[]> = {
  [C.users]: [{ key: { email: 1 }, name: "users_email_unique", unique: true }],
  [C.categories]: [{ key: { name: 1 }, name: "categories_name_unique", unique: true }],
  [C.medicines]: [
    // Nullable unique: several medicines may have no barcode (SQLite allows multiple NULLs).
    { key: { barcode: 1 }, name: "medicines_barcode_unique", unique: true, partialFilterExpression: { barcode: { $type: "string" } } },
    { key: { name: 1 }, name: "medicines_name_idx" },
    { key: { categoryId: 1 }, name: "medicines_category_idx" },
  ],
  [C.batches]: [
    { key: { medicineId: 1, branchId: 1, batchNumber: 1 }, name: "batches_medicine_branch_number_unique", unique: true },
    { key: { expiryDate: 1 }, name: "batches_expiry_idx" },
  ],
  [C.movements]: [
    { key: { medicineId: 1 }, name: "movements_medicine_idx" },
    { key: { createdAt: 1 }, name: "movements_created_idx" },
  ],
  [C.purchases]: [
    { key: { purchaseNumber: 1 }, name: "purchases_number_unique", unique: true },
    { key: { purchaseDate: 1 }, name: "purchases_date_idx" },
    { key: { supplierId: 1 }, name: "purchases_supplier_idx" },
  ],
  [C.purchaseItems]: [{ key: { purchaseId: 1 }, name: "purchase_items_purchase_idx" }],
  [C.supplierPayments]: [{ key: { supplierId: 1 }, name: "supplier_payments_supplier_idx" }],
  [C.customers]: [{ key: { phone: 1 }, name: "customers_phone_unique", unique: true, partialFilterExpression: { phone: { $type: "string" } } }],
  [C.regularMedicines]: [
    { key: { customerId: 1 }, name: "regular_medicines_customer_idx" },
    { key: { medicineId: 1 }, name: "regular_medicines_medicine_idx" },
  ],
  [C.sales]: [
    { key: { invoiceNumber: 1 }, name: "sales_invoice_unique", unique: true },
    { key: { createdAt: 1 }, name: "sales_created_idx" },
    { key: { customerId: 1 }, name: "sales_customer_idx" },
  ],
  [C.saleItems]: [
    { key: { saleId: 1 }, name: "sale_items_sale_idx" },
    { key: { medicineId: 1 }, name: "sale_items_medicine_idx" },
  ],
  [C.payments]: [{ key: { customerId: 1 }, name: "payments_customer_idx" }],
  [C.expenses]: [{ key: { date: 1 }, name: "expenses_date_idx" }],
  [C.activity]: [{ key: { createdAt: 1 }, name: "activity_created_idx" }],
};

/** Creates all collections and indexes. Must run outside any transaction. */
export async function ensureIndexes(db: Db) {
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const name of Object.values(C)) {
    if (!existing.has(name)) await db.createCollection(name).catch((err: { codeName?: string }) => {
      if (err?.codeName !== "NamespaceExists") throw err;
    });
  }
  for (const [collection, specs] of Object.entries(INDEXES)) {
    await db.collection(collection).createIndexes(specs);
  }
}
