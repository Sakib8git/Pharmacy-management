import { and, asc, count, eq, gt, isNotNull, sql } from "drizzle-orm";
import type { DbHandle } from "@/server/db/client";
import * as t from "@/server/db/schema";
import type {
  Batch,
  BatchWithMedicine,
  Branch,
  Category,
  CategoryWithCount,
  Medicine,
  MedicineWithStock,
  Paginated,
  StockMovement,
  StockMovementWithDetails,
  User,
  UserWithSecret,
} from "@/types/domain";
import type {
  BatchRepository,
  BranchRepository,
  CategoryRepository,
  MedicineRepository,
  MedicineSearch,
  StockMovementRepository,
  UserRepository,
} from "../types";
import { camelRow, likeTerm, newId, nowISO, paginate } from "./util";

/* -------------------------------- Branches -------------------------------- */
export function branchRepo({ db }: DbHandle): BranchRepository {
  return {
    async getDefault() {
      const row = db.select().from(t.branches).where(eq(t.branches.isDefault, true)).get();
      if (row) return row as Branch;
      const first = db.select().from(t.branches).orderBy(asc(t.branches.createdAt)).get();
      if (!first) throw new Error("No branch configured. Run `npm run db:reset`.");
      return first as Branch;
    },
    async list() {
      return db.select().from(t.branches).orderBy(asc(t.branches.name)).all() as Branch[];
    },
    async create(data) {
      return db.insert(t.branches).values({ ...data, id: newId() }).returning().get() as Branch;
    },
  };
}

/* --------------------------------- Users ---------------------------------- */
function stripSecret(row: typeof t.users.$inferSelect): User {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash, ...user } = row;
  return user as User;
}

export function userRepo({ db }: DbHandle): UserRepository {
  return {
    async findById(id) {
      const row = db.select().from(t.users).where(eq(t.users.id, id)).get();
      return row ? stripSecret(row) : null;
    },
    async findByEmailWithSecret(email) {
      const row = db
        .select()
        .from(t.users)
        .where(sql`lower(${t.users.email}) = ${email.trim().toLowerCase()}`)
        .get();
      return (row as UserWithSecret) ?? null;
    },
    async findByIdWithSecret(id) {
      return (db.select().from(t.users).where(eq(t.users.id, id)).get() as UserWithSecret) ?? null;
    },
    async list() {
      return db.select().from(t.users).orderBy(asc(t.users.name)).all().map(stripSecret);
    },
    async create(data) {
      const row = db
        .insert(t.users)
        .values({ ...data, email: data.email.trim().toLowerCase(), id: newId() })
        .returning()
        .get();
      return stripSecret(row);
    },
    async update(id, data) {
      const row = db
        .update(t.users)
        .set({ ...data, ...(data.email ? { email: data.email.trim().toLowerCase() } : {}), updatedAt: nowISO() })
        .where(eq(t.users.id, id))
        .returning()
        .get();
      return stripSecret(row);
    },
    async updatePassword(id, passwordHash) {
      db.update(t.users).set({ passwordHash, updatedAt: nowISO() }).where(eq(t.users.id, id)).run();
    },
    async touchLogin(id) {
      db.update(t.users).set({ lastLoginAt: nowISO() }).where(eq(t.users.id, id)).run();
    },
    async countActiveAdmins() {
      const r = db
        .select({ n: count() })
        .from(t.users)
        .where(and(eq(t.users.role, "admin"), eq(t.users.isActive, true)))
        .get();
      return r?.n ?? 0;
    },
  };
}

