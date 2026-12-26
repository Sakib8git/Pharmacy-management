import { and, asc, count, desc, eq, gt, sql } from "drizzle-orm";
import type { DbHandle } from "@/server/db/client";
import * as t from "@/server/db/schema";
import type {
  Customer,
  CustomerWithTotals,
  Payment,
  Purchase,
  PurchaseItem,
  PurchaseWithSupplier,
  RegularMedicine,
  RegularMedicineWithCustomer,
  Sale,
  SaleItem,
  Supplier,
  SupplierPayment,
  SupplierWithTotals,
} from "@/types/domain";
import type {
  CustomerRepository,
  DateRange,
  PaymentRepository,
  PurchaseRepository,
  RegularMedicineRepository,
  SaleItemWithDate,
  SaleRepository,
  SupplierPaymentRepository,
  SupplierRepository,
} from "../types";
import { camelRow, likeTerm, newId, nowISO, paginate } from "./util";

function withoutEmptyCreatedAt<T extends { createdAt?: string }>(v: T): T {
  if (!v.createdAt) delete v.createdAt;
  return v;
}

/* -------------------------------- Suppliers ------------------------------- */
const SUPPLIER_TOTALS = `
SELECT s.*, COUNT(p.id) AS purchase_count, COALESCE(SUM(p.total), 0) AS total_purchase,
  COALESCE(SUM(p.paid_amount), 0) AS paid_amount
FROM suppliers s LEFT JOIN purchases p ON p.supplier_id = s.id`;

function mapSupplier(r: Record<string, unknown>): SupplierWithTotals {
  const s = camelRow<SupplierWithTotals>(r);
  s.outstanding = s.totalPurchase - s.paidAmount;
  return s;
}

export function supplierRepo({ db, sqlite }: DbHandle): SupplierRepository {
  return {
    async list() {
      return db.select().from(t.suppliers).orderBy(sql`${t.suppliers.name} collate nocase`).all() as Supplier[];
    },
    async listWithTotals(search) {
      const params: Record<string, unknown> = {};
      let where = "";
      if (search?.trim()) {
        where = `WHERE s.name LIKE @term ESCAPE '\\' OR s.company_name LIKE @term ESCAPE '\\' OR s.phone LIKE @term ESCAPE '\\' OR s.email LIKE @term ESCAPE '\\'`;
        params.term = likeTerm(search);
      }
      const rows = sqlite
        .prepare(`${SUPPLIER_TOTALS} ${where} GROUP BY s.id ORDER BY s.name COLLATE NOCASE`)
        .all(params) as Record<string, unknown>[];
      return rows.map(mapSupplier);
    },
    async findById(id) {
      return (db.select().from(t.suppliers).where(eq(t.suppliers.id, id)).get() as Supplier) ?? null;
    },
    async findWithTotals(id) {
      const row = sqlite.prepare(`${SUPPLIER_TOTALS} WHERE s.id = @id GROUP BY s.id`).get({ id });
      return row ? mapSupplier(row as Record<string, unknown>) : null;
    },
    async create(data) {
      return db.insert(t.suppliers).values({ ...data, id: newId() }).returning().get() as Supplier;
    },
    async update(id, data) {
      return db
        .update(t.suppliers)
        .set({ ...data, updatedAt: nowISO() })
        .where(eq(t.suppliers.id, id))
        .returning()
        .get() as Supplier;
    },
    async delete(id) {
      db.delete(t.supplierPayments).where(eq(t.supplierPayments.supplierId, id)).run();
      db.delete(t.suppliers).where(eq(t.suppliers.id, id)).run();
    },
  };
}

/* -------------------------------- Purchases ------------------------------- */
const PURCHASE_SELECT = `
SELECT p.*, s.name AS supplier_name,
  (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_id = p.id) AS item_count
FROM purchases p JOIN suppliers s ON s.id = p.supplier_id`;

