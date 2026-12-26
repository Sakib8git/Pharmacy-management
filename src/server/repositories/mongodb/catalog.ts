import type { Document } from "mongodb";
import type {
  Batch,
  BatchWithMedicine,
  Branch,
  Category,
  CategoryWithCount,
  Medicine,
  MedicineWithStock,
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
  StockMovementRepository,
  UserRepository,
} from "../types";
import {
  COLLECTIONS as C,
  col,
  compareBinary,
  compareNocase,
  contains,
  foreignKeyError,
  fromDoc,
  fromDocs,
  newId,
  nowISO,
  nullify,
  paginate,
  so,
  stripUndefined,
  withDefaults,
  type Doc,
  type MongoCtx,
} from "./util";

/* -------------------------------- Branches -------------------------------- */
export function branchRepo(ctx: MongoCtx): BranchRepository {
  const branches = col(ctx, C.branches);
  return {
    async getDefault() {
      const row = await branches.findOne({ isDefault: true }, so(ctx));
      if (row) return fromDoc<Branch>(row)!;
      const first = await branches.find({}, so(ctx)).sort({ createdAt: 1 }).limit(1).next();
      if (!first) throw new Error("No branch configured. Run `npm run db:create-admin` or seed the database.");
      return fromDoc<Branch>(first)!;
    },
    async list() {
      const rows = fromDocs<Branch>(await branches.find({}, so(ctx)).toArray());
      return rows.sort((a, b) => compareBinary(a.name, b.name));
    },
    async create(data) {
      const doc = withDefaults(nullify({ ...data, _id: newId(), createdAt: nowISO() } as Doc, ["address", "phone"]), { isDefault: false });
      await branches.insertOne(doc, so(ctx));
      return fromDoc<Branch>(doc)!;
    },
  };
}

/* --------------------------------- Users ---------------------------------- */
function stripSecret(doc: Doc): User {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { passwordHash, ...rest } = fromDoc<UserWithSecret>(doc)!;
  return rest;
}

export function userRepo(ctx: MongoCtx): UserRepository {
  const users = col(ctx, C.users);
  return {
    async findById(id) {
      const row = await users.findOne({ _id: id }, so(ctx));
      return row ? stripSecret(row) : null;
    },
    async findByEmailWithSecret(email) {
      // Emails are stored lowercase (as in SQLite), so an exact match equals lower(email) = lower(input).
      return fromDoc<UserWithSecret>(await users.findOne({ email: email.trim().toLowerCase() }, so(ctx)));
    },
    async findByIdWithSecret(id) {
      return fromDoc<UserWithSecret>(await users.findOne({ _id: id }, so(ctx)));
    },
    async list() {
      const rows = (await users.find({}, so(ctx)).toArray()).map(stripSecret);
      return rows.sort((a, b) => compareBinary(a.name, b.name));
    },
    async create(data) {
      if (!(await col(ctx, C.branches).findOne({ _id: data.branchId }, so(ctx)))) throw foreignKeyError("users.branch_id");
      const now = nowISO();
      const doc = withDefaults(
        { ...data, email: data.email.trim().toLowerCase(), _id: newId(), lastLoginAt: null, createdAt: now, updatedAt: now } as Doc,
        { isActive: true },
      );
      await users.insertOne(doc, so(ctx));
      return stripSecret(doc);
    },
    async update(id, data) {
      const set = stripUndefined({ ...data, ...(data.email ? { email: data.email.trim().toLowerCase() } : {}), updatedAt: nowISO() });
      const row = await users.findOneAndUpdate({ _id: id }, { $set: set }, { ...so(ctx), returnDocument: "after" });
      if (!row) throw new TypeError(`User ${id} not found`);
      return stripSecret(row);
    },
    async updatePassword(id, passwordHash) {
      await users.updateOne({ _id: id }, { $set: { passwordHash, updatedAt: nowISO() } }, so(ctx));
    },
    async touchLogin(id) {
      await users.updateOne({ _id: id }, { $set: { lastLoginAt: nowISO() } }, so(ctx));
    },
    async countActiveAdmins() {
      return users.countDocuments({ role: "admin", isActive: true }, so(ctx));
    },
  };
}

