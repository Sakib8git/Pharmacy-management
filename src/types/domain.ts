/**
 * Database-agnostic domain types.
 *
 * Conventions (shared by every repository implementation):
 * - IDs are opaque strings (UUIDs locally, can be ObjectId strings in MongoDB).
 * - Money is stored as integer paisa (1 BDT = 100 paisa) to avoid float errors.
 * - Quantities are integers in the medicine's base unit (tablet, ml bottle, vial...).
 * - Timestamps are ISO-8601 UTC strings; calendar dates (expiry, mfg, expense date)
 *   are `YYYY-MM-DD` strings.
 */

export type ID = string;

export const ROLES = ["admin", "manager", "salesman", "viewer"] as const;
export type Role = (typeof ROLES)[number];

export interface Branch {
  id: ID;
  name: string;
  address: string | null;
  phone: string | null;
  isDefault: boolean;
  createdAt: string;
}

export interface User {
  id: ID;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  branchId: ID;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserWithSecret extends User {
  passwordHash: string;
}

export interface Category {
  id: ID;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CategoryWithCount extends Category {
  medicineCount: number;
}

export const DOSAGE_FORMS = [
  "Tablet",
  "Capsule",
  "Syrup",
  "Suspension",
  "Injection",
  "Infusion",
  "Cream",
  "Ointment",
  "Gel",
  "Drops",
  "Inhaler",
  "Powder",
  "Suppository",
  "Solution",
  "Spray",
  "Device",
  "Other",
] as const;

export const UNIT_TYPES = [
  "tablet",
  "capsule",
  "bottle",
  "vial",
  "ampoule",
  "tube",
  "sachet",
  "piece",
  "inhaler",
  "box",
] as const;

export const PACK_UNITS = ["strip", "box", "pack", "carton"] as const;

export interface Medicine {
  id: ID;
  name: string;
  genericName: string | null;
  brandName: string | null;
  manufacturer: string | null;
  categoryId: ID | null;
  strength: string | null;
  dosageForm: string | null;
  description: string | null;
  imageKey: string | null;
  /** Base unit stock is counted in, e.g. "tablet". */
  unitType: string;
  /** Optional larger selling unit, e.g. "strip". */
  packUnit: string | null;
  /** Base units per pack (1 when there is no pack). */
  packSize: number;
  /** Default purchase cost per base unit (paisa). Each batch keeps its own cost. */
  purchasePrice: number;
  /** Selling price per base unit (paisa). */
  sellingPrice: number;
  /** Optional automatic discount, in percent (0-100, up to 2 decimals). */
  discountPercent: number;
  minStock: number;
  barcode: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MedicineWithStock extends Medicine {
  categoryName: string | null;
  /** Quantity in non-expired batches — what can actually be sold. */
  stock: number;
  /** Quantity still on the shelf in expired batches. */
  expiredStock: number;
  nearestExpiry: string | null;
  batchCount: number;
}

export interface Batch {
  id: ID;
  medicineId: ID;
  branchId: ID;
  batchNumber: string;
  quantity: number;
  initialQuantity: number;
  /** Cost per base unit (paisa) for this specific batch. */
  purchasePrice: number;
  mfgDate: string | null;
  expiryDate: string;
  supplierId: ID | null;
  createdAt: string;
  updatedAt: string;
}

export interface BatchWithMedicine extends Batch {
  medicineName: string;
  genericName: string | null;
  strength: string | null;
  dosageForm: string | null;
  unitType: string;
  sellingPrice: number;
  imageKey: string | null;
}

export const MOVEMENT_TYPES = [
  "initial",
  "purchase",
  "sale",
  "stock_in",
  "stock_out",
  "adjustment",
  "expired_removal",
  "transfer_in",
  "transfer_out",
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export interface StockMovement {
  id: ID;
  branchId: ID;
  medicineId: ID;
  batchId: ID;
  type: MovementType;
  /** Signed: positive adds stock, negative removes it. */
  quantity: number;
  balanceAfter: number;
  reason: string | null;
  refType: "sale" | "purchase" | null;
  refId: ID | null;
  userId: ID;
  userName: string;
  createdAt: string;
}

export interface StockMovementWithDetails extends StockMovement {
  medicineName: string;
  batchNumber: string;
  unitType: string;
}

export interface Supplier {
  id: ID;
  name: string;
  companyName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierWithTotals extends Supplier {
  purchaseCount: number;
  totalPurchase: number;
  paidAmount: number;
  outstanding: number;
}

export type PaymentStatus = "paid" | "partial" | "unpaid";
export const PAYMENT_METHODS = ["cash", "card", "mobile_banking"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface Purchase {
  id: ID;
  branchId: ID;
  purchaseNumber: string;
  supplierId: ID;
  supplierInvoice: string | null;
  purchaseDate: string;
  subtotal: number;
  discount: number;
  total: number;
  paidAmount: number;
  paymentStatus: PaymentStatus;
  notes: string | null;
  userId: ID;
  createdAt: string;
}

export interface PurchaseWithSupplier extends Purchase {
  supplierName: string;
  itemCount: number;
}

export interface PurchaseItem {
  id: ID;
  purchaseId: ID;
  medicineId: ID;
  batchId: ID;
  medicineName: string;
  batchNumber: string;
  /** Base units received. */
  quantity: number;
  /** Cost per base unit (paisa). */
  unitCost: number;
  mfgDate: string | null;
  expiryDate: string;
  lineTotal: number;
}

export interface SupplierPayment {
  id: ID;
  supplierId: ID;
  purchaseId: ID | null;
  amount: number;
  method: PaymentMethod;
  note: string | null;
  userId: ID;
  createdAt: string;
}

export interface Customer {
  id: ID;
  name: string;
  phone: string | null;
  address: string | null;
  /** Loyal customers get regular-medicine tracking and refill reminders. */
  isLoyal: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerWithTotals extends Customer {
  saleCount: number;
  totalPurchases: number;
  outstanding: number;
  lastPurchaseAt: string | null;
}

/**
 * A medicine a loyal customer takes regularly. The next refill date is
 * lastDispensedAt + daysSupply; the countdown is the days until that date.
 */
export interface RegularMedicine {
  id: ID;
  customerId: ID;
  medicineId: ID;
  medicineName: string;
  /** Base units taken per day (optional). Used to work out days of supply from the quantity sold. */
  dosePerDay: number | null;
  /** How many days the last supply lasts. */
  daysSupply: number;
  /** Date key of the last time the medicine was given. */
  lastDispensedAt: string;
  notes: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RegularMedicineWithCustomer extends RegularMedicine {
  customerName: string;
  customerPhone: string | null;
}

export interface Sale {
  id: ID;
  branchId: ID;
  invoiceNumber: string;
  customerId: ID | null;
  customerName: string | null;
  customerPhone: string | null;
  /** Sum of line gross amounts (qty × price) before any discount. */
  subtotal: number;
  /** Automatic per-item discounts. */
  itemDiscount: number;
  /** Cart-level discount entered at the counter. */
  discount: number;
  vatPercent: number;
  vatAmount: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  /** Cash tendered minus amount applied (only meaningful for cash). */
  changeAmount: number;
  paymentMethod: PaymentMethod;
  paymentReference: string | null;
  /** Cost of goods sold, from each batch's actual purchase price. */
  totalCost: number;
  /** total − vat − totalCost. */
  profit: number;
  status: "completed";
  userId: ID;
  userName: string;
  createdAt: string;
}

export interface SaleItem {
  id: ID;
  saleId: ID;
  medicineId: ID;
  batchId: ID;
  medicineName: string;
  batchNumber: string;
  expiryDate: string;
  /** Base units. */
  quantity: number;
  unitPrice: number;
  unitCost: number;
  discount: number;
  lineTotal: number;
}

export interface Payment {
  id: ID;
  saleId: ID | null;
  customerId: ID | null;
  type: "sale" | "due_collection";
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  userId: ID;
  createdAt: string;
}

export const EXPENSE_CATEGORIES = [
  "Rent",
  "Salary",
  "Utilities",
  "Transport",
  "Maintenance",
  "Supplies",
  "Marketing",
  "Taxes & Fees",
  "Other",
] as const;

export interface Expense {
  id: ID;
  branchId: ID;
  category: string;
  amount: number;
  date: string;
  description: string | null;
  userId: ID;
  createdAt: string;
}

export interface ActivityLog {
  id: ID;
  action: string;
  entityType: string;
  entityId: ID | null;
  description: string;
  userId: ID | null;
  userName: string;
  createdAt: string;
}

export const CURRENCIES = ["BDT", "USD", "INR", "EUR"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const DATE_FORMATS = ["dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd", "dd MMM yyyy"] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export interface Settings {
  pharmacyName: string;
  logoKey: string | null;
  address: string;
  phone: string;
  email: string;
  currency: Currency;
  dateFormat: DateFormat;
  invoicePrefix: string;
  invoiceFormat: "a4" | "thermal";
  invoiceFooter: string;
  showBatchOnInvoice: boolean;
  vatPercent: number;
  defaultMinStock: number;
  /** Batches expiring within this many days count as "expiring soon". */
  expiryAlertDays: number;
  defaultTheme: "light" | "dark" | "system";
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