/* ------------------------------- Categories ------------------------------- */
export function categoryRepo({ db }: DbHandle): CategoryRepository {
  return {
    async list() {
      const rows = db
        .select({
          id: t.categories.id,
          name: t.categories.name,
          description: t.categories.description,
          createdAt: t.categories.createdAt,
          updatedAt: t.categories.updatedAt,
          medicineCount: sql<number>`(select count(*) from medicines m where m.category_id = ${t.categories.id})`,
        })
        .from(t.categories)
        .orderBy(sql`${t.categories.name} collate nocase`)
        .all();
      return rows as CategoryWithCount[];
    },
    async findById(id) {
      return (db.select().from(t.categories).where(eq(t.categories.id, id)).get() as Category) ?? null;
    },
    async findByName(name) {
      return (
        (db
          .select()
          .from(t.categories)
          .where(sql`lower(${t.categories.name}) = ${name.trim().toLowerCase()}`)
          .get() as Category) ?? null
      );
    },
    async create(data) {
      return db.insert(t.categories).values({ ...data, id: newId() }).returning().get() as Category;
    },
    async update(id, data) {
      return db
        .update(t.categories)
        .set({ ...data, updatedAt: nowISO() })
        .where(eq(t.categories.id, id))
        .returning()
        .get() as Category;
    },
    async delete(id) {
      db.delete(t.categories).where(eq(t.categories.id, id)).run();
    },
  };
}

/* -------------------------------- Medicines ------------------------------- */
const STOCK_CTE = `
WITH stock AS (
  SELECT medicine_id,
    SUM(CASE WHEN expiry_date > @today THEN quantity ELSE 0 END) AS stock,
    SUM(CASE WHEN expiry_date <= @today THEN quantity ELSE 0 END) AS expired_stock,
    MIN(CASE WHEN expiry_date > @today AND quantity > 0 THEN expiry_date END) AS nearest_expiry,
    SUM(CASE WHEN quantity > 0 THEN 1 ELSE 0 END) AS batch_count
  FROM batches WHERE branch_id = @branchId GROUP BY medicine_id
)`;
const STOCK_SELECT = `
SELECT m.*, c.name AS category_name,
  COALESCE(s.stock, 0) AS stock, COALESCE(s.expired_stock, 0) AS expired_stock,
  s.nearest_expiry, COALESCE(s.batch_count, 0) AS batch_count
FROM medicines m
LEFT JOIN categories c ON c.id = m.category_id
LEFT JOIN stock s ON s.medicine_id = m.id`;

function mapMedicineRow(row: Record<string, unknown>): MedicineWithStock {
  const m = camelRow<MedicineWithStock>(row);
  m.isActive = Boolean(row.is_active);
  return m;
}

const SORTS: Record<string, string> = {
  name: "m.name COLLATE NOCASE",
  price: "m.selling_price",
  stock: "stock",
  expiry: "s.nearest_expiry IS NULL, s.nearest_expiry",
  created: "m.created_at",
};