export function purchaseRepo({ db, sqlite }: DbHandle): PurchaseRepository {
  return {
    async create(data, items) {
      const purchase = db
        .insert(t.purchases)
        .values(withoutEmptyCreatedAt({ ...data, id: newId() }))
        .returning()
        .get() as Purchase;
      for (const item of items) {
        db.insert(t.purchaseItems)
          .values({ ...item, id: newId(), purchaseId: purchase.id })
          .run();
      }
      return purchase;
    },
    async findById(id) {
      const row = sqlite.prepare(`${PURCHASE_SELECT} WHERE p.id = @id`).get({ id });
      return row ? camelRow<PurchaseWithSupplier>(row as Record<string, unknown>) : null;
    },
    async items(purchaseId) {
      return db.select().from(t.purchaseItems).where(eq(t.purchaseItems.purchaseId, purchaseId)).all() as PurchaseItem[];
    },
    async list(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const where: string[] = ["1 = 1"];
      const params: Record<string, unknown> = { limit, offset };
      if (q.supplierId) {
        where.push("p.supplier_id = @supplierId");
        params.supplierId = q.supplierId;
      }
      if (q.status) {
        where.push("p.payment_status = @status");
        params.status = q.status;
      }
      if (q.fromISO) {
        where.push("p.purchase_date >= @from");
        params.from = q.fromISO.slice(0, 10);
      }
      if (q.toISO) {
        where.push("p.purchase_date <= @to");
        params.to = q.toISO.slice(0, 10);
      }
      if (q.search?.trim()) {
        where.push("(p.purchase_number LIKE @term ESCAPE '\\' OR p.supplier_invoice LIKE @term ESCAPE '\\' OR s.name LIKE @term ESCAPE '\\')");
        params.term = likeTerm(q.search);
      }
      const whereSql = `WHERE ${where.join(" AND ")}`;
      const total = (
        sqlite.prepare(`SELECT COUNT(*) AS n FROM purchases p JOIN suppliers s ON s.id = p.supplier_id ${whereSql}`).get(params) as {
          n: number;
        }
      ).n;
      const rows = sqlite
        .prepare(`${PURCHASE_SELECT} ${whereSql} ORDER BY p.purchase_date DESC, p.created_at DESC LIMIT @limit OFFSET @offset`)
        .all(params) as Record<string, unknown>[];
      return { items: rows.map((r) => camelRow<PurchaseWithSupplier>(r)), total, page, pageSize };
    },
    async listByDate(fromKey, toKey) {
      const rows = sqlite
        .prepare(`${PURCHASE_SELECT} WHERE p.purchase_date >= @from AND p.purchase_date <= @to ORDER BY p.purchase_date ASC`)
        .all({ from: fromKey, to: toKey }) as Record<string, unknown>[];
      return rows.map((r) => camelRow<PurchaseWithSupplier>(r));
    },
    async updatePayment(id, paidAmount, status) {
      db.update(t.purchases).set({ paidAmount, paymentStatus: status }).where(eq(t.purchases.id, id)).run();
    },
    async countBySupplier(supplierId) {
      return db.select({ n: count() }).from(t.purchases).where(eq(t.purchases.supplierId, supplierId)).get()?.n ?? 0;
    },
  };
}

export function supplierPaymentRepo({ db }: DbHandle): SupplierPaymentRepository {
  return {
    async create(data) {
      return db
        .insert(t.supplierPayments)
        .values(withoutEmptyCreatedAt({ ...data, id: newId() }))
        .returning()
        .get() as SupplierPayment;
    },
    async listBySupplier(supplierId) {
      return db
        .select()
        .from(t.supplierPayments)
        .where(eq(t.supplierPayments.supplierId, supplierId))
        .orderBy(desc(t.supplierPayments.createdAt))
        .all() as SupplierPayment[];
    },
  };
}

/* -------------------------------- Customers ------------------------------- */
const CUSTOMER_TOTALS = `
SELECT c.*, COUNT(s.id) AS sale_count, COALESCE(SUM(s.total), 0) AS total_purchases,
  COALESCE(SUM(s.due_amount), 0) AS outstanding, MAX(s.created_at) AS last_purchase_at
FROM customers c LEFT JOIN sales s ON s.customer_id = c.id`;

function mapCustomerTotals(r: Record<string, unknown>): CustomerWithTotals {
  const c = camelRow<CustomerWithTotals>(r);
  c.isLoyal = Boolean(r.is_loyal);
  return c;
}

