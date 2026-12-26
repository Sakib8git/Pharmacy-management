/**
 * Repository contracts. Services depend only on these interfaces.
 *
 * Implementations:
 *  - ./local    — SQLite (better-sqlite3), used for local development.
 *  - ./mongodb  — MongoDB Atlas (future; see docs in that folder).
 *
 * Every write that must be atomic goes through `Repositories.transaction`, and the
 * repositories handed to the callback must be used for all reads/writes inside it.
 */
import type {
  ActivityLog,
  Batch,
  BatchWithMedicine,
  Branch,
  Category,
  CategoryWithCount,
  Customer,
  CustomerWithTotals,
  Expense,
  ID,
  Medicine,
  MedicineWithStock,
  MovementType,
  Paginated,
  Payment,
  PaymentStatus,
  Purchase,
  PurchaseItem,
  PurchaseWithSupplier,
  RegularMedicine,
  RegularMedicineWithCustomer,
  Sale,
  SaleItem,
  Settings,
  StockMovement,
  StockMovementWithDetails,
  Supplier,
  SupplierPayment,
  SupplierWithTotals,
  User,
  UserWithSecret,
} from "@/types/domain";

export interface PageQuery {
  page: number;
  pageSize: number;
}

export interface DateRange {
  /** Inclusive ISO UTC lower bound. */
  fromISO?: string;
  /** Inclusive ISO UTC upper bound. */
  toISO?: string;
}

/* -------------------------------- Branches -------------------------------- */
export interface BranchRepository {
  getDefault(): Promise<Branch>;
  list(): Promise<Branch[]>;
  create(data: Pick<Branch, "name" | "address" | "phone" | "isDefault">): Promise<Branch>;
}

/* --------------------------------- Users ---------------------------------- */
export type NewUser = Omit<UserWithSecret, "id" | "createdAt" | "updatedAt" | "lastLoginAt">;
export interface UserRepository {
  findById(id: ID): Promise<User | null>;
  findByEmailWithSecret(email: string): Promise<UserWithSecret | null>;
  findByIdWithSecret(id: ID): Promise<UserWithSecret | null>;
  list(): Promise<User[]>;
  create(data: NewUser): Promise<User>;
  update(id: ID, data: Partial<Pick<User, "name" | "email" | "role" | "isActive">>): Promise<User>;
  updatePassword(id: ID, passwordHash: string): Promise<void>;
  touchLogin(id: ID): Promise<void>;
  countActiveAdmins(): Promise<number>;
}

/* ------------------------------- Categories ------------------------------- */
export interface CategoryRepository {
  list(): Promise<CategoryWithCount[]>;
  findById(id: ID): Promise<Category | null>;
  findByName(name: string): Promise<Category | null>;
  create(data: Pick<Category, "name" | "description">): Promise<Category>;
  update(id: ID, data: Pick<Category, "name" | "description">): Promise<Category>;
  delete(id: ID): Promise<void>;
}

/* -------------------------------- Medicines ------------------------------- */
export type MedicineSort = "name" | "price" | "stock" | "expiry" | "created";
export type StockStatusFilter = "all" | "in" | "low" | "out";

export interface MedicineSearch extends PageQuery {
  branchId: ID;
  today: string;
  search?: string;
  categoryId?: string;
  brand?: string;
  stockStatus?: StockStatusFilter;
  archived?: boolean;
  sort?: MedicineSort;
  dir?: "asc" | "desc";
}

export type NewMedicine = Omit<Medicine, "id" | "createdAt" | "updatedAt">;

export interface MedicineRepository {
  findById(id: ID): Promise<Medicine | null>;
  findByBarcode(barcode: string): Promise<Medicine | null>;
  findWithStock(id: ID, branchId: ID, today: string): Promise<MedicineWithStock | null>;
  search(q: MedicineSearch): Promise<Paginated<MedicineWithStock>>;
  /** Active medicines with stock figures (dashboard, POS, reports, export). */
  listAllWithStock(branchId: ID, today: string): Promise<MedicineWithStock[]>;
  listBrands(): Promise<string[]>;
  countByCategory(categoryId: ID): Promise<number>;
  create(data: NewMedicine): Promise<Medicine>;
  update(id: ID, data: Partial<NewMedicine>): Promise<Medicine>;
  delete(id: ID): Promise<void>;
}

/* --------------------------------- Batches -------------------------------- */
export type NewBatch = Omit<Batch, "id" | "createdAt" | "updatedAt"> & { createdAt?: string };