export function medicineRepo({ db, sqlite }: DbHandle): MedicineRepository {
  return {
    async findById(id) {
      return (db.select().from(t.medicines).where(eq(t.medicines.id, id)).get() as Medicine) ?? null;
    },
    async findByBarcode(barcode) {
      return (db.select().from(t.medicines).where(eq(t.medicines.barcode, barcode.trim())).get() as Medicine) ?? null;
    },
    async findWithStock(id, branchId, today) {
      const row = sqlite.prepare(`${STOCK_CTE} ${STOCK_SELECT} WHERE m.id = @id`).get({ id, branchId, today });
      return row ? mapMedicineRow(row as Record<string, unknown>) : null;
    },
    async search(q: MedicineSearch): Promise<Paginated<MedicineWithStock>> {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const where: string[] = [q.archived ? "m.is_active = 0" : "m.is_active = 1"];
      const params: Record<string, unknown> = { branchId: q.branchId, today: q.today, limit, offset };
      if (q.search?.trim()) {
        where.push(
          `(m.name LIKE @term ESCAPE '\\' OR m.generic_name LIKE @term ESCAPE '\\' OR m.brand_name LIKE @term ESCAPE '\\' OR m.barcode = @exact OR m.manufacturer LIKE @term ESCAPE '\\')`,
        );
        params.term = likeTerm(q.search);
        params.exact = q.search.trim();
      }
      if (q.categoryId) {
        where.push("m.category_id = @categoryId");
        params.categoryId = q.categoryId;
      }
      if (q.brand) {
        where.push("m.brand_name = @brand");
        params.brand = q.brand;
      }
      if (q.stockStatus === "out") where.push("COALESCE(s.stock, 0) = 0");
      if (q.stockStatus === "low") where.push("COALESCE(s.stock, 0) > 0 AND COALESCE(s.stock, 0) <= m.min_stock");
      if (q.stockStatus === "in") where.push("COALESCE(s.stock, 0) > m.min_stock");

      const whereSql = `WHERE ${where.join(" AND ")}`;
      const dir = q.dir === "desc" ? "DESC" : "ASC";
      const order = (SORTS[q.sort ?? "name"] ?? SORTS.name)
        .split(",")
        .map((part) => (part.includes("IS NULL") ? part : `${part} ${dir}`))
        .join(", ");

      const total = (
        sqlite.prepare(`${STOCK_CTE} SELECT COUNT(*) AS n FROM medicines m LEFT JOIN stock s ON s.medicine_id = m.id ${whereSql}`).get(params) as {
          n: number;
        }
      ).n;
      const rows = sqlite
        .prepare(`${STOCK_CTE} ${STOCK_SELECT} ${whereSql} ORDER BY ${order}, m.id LIMIT @limit OFFSET @offset`)
        .all(params) as Record<string, unknown>[];
      return { items: rows.map(mapMedicineRow), total, page, pageSize };
    },
    async listAllWithStock(branchId, today) {
      const rows = sqlite
        .prepare(`${STOCK_CTE} ${STOCK_SELECT} WHERE m.is_active = 1 ORDER BY m.name COLLATE NOCASE`)
        .all({ branchId, today }) as Record<string, unknown>[];
      return rows.map(mapMedicineRow);
    },
    async listBrands() {
      const rows = db
        .selectDistinct({ brand: t.medicines.brandName })
        .from(t.medicines)
        .where(and(isNotNull(t.medicines.brandName), sql`${t.medicines.brandName} <> ''`))
        .orderBy(sql`${t.medicines.brandName} collate nocase`)
        .all();
      return rows.map((r) => r.brand as string);
    },
    async countByCategory(categoryId) {
      return db.select({ n: count() }).from(t.medicines).where(eq(t.medicines.categoryId, categoryId)).get()?.n ?? 0;
    },
    async create(data) {
      return db.insert(t.medicines).values({ ...data, id: newId() }).returning().get() as Medicine;
    },
    async update(id, data) {
      return db
        .update(t.medicines)
        .set({ ...data, updatedAt: nowISO() })
        .where(eq(t.medicines.id, id))
        .returning()
        .get() as Medicine;
    },
    async delete(id) {
      db.delete(t.batches).where(eq(t.batches.medicineId, id)).run();
      db.delete(t.medicines).where(eq(t.medicines.id, id)).run();
    },
  };
}