export function customerRepo({ db, sqlite }: DbHandle): CustomerRepository {
  return {
    async list(search) {
      if (search?.trim()) {
        const term = likeTerm(search);
        return db
          .select()
          .from(t.customers)
          .where(sql`${t.customers.name} LIKE ${term} ESCAPE '\\' OR ${t.customers.phone} LIKE ${term} ESCAPE '\\'`)
          .orderBy(sql`${t.customers.name} collate nocase`)
          .limit(20)
          .all() as Customer[];
      }
      return db.select().from(t.customers).orderBy(sql`${t.customers.name} collate nocase`).all() as Customer[];
    },
    async listWithTotals(search) {
      const params: Record<string, unknown> = {};
      let where = "";
      if (search?.trim()) {
        where = `WHERE c.name LIKE @term ESCAPE '\\' OR c.phone LIKE @term ESCAPE '\\'`;
        params.term = likeTerm(search);
      }
      const rows = sqlite
        .prepare(`${CUSTOMER_TOTALS} ${where} GROUP BY c.id ORDER BY c.name COLLATE NOCASE`)
        .all(params) as Record<string, unknown>[];
      return rows.map(mapCustomerTotals);
    },
    async findById(id) {
      return (db.select().from(t.customers).where(eq(t.customers.id, id)).get() as Customer) ?? null;
    },
    async findWithTotals(id) {
      const row = sqlite.prepare(`${CUSTOMER_TOTALS} WHERE c.id = @id GROUP BY c.id`).get({ id });
      return row ? mapCustomerTotals(row as Record<string, unknown>) : null;
    },
    async listLoyal() {
      return db.select().from(t.customers).where(eq(t.customers.isLoyal, true)).orderBy(sql`${t.customers.name} collate nocase`).all() as Customer[];
    },
    async setLoyal(id, isLoyal) {
      db.update(t.customers).set({ isLoyal, updatedAt: nowISO() }).where(eq(t.customers.id, id)).run();
    },
    async findByPhone(phone) {
      return (db.select().from(t.customers).where(eq(t.customers.phone, phone.trim())).get() as Customer) ?? null;
    },
    async create(data) {
      return db.insert(t.customers).values({ ...data, id: newId() }).returning().get() as Customer;
    },
    async update(id, data) {
      return db
        .update(t.customers)
        .set({ ...data, updatedAt: nowISO() })
        .where(eq(t.customers.id, id))
        .returning()
        .get() as Customer;
    },
    async delete(id) {
      db.delete(t.customers).where(eq(t.customers.id, id)).run();
    },
  };
}

/* ---------------------------- Regular medicines ---------------------------- */
export function regularMedicineRepo({ db, sqlite }: DbHandle): RegularMedicineRepository {
  return {
    async findById(id) {
      return (db.select().from(t.regularMedicines).where(eq(t.regularMedicines.id, id)).get() as RegularMedicine) ?? null;
    },
    async listByCustomer(customerId) {
      return db
        .select()
        .from(t.regularMedicines)
        .where(eq(t.regularMedicines.customerId, customerId))
        .orderBy(sql`${t.regularMedicines.medicineName} collate nocase`)
        .all() as RegularMedicine[];
    },
    async listActiveWithCustomer() {
      const rows = sqlite
        .prepare(
          `SELECT rm.*, c.name AS customer_name, c.phone AS customer_phone
           FROM regular_medicines rm JOIN customers c ON c.id = rm.customer_id
           WHERE rm.is_active = 1 AND c.is_loyal = 1
           ORDER BY c.name COLLATE NOCASE, rm.medicine_name COLLATE NOCASE`,
        )
        .all() as Record<string, unknown>[];
      return rows.map((r) => {
        const x = camelRow<RegularMedicineWithCustomer>(r);
        x.isActive = Boolean(r.is_active);
        return x;
      });
    },
    async findActive(customerId, medicineId) {
      return (
        (db
          .select()
          .from(t.regularMedicines)
          .where(and(eq(t.regularMedicines.customerId, customerId), eq(t.regularMedicines.medicineId, medicineId), eq(t.regularMedicines.isActive, true)))
          .get() as RegularMedicine) ?? null
      );
    },
    async create(data) {
      return db.insert(t.regularMedicines).values({ ...data, id: newId() }).returning().get() as RegularMedicine;
    },
    async update(id, data) {
      return db
        .update(t.regularMedicines)
        .set({ ...data, updatedAt: nowISO() })
        .where(eq(t.regularMedicines.id, id))
        .returning()
        .get() as RegularMedicine;
    },
    async delete(id) {
      db.delete(t.regularMedicines).where(eq(t.regularMedicines.id, id)).run();
    },
  };
}