/* ------------------------------- Categories ------------------------------- */
export function categoryRepo(ctx: MongoCtx): CategoryRepository {
  const categories = col(ctx, C.categories);
  return {
    async list() {
      const rows = await categories
        .aggregate<Doc>(
          [
            { $lookup: { from: C.medicines, localField: "_id", foreignField: "categoryId", pipeline: [{ $project: { _id: 1 } }], as: "_m" } },
            { $addFields: { medicineCount: { $size: "$_m" } } },
            { $project: { _m: 0 } },
          ],
          so(ctx),
        )
        .toArray();
      return fromDocs<CategoryWithCount>(rows).sort((a, b) => compareNocase(a.name, b.name));
    },
    async findById(id) {
      return fromDoc<Category>(await categories.findOne({ _id: id }, so(ctx)));
    },
    async findByName(name) {
      const target = name.trim().toLowerCase();
      // lower(name) = lower(input): match case-insensitively, then confirm with the same folding.
      const rows = await categories.find({ name: { $regex: `^${target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: "i" } }, so(ctx)).toArray();
      return fromDoc<Category>(rows.find((r) => String(r.name).toLowerCase() === target) ?? null);
    },
    async create(data) {
      const now = nowISO();
      const doc = nullify({ ...data, _id: newId(), createdAt: now, updatedAt: now } as Doc, ["description"]);
      await categories.insertOne(doc, so(ctx));
      return fromDoc<Category>(doc)!;
    },
    async update(id, data) {
      const row = await categories.findOneAndUpdate({ _id: id }, { $set: stripUndefined({ ...data, updatedAt: nowISO() }) }, { ...so(ctx), returnDocument: "after" });
      return fromDoc<Category>(row) as Category;
    },
    async delete(id) {
      // medicines.category_id has ON DELETE SET NULL in SQLite.
      await col(ctx, C.medicines).updateMany({ categoryId: id }, { $set: { categoryId: null } }, so(ctx));
      await categories.deleteOne({ _id: id }, so(ctx));
    },
  };
}

/* -------------------------------- Medicines ------------------------------- */
const MEDICINE_NULLABLE = ["genericName", "brandName", "manufacturer", "categoryId", "strength", "dosageForm", "description", "imageKey", "packUnit", "barcode"] as const;
const MEDICINE_DEFAULTS = { unitType: "piece", packSize: 1, purchasePrice: 0, sellingPrice: 0, discountPercent: 0, minStock: 10, isActive: true };

/** Stage list that adds stock, expiredStock, nearestExpiry, batchCount and categoryName (one $lookup each, no N+1). */
function stockStages(branchId: string, today: string): Document[] {
  return [
    {
      $lookup: {
        from: C.batches,
        localField: "_id",
        foreignField: "medicineId",
        pipeline: [
          { $match: { branchId } },
          {
            $group: {
              _id: null,
              stock: { $sum: { $cond: [{ $gt: ["$expiryDate", today] }, "$quantity", 0] } },
              expiredStock: { $sum: { $cond: [{ $lte: ["$expiryDate", today] }, "$quantity", 0] } },
              nearestExpiry: { $min: { $cond: [{ $and: [{ $gt: ["$expiryDate", today] }, { $gt: ["$quantity", 0] }] }, "$expiryDate", null] } },
              batchCount: { $sum: { $cond: [{ $gt: ["$quantity", 0] }, 1, 0] } },
            },
          },
        ],
        as: "_s",
      },
    },
    { $lookup: { from: C.categories, localField: "categoryId", foreignField: "_id", pipeline: [{ $project: { name: 1 } }], as: "_c" } },
    {
      $addFields: {
        stock: { $ifNull: [{ $first: "$_s.stock" }, 0] },
        expiredStock: { $ifNull: [{ $first: "$_s.expiredStock" }, 0] },
        nearestExpiry: { $ifNull: [{ $first: "$_s.nearestExpiry" }, null] },
        batchCount: { $ifNull: [{ $first: "$_s.batchCount" }, 0] },
        categoryName: { $ifNull: [{ $first: "$_c.name" }, null] },
      },
    },
    { $project: { _s: 0, _c: 0 } },
  ];
}

export function medicineRepo(ctx: MongoCtx): MedicineRepository {
  const medicines = col(ctx, C.medicines);

  async function assertCategory(categoryId: unknown) {
    if (categoryId && !(await col(ctx, C.categories).findOne({ _id: String(categoryId) }, so(ctx)))) {
      throw foreignKeyError("medicines.category_id");
    }
  }

  return {
    async findById(id) {
      return fromDoc<Medicine>(await medicines.findOne({ _id: id }, so(ctx)));
    },
    async findByBarcode(barcode) {
      return fromDoc<Medicine>(await medicines.findOne({ barcode: barcode.trim() }, so(ctx)));
    },
    async findWithStock(id, branchId, today) {
      const rows = await medicines.aggregate<Doc>([{ $match: { _id: id } }, ...stockStages(branchId, today)], so(ctx)).toArray();
      return fromDoc<MedicineWithStock>(rows[0] ?? null);
    },
    async search(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const match: Document = { isActive: !q.archived };
      if (q.search?.trim()) {
        const rx = contains(q.search);
        match.$or = [{ name: rx }, { genericName: rx }, { brandName: rx }, { barcode: q.search.trim() }, { manufacturer: rx }];
      }
      if (q.categoryId) match.categoryId = q.categoryId;
      if (q.brand) match.brandName = q.brand;

      const stockMatch: Document[] = [];
      if (q.stockStatus === "out") stockMatch.push({ $match: { stock: 0 } });
      if (q.stockStatus === "low") stockMatch.push({ $match: { stock: { $gt: 0 }, $expr: { $lte: ["$stock", "$minStock"] } } });
      if (q.stockStatus === "in") stockMatch.push({ $match: { $expr: { $gt: ["$stock", "$minStock"] } } });

      const dir = q.dir === "desc" ? -1 : 1;
      const sortField = q.sort ?? "name";
      // Mirrors the SQLite ORDER BY: NOCASE name, NULL expiries last, then id.
      const sortKeys: Document =
        sortField === "price"
          ? { sellingPrice: dir }
          : sortField === "stock"
            ? { stock: dir }
            : sortField === "expiry"
              ? { _nullExpiry: 1, nearestExpiry: dir }
              : sortField === "created"
                ? { createdAt: dir }
                : { _nameNocase: dir };

      const [result] = await medicines
        .aggregate<{ total: { n: number }[]; items: Doc[] }>(
          [
            { $match: match },
            ...stockStages(q.branchId, q.today),
            ...stockMatch,
            {
              $facet: {
                total: [{ $count: "n" }],
                items: [
                  { $addFields: { _nameNocase: { $toLower: "$name" }, _nullExpiry: { $cond: [{ $eq: ["$nearestExpiry", null] }, 1, 0] } } },
                  { $sort: { ...sortKeys, _id: 1 } },
                  { $skip: offset },
                  { $limit: limit },
                  { $project: { _nameNocase: 0, _nullExpiry: 0 } },
                ],
              },
            },
          ],
          so(ctx),
        )
        .toArray();
      return { items: fromDocs<MedicineWithStock>(result?.items ?? []), total: result?.total[0]?.n ?? 0, page, pageSize };
    },
    async listAllWithStock(branchId, today) {
      const rows = await medicines
        .aggregate<Doc>(
          [
            { $match: { isActive: true } },
            ...stockStages(branchId, today),
            { $addFields: { _n: { $toLower: "$name" } } },
            { $sort: { _n: 1, _id: 1 } },
            { $project: { _n: 0 } },
          ],
          so(ctx),
        )
        .toArray();
      return fromDocs<MedicineWithStock>(rows);
    },
    async listBrands() {
      const brands = (await medicines.distinct("brandName", { brandName: { $type: "string", $ne: "" } }, so(ctx))) as string[];
      return brands.sort(compareNocase);
    },
    async countByCategory(categoryId) {
      return medicines.countDocuments({ categoryId }, so(ctx));
    },
    async create(data) {
      await assertCategory(data.categoryId);
      const now = nowISO();
      const doc = withDefaults(nullify({ ...data, _id: newId(), createdAt: now, updatedAt: now } as Doc, MEDICINE_NULLABLE), MEDICINE_DEFAULTS);
      await medicines.insertOne(doc, so(ctx));
      return fromDoc<Medicine>(doc)!;
    },
    async update(id, data) {
      if (data.categoryId !== undefined) await assertCategory(data.categoryId);
      const row = await medicines.findOneAndUpdate({ _id: id }, { $set: stripUndefined({ ...data, updatedAt: nowISO() }) }, { ...so(ctx), returnDocument: "after" });
      return fromDoc<Medicine>(row) as Medicine;
    },
    async delete(id) {
      // regular_medicines.medicine_id references medicines (no cascade) — SQLite refuses this delete.
      if (await col(ctx, C.regularMedicines).findOne({ medicineId: id }, { ...so(ctx), projection: { _id: 1 } })) {
        throw foreignKeyError("regular_medicines.medicine_id");
      }
      await col(ctx, C.batches).deleteMany({ medicineId: id }, so(ctx));
      await medicines.deleteOne({ _id: id }, so(ctx));
    },
  };
}

/* --------------------------------- Batches -------------------------------- */
export function batchRepo(ctx: MongoCtx): BatchRepository {
  const batches = col(ctx, C.batches);
  return {
    async findById(id) {
      return fromDoc<Batch>(await batches.findOne({ _id: id }, so(ctx)));
    },
    async findByNumber(medicineId, branchId, batchNumber) {
      return fromDoc<Batch>(await batches.findOne({ medicineId, branchId, batchNumber: batchNumber.trim() }, so(ctx)));
    },
    async listByMedicine(medicineId, branchId) {
      return fromDocs<Batch>(await batches.find({ medicineId, branchId }, so(ctx)).sort({ expiryDate: 1 }).toArray());
    },
    async listSellable(medicineId, branchId, today) {
      return fromDocs<Batch>(
        await batches
          .find({ medicineId, branchId, quantity: { $gt: 0 }, expiryDate: { $gt: today } }, so(ctx))
          .sort({ expiryDate: 1, createdAt: 1 })
          .toArray(),
      );
    },
    async listWithMedicine(q) {
      const match: Document = { branchId: q.branchId };
      if (q.inStockOnly) match.quantity = { $gt: 0 };
      const expiry: Document = {};
      if (q.expiryOnOrBefore) expiry.$lte = q.expiryOnOrBefore;
      if (q.expiryAfter) expiry.$gt = q.expiryAfter;
      if (Object.keys(expiry).length) match.expiryDate = expiry;
      const after: Document = { "_m.isActive": true };
      if (q.search?.trim()) {
        const rx = contains(q.search);
        after.$or = [{ "_m.name": rx }, { "_m.genericName": rx }, { batchNumber: rx }];
      }
      const rows = await batches
        .aggregate<Doc>(
          [
            { $match: match },
            { $lookup: { from: C.medicines, localField: "medicineId", foreignField: "_id", as: "_m" } },
            { $unwind: "$_m" },
            { $match: after },
            {
              $addFields: {
                medicineName: "$_m.name",
                genericName: "$_m.genericName",
                strength: "$_m.strength",
                dosageForm: "$_m.dosageForm",
                unitType: "$_m.unitType",
                sellingPrice: "$_m.sellingPrice",
                imageKey: "$_m.imageKey",
                _n: { $toLower: "$_m.name" },
              },
            },
            { $sort: { expiryDate: 1, _n: 1 } },
            { $project: { _m: 0, _n: 0 } },
          ],
          so(ctx),
        )
        .toArray();
      return fromDocs<BatchWithMedicine>(rows);
    },
    async create(data) {
      if (!(await col(ctx, C.medicines).findOne({ _id: data.medicineId }, so(ctx)))) throw foreignKeyError("batches.medicine_id");
      if (!(await col(ctx, C.branches).findOne({ _id: data.branchId }, so(ctx)))) throw foreignKeyError("batches.branch_id");
      const now = nowISO();
      const doc = nullify(
        { ...data, batchNumber: data.batchNumber.trim(), _id: newId(), createdAt: data.createdAt || now, updatedAt: now } as Doc,
        ["mfgDate", "supplierId"],
      );
      await batches.insertOne(doc, so(ctx));
      return fromDoc<Batch>(doc)!;
    },
    async increment(id, qty, opts = {}) {
      const row = await batches.findOneAndUpdate(
        { _id: id },
        {
          $inc: { quantity: qty, ...(opts.addToInitial ? { initialQuantity: qty } : {}) },
          $set: { updatedAt: nowISO(), ...(opts.purchasePrice !== undefined ? { purchasePrice: opts.purchasePrice } : {}) },
        },
        { ...so(ctx), returnDocument: "after" },
      );
      return fromDoc<Batch>(row) as Batch;
    },
    async decrement(id, qty) {
      // Single atomic conditional update: never goes negative, even under concurrency.
      const row = await batches.findOneAndUpdate(
        { _id: id, quantity: { $gte: qty } },
        { $inc: { quantity: -qty }, $set: { updatedAt: nowISO() } },
        { ...so(ctx), returnDocument: "after" },
      );
      return fromDoc<Batch>(row);
    },
  };
}

/* ----------------------------- Stock movements ---------------------------- */
export function movementRepo(ctx: MongoCtx): StockMovementRepository {
  const movements = col(ctx, C.movements);
  return {
    async create(data) {
      const doc = nullify({ ...data, _id: newId(), createdAt: data.createdAt || nowISO() } as Doc, ["reason", "refType", "refId"]);
      await movements.insertOne(doc, so(ctx));
      return fromDoc<StockMovement>(doc)!;
    },
    async list(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const match: Document = { branchId: q.branchId };
      if (q.medicineId) match.medicineId = q.medicineId;
      if (q.type) match.type = q.type;
      const created: Document = {};
      if (q.fromISO) created.$gte = q.fromISO;
      if (q.toISO) created.$lte = q.toISO;
      if (Object.keys(created).length) match.createdAt = created;
      const after: Document[] = [];
      if (q.search?.trim()) {
        const rx = contains(q.search);
        after.push({ $match: { $or: [{ "_m.name": rx }, { "_b.batchNumber": rx }, { reason: rx }] } });
      }
      const [result] = await movements
        .aggregate<{ total: { n: number }[]; items: Doc[] }>(
          [
            { $match: match },
            { $lookup: { from: C.medicines, localField: "medicineId", foreignField: "_id", pipeline: [{ $project: { name: 1, unitType: 1 } }], as: "_m" } },
            { $unwind: "$_m" },
            { $lookup: { from: C.batches, localField: "batchId", foreignField: "_id", pipeline: [{ $project: { batchNumber: 1 } }], as: "_b" } },
            { $unwind: "$_b" },
            ...after,
            {
              $facet: {
                total: [{ $count: "n" }],
                items: [
                  { $sort: { createdAt: -1, _id: 1 } },
                  { $skip: offset },
                  { $limit: limit },
                  { $addFields: { medicineName: "$_m.name", unitType: "$_m.unitType", batchNumber: "$_b.batchNumber" } },
                  { $project: { _m: 0, _b: 0 } },
                ],
              },
            },
          ],
          so(ctx),
        )
        .toArray();
      return { items: fromDocs<StockMovementWithDetails>(result?.items ?? []), total: result?.total[0]?.n ?? 0, page, pageSize };
    },
    async countForMedicine(medicineId) {
      return movements.countDocuments({ medicineId }, so(ctx));
    },
  };
}