/* --------------------------------- Batches -------------------------------- */
export function batchRepo({ db, sqlite }: DbHandle): BatchRepository {
  return {
    async findById(id) {
      return (db.select().from(t.batches).where(eq(t.batches.id, id)).get() as Batch) ?? null;
    },
    async findByNumber(medicineId, branchId, batchNumber) {
      return (
        (db
          .select()
          .from(t.batches)
          .where(
            and(eq(t.batches.medicineId, medicineId), eq(t.batches.branchId, branchId), eq(t.batches.batchNumber, batchNumber.trim())),
          )
          .get() as Batch) ?? null
      );
    },
    async listByMedicine(medicineId, branchId) {
      return db
        .select()
        .from(t.batches)
        .where(and(eq(t.batches.medicineId, medicineId), eq(t.batches.branchId, branchId)))
        .orderBy(asc(t.batches.expiryDate))
        .all() as Batch[];
    },
    async listSellable(medicineId, branchId, today) {
      return db
        .select()
        .from(t.batches)
        .where(
          and(
            eq(t.batches.medicineId, medicineId),
            eq(t.batches.branchId, branchId),
            gt(t.batches.quantity, 0),
            gt(t.batches.expiryDate, today),
          ),
        )
        .orderBy(asc(t.batches.expiryDate), asc(t.batches.createdAt))
        .all() as Batch[];
    },
    async listWithMedicine(q) {
      const where: string[] = ["b.branch_id = @branchId", "m.is_active = 1"];
      const params: Record<string, unknown> = { branchId: q.branchId };
      if (q.inStockOnly) where.push("b.quantity > 0");
      if (q.expiryOnOrBefore) {
        where.push("b.expiry_date <= @before");
        params.before = q.expiryOnOrBefore;
      }
      if (q.expiryAfter) {
        where.push("b.expiry_date > @after");
        params.after = q.expiryAfter;
      }
      if (q.search?.trim()) {
        where.push("(m.name LIKE @term ESCAPE '\\' OR m.generic_name LIKE @term ESCAPE '\\' OR b.batch_number LIKE @term ESCAPE '\\')");
        params.term = likeTerm(q.search);
      }
      const rows = sqlite
        .prepare(
          `SELECT b.*, m.name AS medicine_name, m.generic_name, m.strength, m.dosage_form, m.unit_type, m.selling_price, m.image_key
           FROM batches b JOIN medicines m ON m.id = b.medicine_id
           WHERE ${where.join(" AND ")} ORDER BY b.expiry_date ASC, m.name COLLATE NOCASE`,
        )
        .all(params) as Record<string, unknown>[];
      return rows.map((r) => camelRow<BatchWithMedicine>(r));
    },
    async create(data) {
      const values = { ...data, batchNumber: data.batchNumber.trim(), id: newId() };
      if (!values.createdAt) delete values.createdAt;
      return db.insert(t.batches).values(values).returning().get() as Batch;
    },
    async increment(id, qty, opts = {}) {
      return db
        .update(t.batches)
        .set({
          quantity: sql`${t.batches.quantity} + ${qty}`,
          ...(opts.addToInitial ? { initialQuantity: sql`${t.batches.initialQuantity} + ${qty}` } : {}),
          ...(opts.purchasePrice !== undefined ? { purchasePrice: opts.purchasePrice } : {}),
          updatedAt: nowISO(),
        })
        .where(eq(t.batches.id, id))
        .returning()
        .get() as Batch;
    },
    async decrement(id, qty) {
      const row = db
        .update(t.batches)
        .set({ quantity: sql`${t.batches.quantity} - ${qty}`, updatedAt: nowISO() })
        .where(and(eq(t.batches.id, id), sql`${t.batches.quantity} >= ${qty}`))
        .returning()
        .get();
      return (row as Batch) ?? null;
    },
  };
}

/* ----------------------------- Stock movements ---------------------------- */
export function movementRepo({ db, sqlite }: DbHandle): StockMovementRepository {
  return {
    async create(data) {
      const values = { ...data, id: newId() } as typeof t.stockMovements.$inferInsert;
      if (!data.createdAt) delete values.createdAt;
      return db.insert(t.stockMovements).values(values).returning().get() as StockMovement;
    },
    async list(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const where: string[] = ["sm.branch_id = @branchId"];
      const params: Record<string, unknown> = { branchId: q.branchId, limit, offset };
      if (q.medicineId) {
        where.push("sm.medicine_id = @medicineId");
        params.medicineId = q.medicineId;
      }
      if (q.type) {
        where.push("sm.type = @type");
        params.type = q.type;
      }
      if (q.fromISO) {
        where.push("sm.created_at >= @from");
        params.from = q.fromISO;
      }
      if (q.toISO) {
        where.push("sm.created_at <= @to");
        params.to = q.toISO;
      }
      if (q.search?.trim()) {
        where.push("(m.name LIKE @term ESCAPE '\\' OR b.batch_number LIKE @term ESCAPE '\\' OR sm.reason LIKE @term ESCAPE '\\')");
        params.term = likeTerm(q.search);
      }
      const from = `FROM stock_movements sm JOIN medicines m ON m.id = sm.medicine_id JOIN batches b ON b.id = sm.batch_id WHERE ${where.join(" AND ")}`;
      const total = (sqlite.prepare(`SELECT COUNT(*) AS n ${from}`).get(params) as { n: number }).n;
      const rows = sqlite
        .prepare(
          `SELECT sm.*, m.name AS medicine_name, m.unit_type, b.batch_number ${from} ORDER BY sm.created_at DESC, sm.id LIMIT @limit OFFSET @offset`,
        )
        .all(params) as Record<string, unknown>[];
      return { items: rows.map((r) => camelRow<StockMovementWithDetails>(r)), total, page, pageSize };
    },
    async countForMedicine(medicineId) {
      return db.select({ n: count() }).from(t.stockMovements).where(eq(t.stockMovements.medicineId, medicineId)).get()?.n ?? 0;
    },
  };
}