export interface BatchListQuery {
  branchId: ID;
  search?: string;
  /** Only batches with quantity > 0. */
  inStockOnly?: boolean;
  /** Inclusive upper bound on expiry date key. */
  expiryOnOrBefore?: string;
  /** Exclusive lower bound on expiry date key. */
  expiryAfter?: string;
}

export interface BatchRepository {
  findById(id: ID): Promise<Batch | null>;
  findByNumber(medicineId: ID, branchId: ID, batchNumber: string): Promise<Batch | null>;
  listByMedicine(medicineId: ID, branchId: ID): Promise<Batch[]>;
  /** Non-expired batches with stock, earliest expiry first (FEFO order). */
  listSellable(medicineId: ID, branchId: ID, today: string): Promise<Batch[]>;
  listWithMedicine(q: BatchListQuery): Promise<BatchWithMedicine[]>;
  create(data: NewBatch): Promise<Batch>;
  /** Adds stock; returns the updated batch. */
  increment(id: ID, qty: number, opts?: { addToInitial?: boolean; purchasePrice?: number }): Promise<Batch>;
  /**
   * Removes stock only if enough is available (atomic conditional update).
   * Returns the updated batch, or null when stock is insufficient.
   */
  decrement(id: ID, qty: number): Promise<Batch | null>;
}

/* ----------------------------- Stock movements ---------------------------- */
export type NewStockMovement = Omit<StockMovement, "id" | "createdAt"> & { createdAt?: string };

export interface MovementQuery extends PageQuery, DateRange {
  branchId: ID;
  medicineId?: ID;
  type?: MovementType;
  search?: string;
}

export interface StockMovementRepository {
  create(data: NewStockMovement): Promise<StockMovement>;
  list(q: MovementQuery): Promise<Paginated<StockMovementWithDetails>>;
  countForMedicine(medicineId: ID): Promise<number>;
}

/* -------------------------------- Suppliers ------------------------------- */
export type SupplierInput = Pick<Supplier, "name" | "companyName" | "phone" | "email" | "address">;

export interface SupplierRepository {
  list(): Promise<Supplier[]>;
  listWithTotals(search?: string): Promise<SupplierWithTotals[]>;
  findById(id: ID): Promise<Supplier | null>;
  findWithTotals(id: ID): Promise<SupplierWithTotals | null>;
  create(data: SupplierInput): Promise<Supplier>;
  update(id: ID, data: SupplierInput): Promise<Supplier>;
  delete(id: ID): Promise<void>;
}

/* -------------------------------- Purchases ------------------------------- */
export type NewPurchase = Omit<Purchase, "id" | "createdAt"> & { createdAt?: string };
export type NewPurchaseItem = Omit<PurchaseItem, "id" | "purchaseId">;

export interface PurchaseQuery extends PageQuery, DateRange {
  supplierId?: ID;
  status?: PaymentStatus;
  search?: string;
}

export interface PurchaseRepository {
  create(data: NewPurchase, items: NewPurchaseItem[]): Promise<Purchase>;
  findById(id: ID): Promise<PurchaseWithSupplier | null>;
  items(purchaseId: ID): Promise<PurchaseItem[]>;
  list(q: PurchaseQuery): Promise<Paginated<PurchaseWithSupplier>>;
  /** Purchases whose purchaseDate key is within [from, to] (inclusive date keys). */
  listByDate(fromKey: string, toKey: string): Promise<PurchaseWithSupplier[]>;
  updatePayment(id: ID, paidAmount: number, status: PaymentStatus): Promise<void>;
  countBySupplier(supplierId: ID): Promise<number>;
}

export interface SupplierPaymentRepository {
  create(data: Omit<SupplierPayment, "id" | "createdAt"> & { createdAt?: string }): Promise<SupplierPayment>;
  listBySupplier(supplierId: ID): Promise<SupplierPayment[]>;
}

/* -------------------------------- Customers ------------------------------- */
export type CustomerInput = Pick<Customer, "name" | "phone" | "address"> & { isLoyal?: boolean };

export interface CustomerRepository {
  list(search?: string): Promise<Customer[]>;
  listWithTotals(search?: string): Promise<CustomerWithTotals[]>;
  findById(id: ID): Promise<Customer | null>;
  findWithTotals(id: ID): Promise<CustomerWithTotals | null>;
  findByPhone(phone: string): Promise<Customer | null>;
  listLoyal(): Promise<Customer[]>;
  setLoyal(id: ID, isLoyal: boolean): Promise<void>;
  create(data: CustomerInput): Promise<Customer>;
  update(id: ID, data: CustomerInput): Promise<Customer>;
  delete(id: ID): Promise<void>;
}

/* ---------------------------- Regular medicines ---------------------------- */
export type NewRegularMedicine = Omit<RegularMedicine, "id" | "createdAt" | "updatedAt">;