/* ---------------------------------- Sales --------------------------------- */
function rangeWhere(range: DateRange, col: string, where: string[], params: Record<string, unknown>) {
  if (range.fromISO) {
    where.push(`${col} >= @from`);
    params.from = range.fromISO;
  }
  if (range.toISO) {
    where.push(`${col} <= @to`);
    params.to = range.toISO;
  }
}

export function saleRepo({ db, sqlite }: DbHandle): SaleRepository {
  return {
    async create(data, items) {
      const sale = db
        .insert(t.sales)
        .values(withoutEmptyCreatedAt({ ...data, id: newId() }))
        .returning()
        .get() as Sale;
      for (const item of items) {
        db.insert(t.saleItems)
          .values({ ...item, id: newId(), saleId: sale.id })
          .run();
      }
      return sale;
    },
    async findById(id) {
      return (db.select().from(t.sales).where(eq(t.sales.id, id)).get() as Sale) ?? null;
    },
    async items(saleId) {
      return db.select().from(t.saleItems).where(eq(t.saleItems.saleId, saleId)).all() as SaleItem[];
    },
    async list(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const where: string[] = ["1 = 1"];
      const params: Record<string, unknown> = { limit, offset };
      rangeWhere(q, "created_at", where, params);
      if (q.customerId) {
        where.push("customer_id = @customerId");
        params.customerId = q.customerId;
      }
      if (q.paymentMethod) {
        where.push("payment_method = @method");
        params.method = q.paymentMethod;
      }
      if (q.userId) {
        where.push("user_id = @userId");
        params.userId = q.userId;
      }
      if (q.search?.trim()) {
        where.push("(invoice_number LIKE @term ESCAPE '\\' OR customer_name LIKE @term ESCAPE '\\' OR customer_phone LIKE @term ESCAPE '\\')");
        params.term = likeTerm(q.search);
      }
      const whereSql = `WHERE ${where.join(" AND ")}`;
      const total = (sqlite.prepare(`SELECT COUNT(*) AS n FROM sales ${whereSql}`).get(params) as { n: number }).n;
      const rows = sqlite
        .prepare(`SELECT * FROM sales ${whereSql} ORDER BY created_at DESC LIMIT @limit OFFSET @offset`)
        .all(params) as Record<string, unknown>[];
      return { items: rows.map((r) => camelRow<Sale>(r)), total, page, pageSize };
    },
    async listInRange(range) {
      const where: string[] = ["1 = 1"];
      const params: Record<string, unknown> = {};
      rangeWhere(range, "created_at", where, params);
      const rows = sqlite.prepare(`SELECT * FROM sales WHERE ${where.join(" AND ")} ORDER BY created_at ASC`).all(params) as Record<
        string,
        unknown
      >[];
      return rows.map((r) => camelRow<Sale>(r));
    },
    async itemsInRange(range) {
      const where: string[] = ["1 = 1"];
      const params: Record<string, unknown> = {};
      rangeWhere(range, "s.created_at", where, params);
      const rows = sqlite
        .prepare(`SELECT si.*, s.created_at FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE ${where.join(" AND ")}`)
        .all(params) as Record<string, unknown>[];
      return rows.map((r) => camelRow<SaleItemWithDate>(r));
    },
    async listDueByCustomer(customerId) {
      return db
        .select()
        .from(t.sales)
        .where(and(eq(t.sales.customerId, customerId), gt(t.sales.dueAmount, 0)))
        .orderBy(asc(t.sales.createdAt))
        .all() as Sale[];
    },
    async listWithDue() {
      return db.select().from(t.sales).where(gt(t.sales.dueAmount, 0)).orderBy(asc(t.sales.createdAt)).all() as Sale[];
    },
    async updateDue(id, paidAmount, dueAmount) {
      db.update(t.sales).set({ paidAmount, dueAmount }).where(eq(t.sales.id, id)).run();
    },
    async countByCustomer(customerId) {
      return db.select({ n: count() }).from(t.sales).where(eq(t.sales.customerId, customerId)).get()?.n ?? 0;
    },
  };
}

export function paymentRepo({ db }: DbHandle): PaymentRepository {
  return {
    async create(data) {
      return db
        .insert(t.payments)
        .values(withoutEmptyCreatedAt({ ...data, id: newId() }))
        .returning()
        .get() as Payment;
    },
    async listByCustomer(customerId) {
      return db
        .select()
        .from(t.payments)
        .where(eq(t.payments.customerId, customerId))
        .orderBy(desc(t.payments.createdAt))
        .all() as Payment[];
    },
  };
}
