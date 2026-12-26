import type { Document } from "mongodb";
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
import {
  COLLECTIONS as C,
  col,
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

/* -------------------------------- Suppliers ------------------------------- */
const SUPPLIER_NULLABLE = ["companyName", "phone", "email", "address"] as const;

function supplierTotalsStages(): Document[] {
  return [
    {
      $lookup: {
        from: C.purchases,
        localField: "_id",
        foreignField: "supplierId",
        pipeline: [{ $group: { _id: null, n: { $sum: 1 }, total: { $sum: "$total" }, paid: { $sum: "$paidAmount" } } }],
        as: "_p",
      },
    },
    {
      $addFields: {
        purchaseCount: { $ifNull: [{ $first: "$_p.n" }, 0] },
        totalPurchase: { $ifNull: [{ $first: "$_p.total" }, 0] },
        paidAmount: { $ifNull: [{ $first: "$_p.paid" }, 0] },
      },
    },
    { $addFields: { outstanding: { $subtract: ["$totalPurchase", "$paidAmount"] } } },
    { $project: { _p: 0 } },
  ];
}

export function supplierRepo(ctx: MongoCtx): SupplierRepository {
  const suppliers = col(ctx, C.suppliers);
  return {
    async list() {
      return fromDocs<Supplier>(await suppliers.find({}, so(ctx)).toArray()).sort((a, b) => compareNocase(a.name, b.name));
    },
    async listWithTotals(search) {
      const match: Document = {};
      if (search?.trim()) {
        const rx = contains(search);
        match.$or = [{ name: rx }, { companyName: rx }, { phone: rx }, { email: rx }];
      }
      const rows = await suppliers.aggregate<Doc>([{ $match: match }, ...supplierTotalsStages()], so(ctx)).toArray();
      return fromDocs<SupplierWithTotals>(rows).sort((a, b) => compareNocase(a.name, b.name));
    },
    async findById(id) {
      return fromDoc<Supplier>(await suppliers.findOne({ _id: id }, so(ctx)));
    },
    async findWithTotals(id) {
      const rows = await suppliers.aggregate<Doc>([{ $match: { _id: id } }, ...supplierTotalsStages()], so(ctx)).toArray();
      return fromDoc<SupplierWithTotals>(rows[0] ?? null);
    },
    async create(data) {
      const now = nowISO();
      const doc = nullify({ ...data, _id: newId(), createdAt: now, updatedAt: now } as Doc, SUPPLIER_NULLABLE);
      await suppliers.insertOne(doc, so(ctx));
      return fromDoc<Supplier>(doc)!;
    },
    async update(id, data) {
      const row = await suppliers.findOneAndUpdate({ _id: id }, { $set: stripUndefined({ ...data, updatedAt: nowISO() }) }, { ...so(ctx), returnDocument: "after" });
      return fromDoc<Supplier>(row) as Supplier;
    },
    async delete(id) {
      // purchases.supplier_id references suppliers (no cascade) — SQLite refuses this delete.
      if (await col(ctx, C.purchases).findOne({ supplierId: id }, { ...so(ctx), projection: { _id: 1 } })) {
        throw foreignKeyError("purchases.supplier_id");
      }
      await col(ctx, C.supplierPayments).deleteMany({ supplierId: id }, so(ctx));
      await suppliers.deleteOne({ _id: id }, so(ctx));
    },
  };
}

/* -------------------------------- Purchases ------------------------------- */
function purchaseStages(): Document[] {
  return [
    { $lookup: { from: C.suppliers, localField: "supplierId", foreignField: "_id", pipeline: [{ $project: { name: 1 } }], as: "_s" } },
    { $unwind: "$_s" },
    { $lookup: { from: C.purchaseItems, localField: "_id", foreignField: "purchaseId", pipeline: [{ $project: { _id: 1 } }], as: "_i" } },
    { $addFields: { supplierName: "$_s.name", itemCount: { $size: "$_i" } } },
    { $project: { _s: 0, _i: 0 } },
  ];
}

export function purchaseRepo(ctx: MongoCtx): PurchaseRepository {
  const purchases = col(ctx, C.purchases);
  return {
    async create(data, items) {
      if (!(await col(ctx, C.suppliers).findOne({ _id: data.supplierId }, so(ctx)))) throw foreignKeyError("purchases.supplier_id");
      const doc = withDefaults(nullify({ ...data, _id: newId(), createdAt: data.createdAt || nowISO() } as Doc, ["supplierInvoice", "notes"]), {
        discount: 0,
        paidAmount: 0,
      });
      await purchases.insertOne(doc, so(ctx));
      if (items.length) {
        await col(ctx, C.purchaseItems).insertMany(
          items.map((i) => nullify({ ...i, _id: newId(), purchaseId: doc._id } as Doc, ["mfgDate"])),
          so(ctx),
        );
      }
      return fromDoc<Purchase>(doc)!;
    },
    async findById(id) {
      const rows = await purchases.aggregate<Doc>([{ $match: { _id: id } }, ...purchaseStages()], so(ctx)).toArray();
      return fromDoc<PurchaseWithSupplier>(rows[0] ?? null);
    },
    async items(purchaseId) {
      return fromDocs<PurchaseItem>(await col(ctx, C.purchaseItems).find({ purchaseId }, so(ctx)).toArray());
    },
    async list(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const match: Document = {};
      if (q.supplierId) match.supplierId = q.supplierId;
      if (q.status) match.paymentStatus = q.status;
      const date: Document = {};
      if (q.fromISO) date.$gte = q.fromISO.slice(0, 10);
      if (q.toISO) date.$lte = q.toISO.slice(0, 10);
      if (Object.keys(date).length) match.purchaseDate = date;
      const after: Document[] = [];
      if (q.search?.trim()) {
        const rx = contains(q.search);
        after.push({ $match: { $or: [{ purchaseNumber: rx }, { supplierInvoice: rx }, { supplierName: rx }] } });
      }
      const [result] = await purchases
        .aggregate<{ total: { n: number }[]; items: Doc[] }>(
          [
            { $match: match },
            ...purchaseStages(),
            ...after,
            {
              $facet: {
                total: [{ $count: "n" }],
                items: [{ $sort: { purchaseDate: -1, createdAt: -1 } }, { $skip: offset }, { $limit: limit }],
              },
            },
          ],
          so(ctx),
        )
        .toArray();
      return { items: fromDocs<PurchaseWithSupplier>(result?.items ?? []), total: result?.total[0]?.n ?? 0, page, pageSize };
    },
    async listByDate(fromKey, toKey) {
      const rows = await purchases
        .aggregate<Doc>([{ $match: { purchaseDate: { $gte: fromKey, $lte: toKey } } }, ...purchaseStages(), { $sort: { purchaseDate: 1 } }], so(ctx))
        .toArray();
      return fromDocs<PurchaseWithSupplier>(rows);
    },
    async updatePayment(id, paidAmount, status) {
      await purchases.updateOne({ _id: id }, { $set: { paidAmount, paymentStatus: status } }, so(ctx));
    },
    async countBySupplier(supplierId) {
      return purchases.countDocuments({ supplierId }, so(ctx));
    },
  };
}

export function supplierPaymentRepo(ctx: MongoCtx): SupplierPaymentRepository {
  const payments = col(ctx, C.supplierPayments);
  return {
    async create(data) {
      const doc = nullify({ ...data, _id: newId(), createdAt: data.createdAt || nowISO() } as Doc, ["purchaseId", "note"]);
      await payments.insertOne(doc, so(ctx));
      return fromDoc<SupplierPayment>(doc)!;
    },
    async listBySupplier(supplierId) {
      return fromDocs<SupplierPayment>(await payments.find({ supplierId }, so(ctx)).sort({ createdAt: -1 }).toArray());
    },
  };
}

/* -------------------------------- Customers ------------------------------- */
function customerTotalsStages(): Document[] {
  return [
    {
      $lookup: {
        from: C.sales,
        localField: "_id",
        foreignField: "customerId",
        pipeline: [{ $group: { _id: null, n: { $sum: 1 }, total: { $sum: "$total" }, due: { $sum: "$dueAmount" }, last: { $max: "$createdAt" } } }],
        as: "_s",
      },
    },
    {
      $addFields: {
        saleCount: { $ifNull: [{ $first: "$_s.n" }, 0] },
        totalPurchases: { $ifNull: [{ $first: "$_s.total" }, 0] },
        outstanding: { $ifNull: [{ $first: "$_s.due" }, 0] },
        lastPurchaseAt: { $ifNull: [{ $first: "$_s.last" }, null] },
      },
    },
    { $project: { _s: 0 } },
  ];
}

/** Documents written before loyal customers existed have no isLoyal field. */
function toCustomer<T extends Customer>(doc: Doc | null | undefined): T | null {
  const c = fromDoc<T>(doc);
  if (c) c.isLoyal = c.isLoyal === true;
  return c;
}

export function customerRepo(ctx: MongoCtx): CustomerRepository {
  const customers = col(ctx, C.customers);
  return {
    async list(search) {
      if (search?.trim()) {
        const rx = contains(search);
        const rows = (await customers.find({ $or: [{ name: rx }, { phone: rx }] }, so(ctx)).toArray()).map((d) => toCustomer<Customer>(d)!);
        return rows.sort((a, b) => compareNocase(a.name, b.name)).slice(0, 20);
      }
      return (await customers.find({}, so(ctx)).toArray()).map((d) => toCustomer<Customer>(d)!).sort((a, b) => compareNocase(a.name, b.name));
    },
    async listWithTotals(search) {
      const match: Document = {};
      if (search?.trim()) {
        const rx = contains(search);
        match.$or = [{ name: rx }, { phone: rx }];
      }
      const rows = await customers.aggregate<Doc>([{ $match: match }, ...customerTotalsStages()], so(ctx)).toArray();
      return rows.map((d) => toCustomer<CustomerWithTotals>(d)!).sort((a, b) => compareNocase(a.name, b.name));
    },
    async findById(id) {
      return toCustomer<Customer>(await customers.findOne({ _id: id }, so(ctx)));
    },
    async findWithTotals(id) {
      const rows = await customers.aggregate<Doc>([{ $match: { _id: id } }, ...customerTotalsStages()], so(ctx)).toArray();
      return toCustomer<CustomerWithTotals>(rows[0] ?? null);
    },
    async findByPhone(phone) {
      return toCustomer<Customer>(await customers.findOne({ phone: phone.trim() }, so(ctx)));
    },
    async listLoyal() {
      return (await customers.find({ isLoyal: true }, so(ctx)).toArray()).map((d) => toCustomer<Customer>(d)!).sort((a, b) => compareNocase(a.name, b.name));
    },
    async setLoyal(id, isLoyal) {
      await customers.updateOne({ _id: id }, { $set: { isLoyal, updatedAt: nowISO() } }, so(ctx));
    },
    async create(data) {
      const now = nowISO();
      const doc = withDefaults(nullify({ ...data, _id: newId(), createdAt: now, updatedAt: now } as Doc, ["phone", "address"]), { isLoyal: false });
      await customers.insertOne(doc, so(ctx));
      return toCustomer<Customer>(doc)!;
    },
    async update(id, data) {
      const row = await customers.findOneAndUpdate({ _id: id }, { $set: stripUndefined({ ...data, updatedAt: nowISO() }) }, { ...so(ctx), returnDocument: "after" });
      return toCustomer<Customer>(row) as Customer;
    },
    async delete(id) {
      // regular_medicines.customer_id has ON DELETE CASCADE in SQLite.
      await col(ctx, C.regularMedicines).deleteMany({ customerId: id }, so(ctx));
      await customers.deleteOne({ _id: id }, so(ctx));
    },
  };
}

/* ---------------------------- Regular medicines ---------------------------- */
export function regularMedicineRepo(ctx: MongoCtx): RegularMedicineRepository {
  const items = col(ctx, C.regularMedicines);
  return {
    async findById(id) {
      return fromDoc<RegularMedicine>(await items.findOne({ _id: id }, so(ctx)));
    },
    async listByCustomer(customerId) {
      return fromDocs<RegularMedicine>(await items.find({ customerId }, so(ctx)).toArray()).sort((a, b) => compareNocase(a.medicineName, b.medicineName));
    },
    async listActiveWithCustomer() {
      const rows = await items
        .aggregate<Doc>(
          [
            { $match: { isActive: true } },
            { $lookup: { from: C.customers, localField: "customerId", foreignField: "_id", pipeline: [{ $project: { name: 1, phone: 1, isLoyal: 1 } }], as: "_c" } },
            { $unwind: "$_c" },
            { $match: { "_c.isLoyal": true } },
            { $addFields: { customerName: "$_c.name", customerPhone: "$_c.phone" } },
            { $project: { _c: 0 } },
          ],
          so(ctx),
        )
        .toArray();
      return fromDocs<RegularMedicineWithCustomer>(rows).sort((a, b) => compareNocase(a.customerName, b.customerName) || compareNocase(a.medicineName, b.medicineName));
    },
    async findActive(customerId, medicineId) {
      return fromDoc<RegularMedicine>(await items.findOne({ customerId, medicineId, isActive: true }, so(ctx)));
    },
    async create(data) {
      if (!(await col(ctx, C.customers).findOne({ _id: data.customerId }, so(ctx)))) throw foreignKeyError("regular_medicines.customer_id");
      if (!(await col(ctx, C.medicines).findOne({ _id: data.medicineId }, so(ctx)))) throw foreignKeyError("regular_medicines.medicine_id");
      const now = nowISO();
      const doc = withDefaults(nullify({ ...data, _id: newId(), createdAt: now, updatedAt: now } as Doc, ["dosePerDay", "notes"]), { isActive: true });
      await items.insertOne(doc, so(ctx));
      return fromDoc<RegularMedicine>(doc)!;
    },
    async update(id, data) {
      const row = await items.findOneAndUpdate({ _id: id }, { $set: stripUndefined({ ...data, updatedAt: nowISO() }) }, { ...so(ctx), returnDocument: "after" });
      return fromDoc<RegularMedicine>(row) as RegularMedicine;
    },
    async delete(id) {
      await items.deleteOne({ _id: id }, so(ctx));
    },
  };
}

/* ---------------------------------- Sales --------------------------------- */
function rangeFilter(range: DateRange): Document {
  const f: Document = {};
  if (range.fromISO) f.$gte = range.fromISO;
  if (range.toISO) f.$lte = range.toISO;
  return f;
}

const SALE_NULLABLE = ["customerId", "customerName", "customerPhone", "paymentReference"] as const;
const SALE_DEFAULTS = { itemDiscount: 0, discount: 0, vatPercent: 0, vatAmount: 0, dueAmount: 0, changeAmount: 0, status: "completed" };

export function saleRepo(ctx: MongoCtx): SaleRepository {
  const sales = col(ctx, C.sales);
  const items = col(ctx, C.saleItems);
  return {
    async create(data, lines) {
      const doc = withDefaults(nullify({ ...data, _id: newId(), createdAt: data.createdAt || nowISO() } as Doc, SALE_NULLABLE), SALE_DEFAULTS);
      await sales.insertOne(doc, so(ctx));
      if (lines.length) {
        await items.insertMany(
          lines.map((l) => withDefaults({ ...l, _id: newId(), saleId: doc._id } as Doc, { discount: 0 })),
          so(ctx),
        );
      }
      return fromDoc<Sale>(doc)!;
    },
    async findById(id) {
      return fromDoc<Sale>(await sales.findOne({ _id: id }, so(ctx)));
    },
    async items(saleId) {
      return fromDocs<SaleItem>(await items.find({ saleId }, so(ctx)).toArray());
    },
    async list(q) {
      const { limit, offset, page, pageSize } = paginate(q.page, q.pageSize);
      const match: Document = {};
      const created = rangeFilter(q);
      if (Object.keys(created).length) match.createdAt = created;
      if (q.customerId) match.customerId = q.customerId;
      if (q.paymentMethod) match.paymentMethod = q.paymentMethod;
      if (q.userId) match.userId = q.userId;
      if (q.search?.trim()) {
        const rx = contains(q.search);
        match.$or = [{ invoiceNumber: rx }, { customerName: rx }, { customerPhone: rx }];
      }
      const total = await sales.countDocuments(match, so(ctx));
      const rows = await sales.find(match, so(ctx)).sort({ createdAt: -1 }).skip(offset).limit(limit).toArray();
      return { items: fromDocs<Sale>(rows), total, page, pageSize };
    },
    async listInRange(range) {
      const created = rangeFilter(range);
      const filter = Object.keys(created).length ? { createdAt: created } : {};
      return fromDocs<Sale>(await sales.find(filter, so(ctx)).sort({ createdAt: 1 }).toArray());
    },
    async itemsInRange(range) {
      const created = rangeFilter(range);
      const rows = await sales
        .aggregate<Doc>(
          [
            ...(Object.keys(created).length ? [{ $match: { createdAt: created } }] : []),
            { $project: { createdAt: 1 } },
            { $lookup: { from: C.saleItems, localField: "_id", foreignField: "saleId", as: "_i" } },
            { $unwind: "$_i" },
            { $replaceWith: { $mergeObjects: ["$_i", { createdAt: "$createdAt" }] } },
          ],
          so(ctx),
        )
        .toArray();
      return fromDocs<SaleItemWithDate>(rows);
    },
    async listDueByCustomer(customerId) {
      return fromDocs<Sale>(await sales.find({ customerId, dueAmount: { $gt: 0 } }, so(ctx)).sort({ createdAt: 1 }).toArray());
    },
    async listWithDue() {
      return fromDocs<Sale>(await sales.find({ dueAmount: { $gt: 0 } }, so(ctx)).sort({ createdAt: 1 }).toArray());
    },
    async updateDue(id, paidAmount, dueAmount) {
      await sales.updateOne({ _id: id }, { $set: { paidAmount, dueAmount } }, so(ctx));
    },
    async countByCustomer(customerId) {
      return sales.countDocuments({ customerId }, so(ctx));
    },
  };
}

export function paymentRepo(ctx: MongoCtx): PaymentRepository {
  const payments = col(ctx, C.payments);
  return {
    async create(data) {
      const doc = nullify({ ...data, _id: newId(), createdAt: data.createdAt || nowISO() } as Doc, ["saleId", "customerId", "reference"]);
      await payments.insertOne(doc, so(ctx));
      return fromDoc<Payment>(doc)!;
    },
    async listByCustomer(customerId) {
      return fromDocs<Payment>(await payments.find({ customerId }, so(ctx)).sort({ createdAt: -1 }).toArray());
    },
  };
}