export interface RegularMedicineRepository {
  findById(id: ID): Promise<RegularMedicine | null>;
  listByCustomer(customerId: ID): Promise<RegularMedicine[]>;
  /** Active items of active loyal customers, with customer details. */
  listActiveWithCustomer(): Promise<RegularMedicineWithCustomer[]>;
  findActive(customerId: ID, medicineId: ID): Promise<RegularMedicine | null>;
  create(data: NewRegularMedicine): Promise<RegularMedicine>;
  update(id: ID, data: Partial<NewRegularMedicine>): Promise<RegularMedicine>;
  delete(id: ID): Promise<void>;
}

/* ---------------------------------- Sales --------------------------------- */
export type NewSale = Omit<Sale, "id" | "createdAt"> & { createdAt?: string };
export type NewSaleItem = Omit<SaleItem, "id" | "saleId">;

export interface SaleQuery extends PageQuery, DateRange {
  search?: string;
  customerId?: ID;
  paymentMethod?: string;
  userId?: ID;
}

export interface SaleItemWithDate extends SaleItem {
  createdAt: string;
}

export interface SaleRepository {
  create(data: NewSale, items: NewSaleItem[]): Promise<Sale>;
  findById(id: ID): Promise<Sale | null>;
  items(saleId: ID): Promise<SaleItem[]>;
  list(q: SaleQuery): Promise<Paginated<Sale>>;
  listInRange(range: DateRange): Promise<Sale[]>;
  itemsInRange(range: DateRange): Promise<SaleItemWithDate[]>;
  /** Customer sales that still have a due amount, oldest first. */
  listDueByCustomer(customerId: ID): Promise<Sale[]>;
  /** Every sale that still has a due amount, oldest first. */
  listWithDue(): Promise<Sale[]>;
  updateDue(id: ID, paidAmount: number, dueAmount: number): Promise<void>;
  countByCustomer(customerId: ID): Promise<number>;
}

export interface PaymentRepository {
  create(data: Omit<Payment, "id" | "createdAt"> & { createdAt?: string }): Promise<Payment>;
  listByCustomer(customerId: ID): Promise<Payment[]>;
}

/* --------------------------------- Expenses ------------------------------- */
export type ExpenseInput = Pick<Expense, "category" | "amount" | "date" | "description">;

export interface ExpenseQuery extends PageQuery {
  fromKey?: string;
  toKey?: string;
  category?: string;
}

export interface ExpenseRepository {
  findById(id: ID): Promise<Expense | null>;
  list(q: ExpenseQuery): Promise<Paginated<Expense> & { sum: number }>;
  listByDate(fromKey: string, toKey: string): Promise<Expense[]>;
  create(data: ExpenseInput & { branchId: ID; userId: ID }): Promise<Expense>;
  update(id: ID, data: ExpenseInput): Promise<Expense>;
  delete(id: ID): Promise<void>;
}

/* --------------------------------- Activity ------------------------------- */
export interface ActivityQuery extends PageQuery {
  entityType?: string;
  search?: string;
}

export interface ActivityRepository {
  create(data: Omit<ActivityLog, "id" | "createdAt"> & { createdAt?: string }): Promise<void>;
  list(q: ActivityQuery): Promise<Paginated<ActivityLog>>;
  recent(limit: number): Promise<ActivityLog[]>;
}

/* --------------------------------- Settings ------------------------------- */
export interface SettingsRepository {
  get(branchId: ID): Promise<Partial<Settings> | null>;
  save(branchId: ID, settings: Settings): Promise<void>;
}

export interface CounterRepository {
  /** Atomically increments and returns the next value for `key`. */
  next(key: string): Promise<number>;
}

/* --------------------------------- Aggregate ------------------------------ */
export interface Repositories {
  branches: BranchRepository;
  users: UserRepository;
  categories: CategoryRepository;
  medicines: MedicineRepository;
  batches: BatchRepository;
  movements: StockMovementRepository;
  suppliers: SupplierRepository;
  purchases: PurchaseRepository;
  supplierPayments: SupplierPaymentRepository;
  customers: CustomerRepository;
  regularMedicines: RegularMedicineRepository;
  sales: SaleRepository;
  payments: PaymentRepository;
  expenses: ExpenseRepository;
  activity: ActivityRepository;
  settings: SettingsRepository;
  counters: CounterRepository;
  /**
   * Runs `fn` atomically. Use the repositories passed to `fn` for all work
   * inside the transaction. Nested calls join the outer transaction.
   */
  transaction<T>(fn: (repos: Repositories) => Promise<T>): Promise<T>;
}
