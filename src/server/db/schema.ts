/**
 * SQLite schema (local persistence). Mirrors the domain types in
 * `src/types/domain.ts`. Only the local repository layer imports this file.
 */
import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const id = () => text("id").primaryKey();
const createdAt = () => text("created_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);
const updatedAt = () => text("updated_at").notNull().default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);

export const branches = sqliteTable("branches", {
  id: id(),
  name: text("name").notNull(),
  address: text("address"),
  phone: text("phone"),
  isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
});

export const users = sqliteTable(
  "users",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["admin", "manager", "salesman", "viewer"] }).notNull(),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    branchId: text("branch_id").notNull().references(() => branches.id),
    lastLoginAt: text("last_login_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_unique").on(t.email)],
);

export const categories = sqliteTable(
  "categories",
  {
    id: id(),
    name: text("name").notNull(),
    description: text("description"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("categories_name_unique").on(t.name)],
);

export const medicines = sqliteTable(
  "medicines",
  {
    id: id(),
    name: text("name").notNull(),
    genericName: text("generic_name"),
    brandName: text("brand_name"),
    manufacturer: text("manufacturer"),
    categoryId: text("category_id").references(() => categories.id, { onDelete: "set null" }),
    strength: text("strength"),
    dosageForm: text("dosage_form"),
    description: text("description"),
    imageKey: text("image_key"),
    unitType: text("unit_type").notNull().default("piece"),
    packUnit: text("pack_unit"),
    packSize: integer("pack_size").notNull().default(1),
    purchasePrice: integer("purchase_price").notNull().default(0),
    sellingPrice: integer("selling_price").notNull().default(0),
    discountPercent: real("discount_percent").notNull().default(0),
    minStock: integer("min_stock").notNull().default(10),
    barcode: text("barcode"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("medicines_barcode_unique").on(t.barcode),
    index("medicines_name_idx").on(t.name),
    index("medicines_category_idx").on(t.categoryId),
  ],
);

export const batches = sqliteTable(
  "batches",
  {
    id: id(),
    medicineId: text("medicine_id").notNull().references(() => medicines.id),
    branchId: text("branch_id").notNull().references(() => branches.id),
    batchNumber: text("batch_number").notNull(),
    quantity: integer("quantity").notNull(),
    initialQuantity: integer("initial_quantity").notNull(),
    purchasePrice: integer("purchase_price").notNull(),
    mfgDate: text("mfg_date"),
    expiryDate: text("expiry_date").notNull(),
    supplierId: text("supplier_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("batches_medicine_branch_number_unique").on(t.medicineId, t.branchId, t.batchNumber),
    index("batches_expiry_idx").on(t.expiryDate),
  ],
);

export const stockMovements = sqliteTable(
  "stock_movements",
  {
    id: id(),
    branchId: text("branch_id").notNull(),
    medicineId: text("medicine_id").notNull(),
    batchId: text("batch_id").notNull(),
    type: text("type").notNull(),
    quantity: integer("quantity").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    reason: text("reason"),
    refType: text("ref_type"),
    refId: text("ref_id"),
    userId: text("user_id").notNull(),
    userName: text("user_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("movements_medicine_idx").on(t.medicineId),
    index("movements_created_idx").on(t.createdAt),
  ],
);

export const suppliers = sqliteTable("suppliers", {
  id: id(),
  name: text("name").notNull(),
  companyName: text("company_name"),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const purchases = sqliteTable(
  "purchases",
  {
    id: id(),
    branchId: text("branch_id").notNull(),
    purchaseNumber: text("purchase_number").notNull(),
    supplierId: text("supplier_id").notNull().references(() => suppliers.id),
    supplierInvoice: text("supplier_invoice"),
    purchaseDate: text("purchase_date").notNull(),
    subtotal: integer("subtotal").notNull(),
    discount: integer("discount").notNull().default(0),
    total: integer("total").notNull(),
    paidAmount: integer("paid_amount").notNull().default(0),
    paymentStatus: text("payment_status").notNull(),
    notes: text("notes"),
    userId: text("user_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("purchases_number_unique").on(t.purchaseNumber),
    index("purchases_date_idx").on(t.purchaseDate),
    index("purchases_supplier_idx").on(t.supplierId),
  ],
);

export const purchaseItems = sqliteTable(
  "purchase_items",
  {
    id: id(),
    purchaseId: text("purchase_id").notNull().references(() => purchases.id),
    medicineId: text("medicine_id").notNull(),
    batchId: text("batch_id").notNull(),
    medicineName: text("medicine_name").notNull(),
    batchNumber: text("batch_number").notNull(),
    quantity: integer("quantity").notNull(),
    unitCost: integer("unit_cost").notNull(),
    mfgDate: text("mfg_date"),
    expiryDate: text("expiry_date").notNull(),
    lineTotal: integer("line_total").notNull(),
  },
  (t) => [index("purchase_items_purchase_idx").on(t.purchaseId)],
);

export const supplierPayments = sqliteTable(
  "supplier_payments",
  {
    id: id(),
    supplierId: text("supplier_id").notNull(),
    purchaseId: text("purchase_id"),
    amount: integer("amount").notNull(),
    method: text("method").notNull(),
    note: text("note"),
    userId: text("user_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("supplier_payments_supplier_idx").on(t.supplierId)],
);

export const customers = sqliteTable(
  "customers",
  {
    id: id(),
    name: text("name").notNull(),
    phone: text("phone"),
    address: text("address"),
    isLoyal: integer("is_loyal", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("customers_phone_unique").on(t.phone)],
);

export const regularMedicines = sqliteTable(
  "regular_medicines",
  {
    id: id(),
    customerId: text("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    medicineId: text("medicine_id").notNull().references(() => medicines.id),
    medicineName: text("medicine_name").notNull(),
    dosePerDay: real("dose_per_day"),
    daysSupply: integer("days_supply").notNull(),
    lastDispensedAt: text("last_dispensed_at").notNull(),
    notes: text("notes"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("regular_medicines_customer_idx").on(t.customerId), index("regular_medicines_medicine_idx").on(t.medicineId)],
);

export const sales = sqliteTable(
  "sales",
  {
    id: id(),
    branchId: text("branch_id").notNull(),
    invoiceNumber: text("invoice_number").notNull(),
    customerId: text("customer_id"),
    customerName: text("customer_name"),
    customerPhone: text("customer_phone"),
    subtotal: integer("subtotal").notNull(),
    itemDiscount: integer("item_discount").notNull().default(0),
    discount: integer("discount").notNull().default(0),
    vatPercent: real("vat_percent").notNull().default(0),
    vatAmount: integer("vat_amount").notNull().default(0),
    total: integer("total").notNull(),
    paidAmount: integer("paid_amount").notNull(),
    dueAmount: integer("due_amount").notNull().default(0),
    changeAmount: integer("change_amount").notNull().default(0),
    paymentMethod: text("payment_method").notNull(),
    paymentReference: text("payment_reference"),
    totalCost: integer("total_cost").notNull(),
    profit: integer("profit").notNull(),
    status: text("status").notNull().default("completed"),
    userId: text("user_id").notNull(),
    userName: text("user_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("sales_invoice_unique").on(t.invoiceNumber),
    index("sales_created_idx").on(t.createdAt),
    index("sales_customer_idx").on(t.customerId),
  ],
);

export const saleItems = sqliteTable(
  "sale_items",
  {
    id: id(),
    saleId: text("sale_id").notNull().references(() => sales.id),
    medicineId: text("medicine_id").notNull(),
    batchId: text("batch_id").notNull(),
    medicineName: text("medicine_name").notNull(),
    batchNumber: text("batch_number").notNull(),
    expiryDate: text("expiry_date").notNull(),
    quantity: integer("quantity").notNull(),
    unitPrice: integer("unit_price").notNull(),
    unitCost: integer("unit_cost").notNull(),
    discount: integer("discount").notNull().default(0),
    lineTotal: integer("line_total").notNull(),
  },
  (t) => [index("sale_items_sale_idx").on(t.saleId), index("sale_items_medicine_idx").on(t.medicineId)],
);

export const payments = sqliteTable(
  "payments",
  {
    id: id(),
    saleId: text("sale_id"),
    customerId: text("customer_id"),
    type: text("type").notNull(),
    amount: integer("amount").notNull(),
    method: text("method").notNull(),
    reference: text("reference"),
    userId: text("user_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("payments_customer_idx").on(t.customerId)],
);

export const expenses = sqliteTable(
  "expenses",
  {
    id: id(),
    branchId: text("branch_id").notNull(),
    category: text("category").notNull(),
    amount: integer("amount").notNull(),
    date: text("date").notNull(),
    description: text("description"),
    userId: text("user_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("expenses_date_idx").on(t.date)],
);

export const activityLogs = sqliteTable(
  "activity_logs",
  {
    id: id(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    description: text("description").notNull(),
    userId: text("user_id"),
    userName: text("user_name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("activity_created_idx").on(t.createdAt)],
);

export const settings = sqliteTable("settings", {
  branchId: text("branch_id").primaryKey(),
  data: text("data", { mode: "json" }).notNull(),
  updatedAt: updatedAt(),
});

/** Monotonic counters used for invoice / purchase numbers (updated inside transactions). */
export const counters = sqliteTable("counters", {
  key: text("key").primaryKey(),
  value: integer("value").notNull().default(0),
});
