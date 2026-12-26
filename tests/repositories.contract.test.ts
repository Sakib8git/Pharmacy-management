/**
 * Repository contract tests: the SAME cases run against SQLite (temporary file)
 * and MongoDB (mongodb-memory-server replica set, so transactions work).
 *
 *   npm run test:contract
 *
 * Never touches data/pharmacy.db or any real MongoDB deployment.
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { openDatabase } from "../src/server/db/client";
import { seedDatabase } from "../src/server/db/seed";
import { getSeedStatus, seedMongo } from "../src/server/db/seed-mongo";
import { createLocalRepositories } from "../src/server/repositories/local";
import { createMongoRepositories } from "../src/server/repositories/mongodb";
import type { Repositories } from "../src/server/repositories/types";
import { addDaysKey, todayKey } from "../src/lib/dates";
import type { Branch, Category, Medicine } from "../src/types/domain";

/* ------------------------------ Driver setup ------------------------------ */
let replSet: MongoMemoryReplSet;
let mongoClient: MongoClient;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pharmacy-contract-"));

interface Instance {
  repos: Repositories;
  cleanup(): Promise<void>;
}

interface Driver {
  name: string;
  make(): Promise<Instance>;
  /** Seeds demo data the way the app does for this driver. */
  seeded(): Promise<Instance & { raw?: { seedStatus(): Promise<string> } }>;
}

const sqliteDriver: Driver = {
  name: "sqlite",
  async make() {
    const file = path.join(tmpDir, `${randomUUID()}.db`);
    const handle = openDatabase(file);
    return {
      repos: createLocalRepositories(handle),
      async cleanup() {
        handle.sqlite.close();
        for (const s of ["", "-wal", "-shm"]) fs.rmSync(file + s, { force: true });
      },
    };
  },
  async seeded() {
    const inst = await this.make();
    await seedDatabase(inst.repos);
    return inst;
  },
};

const mongoDriver: Driver = {
  name: "mongodb",
  async make() {
    const dbName = `contract_${randomUUID().slice(0, 8)}`;
    const repos = await createMongoRepositories({ client: mongoClient, dbName });
    return { repos, cleanup: async () => void (await mongoClient.db(dbName).dropDatabase()) };
  },
  async seeded() {
    const dbName = `contract_seed_${randomUUID().slice(0, 8)}`;
    const db = mongoClient.db(dbName);
    await seedMongo(db);
    const repos = await createMongoRepositories({ client: mongoClient, dbName });
    return { repos, cleanup: async () => void (await db.dropDatabase()), raw: { seedStatus: () => getSeedStatus(db) } };
  },
};

before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
  mongoClient = new MongoClient(replSet.getUri());
  await mongoClient.connect();
});

after(async () => {
  await mongoClient?.close();
  await replSet?.stop();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

/* -------------------------------- Fixtures -------------------------------- */
const today = todayKey();

function medicineData(overrides: Partial<Medicine>): Omit<Medicine, "id" | "createdAt" | "updatedAt"> {
  return {
    name: "Unnamed",
    genericName: null,
    brandName: null,
    manufacturer: null,
    categoryId: null,
    strength: null,
    dosageForm: "Tablet",
    description: null,
    imageKey: null,
    unitType: "tablet",
    packUnit: null,
    packSize: 1,
    purchasePrice: 0,
    sellingPrice: 100,
    discountPercent: 0,
    minStock: 10,
    barcode: null,
    isActive: true,
    ...overrides,
  };
}

interface Fixture {
  branch: Branch;
  catA: Category;
  catB: Category;
  m: Record<"alpha" | "bravo" | "charlie" | "delta" | "echo", Medicine>;
}

async function fixture(r: Repositories): Promise<Fixture> {
  const branch = await r.branches.create({ name: "Main", address: null, phone: null, isDefault: true });
  const catA = await r.categories.create({ name: "A", description: null });
  const catB = await r.categories.create({ name: "B", description: "second" });
  const alpha = await r.medicines.create(medicineData({ name: "alpha", categoryId: catA.id, brandName: "X", sellingPrice: 500, minStock: 10, barcode: "111", genericName: "Alphacaine" }));
  const bravo = await r.medicines.create(medicineData({ name: "Bravo", categoryId: catA.id, brandName: "Y", sellingPrice: 300, minStock: 10, manufacturer: "Acme Labs" }));
  const charlie = await r.medicines.create(medicineData({ name: "charlie", categoryId: catB.id, brandName: "X", sellingPrice: 100, minStock: 5 }));
  const delta = await r.medicines.create(medicineData({ name: "Delta", sellingPrice: 900, minStock: 0 }));
  const echo = await r.medicines.create(medicineData({ name: "Echo", isActive: false }));
  const batch = (medicineId: string, batchNumber: string, quantity: number, expiryDate: string, createdAt?: string) =>
    r.batches.create({ medicineId, branchId: branch.id, batchNumber, quantity, initialQuantity: quantity, purchasePrice: 50, mfgDate: null, expiryDate, supplierId: null, createdAt });
  await batch(alpha.id, "A1", 5, addDaysKey(today, 100));
  await batch(bravo.id, "B-LATE", 20, addDaysKey(today, 200));
  await batch(bravo.id, "B-SOON", 50, addDaysKey(today, 30));
  await batch(bravo.id, "B-EXP", 7, addDaysKey(today, -5));
  await batch(delta.id, "D0", 0, addDaysKey(today, 10));
  return { branch, catA, catB, m: { alpha, bravo, charlie, delta, echo } };
}

const names = (items: { name: string }[]) => items.map((i) => i.name);
const q = (f: Fixture, extra: Record<string, unknown> = {}) => ({ branchId: f.branch.id, today, page: 1, pageSize: 50, ...extra });

/* --------------------------------- Cases ---------------------------------- */
for (const driver of [sqliteDriver, mongoDriver]) {
  describe(`repository contract: ${driver.name}`, () => {
    const withRepos = async (fn: (r: Repositories) => Promise<void>) => {
      const inst = await driver.make();
      try {
        await fn(inst.repos);
      } finally {
        await inst.cleanup();
      }
    };

    it("users and branches: CRUD, lowercase email, defaults, foreign key", () =>
      withRepos(async (r) => {
        const b = await r.branches.create({ name: "Main", address: null, phone: null, isDefault: true });
        assert.equal((await r.branches.getDefault()).id, b.id);
        const u = await r.users.create({ name: "Zed", email: "  Admin@X.COM ", role: "admin", isActive: true, branchId: b.id, passwordHash: "h" });
        assert.equal(u.email, "admin@x.com");
        assert.equal(u.lastLoginAt, null);
        assert.equal((u as unknown as Record<string, unknown>).passwordHash, undefined);
        assert.equal((await r.users.findByEmailWithSecret("ADMIN@x.com"))?.passwordHash, "h");
        await r.users.create({ name: "amy", email: "amy@x.com", role: "viewer", isActive: true, branchId: b.id, passwordHash: "h" });
        assert.deepEqual(names(await r.users.list()), ["Zed", "amy"]); // binary order, like SQLite ORDER BY name
        const updated = await r.users.update(u.id, { role: "manager", email: "NEW@x.com" });
        assert.equal(updated.role, "manager");
        assert.equal(updated.email, "new@x.com");
        assert.equal(await r.users.countActiveAdmins(), 0);
        await r.users.touchLogin(u.id);
        assert.ok((await r.users.findById(u.id))?.lastLoginAt);
        await assert.rejects(r.users.create({ name: "dup", email: "new@x.com", role: "viewer", isActive: true, branchId: b.id, passwordHash: "h" }));
        await assert.rejects(r.users.create({ name: "orphan", email: "o@x.com", role: "viewer", isActive: true, branchId: "missing", passwordHash: "h" }));
        assert.equal(await r.users.findById("missing"), null);
      }));

    it("categories: counts, case-insensitive name lookup, delete nulls medicines", () =>
      withRepos(async (r) => {
        const f = await fixture(r);
        const list = await r.categories.list();
        assert.deepEqual(
          list.map((c) => [c.name, c.medicineCount]),
          [
            ["A", 2],
            ["B", 1],
          ],
        );
        assert.equal((await r.categories.findByName(" a "))?.id, f.catA.id);
        assert.equal(await r.categories.findByName("Z"), null);
        await assert.rejects(r.categories.create({ name: "A", description: null }));
        await r.categories.delete(f.catA.id);
        assert.equal((await r.medicines.findById(f.m.alpha.id))?.categoryId, null);
        assert.equal(await r.medicines.countByCategory(f.catA.id), 0);
      }));

    it("medicines: create/update/delete, nulls and defaults, category foreign key", () =>
      withRepos(async (r) => {
        const f = await fixture(r);
        const m = await r.medicines.findById(f.m.charlie.id);
        assert.equal(m?.genericName, null);
        assert.equal(m?.packSize, 1);
        assert.equal(m?.isActive, true);
        const u = await r.medicines.update(f.m.charlie.id, { sellingPrice: 250, genericName: "Chl" });
        assert.equal(u.sellingPrice, 250);
        assert.equal(u.genericName, "Chl");
        assert.equal(u.name, "charlie");
        assert.equal((await r.medicines.findByBarcode(" 111 "))?.id, f.m.alpha.id);
        await assert.rejects(r.medicines.create(medicineData({ name: "bad", categoryId: "nope" })));
        await r.medicines.delete(f.m.bravo.id);
        assert.equal(await r.medicines.findById(f.m.bravo.id), null);
        assert.equal((await r.batches.listByMedicine(f.m.bravo.id, f.branch.id)).length, 0);
      }));

    it("medicine search: filters, sorting, pagination, stock figures", () =>
      withRepos(async (r) => {
        const f = await fixture(r);
        const s = (extra: Record<string, unknown>) => r.medicines.search(q(f, extra));
        assert.deepEqual(names((await s({})).items), ["alpha", "Bravo", "charlie", "Delta"]);
        assert.equal((await s({})).total, 4);
        assert.deepEqual(names((await s({ dir: "desc" })).items), ["Delta", "charlie", "Bravo", "alpha"]);
        assert.deepEqual(names((await s({ sort: "price", dir: "desc" })).items), ["Delta", "alpha", "Bravo", "charlie"]);
        const byStock = (await s({ sort: "stock" })).items;
        const zeroTie = [f.m.charlie, f.m.delta].sort((a, b) => (a.id < b.id ? -1 : 1)).map((x) => x.name);
        assert.deepEqual(names(byStock), [...zeroTie, "alpha", "Bravo"]);
        assert.deepEqual(names((await s({ sort: "expiry" })).items), ["Bravo", "alpha", ...zeroTie]);
        assert.deepEqual(names((await s({ sort: "expiry", dir: "desc" })).items), ["alpha", "Bravo", ...zeroTie]);
        assert.deepEqual(names((await s({ search: "BRAV" })).items), ["Bravo"]);
        assert.deepEqual(names((await s({ search: "caine" })).items), ["alpha"]);
        assert.deepEqual(names((await s({ search: "acme" })).items), ["Bravo"]);
        assert.deepEqual(names((await s({ search: "111" })).items), ["alpha"]);
        assert.deepEqual(names((await s({ search: "%" })).items), []);
        assert.deepEqual(names((await s({ search: "a.p" })).items), []);
        assert.deepEqual(names((await s({ categoryId: f.catA.id })).items), ["alpha", "Bravo"]);
        assert.deepEqual(names((await s({ brand: "X" })).items), ["alpha", "charlie"]);
        assert.deepEqual(names((await s({ stockStatus: "out" })).items).sort(), ["Delta", "charlie"]);
        assert.deepEqual(names((await s({ stockStatus: "low" })).items), ["alpha"]);
        assert.deepEqual(names((await s({ stockStatus: "in" })).items), ["Bravo"]);
        assert.deepEqual(names((await s({ archived: true })).items), ["Echo"]);
        const page2 = await s({ page: 2, pageSize: 2 });
        assert.deepEqual(names(page2.items), ["charlie", "Delta"]);
        assert.deepEqual([page2.total, page2.page, page2.pageSize], [4, 2, 2]);
        assert.deepEqual(names((await s({ page: 9, pageSize: 2 })).items), []);

        const bravo = await r.medicines.findWithStock(f.m.bravo.id, f.branch.id, today);
        assert.deepEqual(
          [bravo?.stock, bravo?.expiredStock, bravo?.nearestExpiry, bravo?.batchCount, bravo?.categoryName],
          [70, 7, addDaysKey(today, 30), 3, "A"],
        );
        const delta = await r.medicines.findWithStock(f.m.delta.id, f.branch.id, today);
        assert.deepEqual([delta?.stock, delta?.nearestExpiry, delta?.batchCount, delta?.categoryName], [0, null, 0, null]);
        assert.deepEqual(names(await r.medicines.listAllWithStock(f.branch.id, today)), ["alpha", "Bravo", "charlie", "Delta"]);
        assert.deepEqual(await r.medicines.listBrands(), ["X", "Y"]);
      }));

    it("batches: FEFO order excludes expired and empty; expiry listing joins medicines", () =>
      withRepos(async (r) => {
        const f = await fixture(r);
        const sellable = await r.batches.listSellable(f.m.bravo.id, f.branch.id, today);
        assert.deepEqual(
          sellable.map((b) => b.batchNumber),
          ["B-SOON", "B-LATE"],
        );
        assert.deepEqual(await r.batches.listSellable(f.m.delta.id, f.branch.id, today), []);
        const expired = await r.batches.listWithMedicine({ branchId: f.branch.id, inStockOnly: true, expiryOnOrBefore: today });
        assert.deepEqual(
          expired.map((b) => [b.batchNumber, b.medicineName, b.unitType]),
          [["B-EXP", "Bravo", "tablet"]],
        );
        const soon = await r.batches.listWithMedicine({ branchId: f.branch.id, inStockOnly: true, expiryAfter: today, expiryOnOrBefore: addDaysKey(today, 120) });
        assert.deepEqual(
          soon.map((b) => b.batchNumber),
          ["B-SOON", "A1"],
        );
        assert.deepEqual((await r.batches.listWithMedicine({ branchId: f.branch.id, search: "b-l" })).map((b) => b.batchNumber), ["B-LATE"]);
        assert.equal((await r.batches.findByNumber(f.m.bravo.id, f.branch.id, " B-SOON "))?.quantity, 50);
        await assert.rejects(r.batches.create({ medicineId: f.m.bravo.id, branchId: f.branch.id, batchNumber: "B-SOON", quantity: 1, initialQuantity: 1, purchasePrice: 1, mfgDate: null, expiryDate: today, supplierId: null }));
        await assert.rejects(r.batches.create({ medicineId: "missing", branchId: f.branch.id, batchNumber: "Z", quantity: 1, initialQuantity: 1, purchasePrice: 1, mfgDate: null, expiryDate: today, supplierId: null }));
        const inc = await r.batches.increment(sellable[0].id, 5, { addToInitial: true, purchasePrice: 77 });
        assert.deepEqual([inc.quantity, inc.initialQuantity, inc.purchasePrice], [55, 55, 77]);
      }));

    it("batches: insufficient stock returns null and leaves quantity unchanged", () =>
      withRepos(async (r) => {
        const f = await fixture(r);
        const b = (await r.batches.findByNumber(f.m.alpha.id, f.branch.id, "A1"))!;
        assert.equal(await r.batches.decrement(b.id, 6), null);
        assert.equal((await r.batches.findById(b.id))?.quantity, 5);
        assert.equal((await r.batches.decrement(b.id, 5))?.quantity, 0);
        assert.equal(await r.batches.decrement(b.id, 1), null);
      }));

    it("batches: two concurrent decrements of the last unit — exactly one wins", () =>
      withRepos(async (r) => {
        const f = await fixture(r);
        const b = (await r.batches.findByNumber(f.m.alpha.id, f.branch.id, "A1"))!;
        await r.batches.decrement(b.id, 4); // 1 left
        const results = await Promise.all([r.batches.decrement(b.id, 1), r.batches.decrement(b.id, 1)]);
        assert.equal(results.filter(Boolean).length, 1);
        assert.equal((await r.batches.findById(b.id))?.quantity, 0);

        // Same race inside transactions (as the POS does): one commits, the other fails and rolls back.
        await r.batches.increment(b.id, 1);
        const sell = () =>
          r.transaction(async (tx) => {
            const updated = await tx.batches.decrement(b.id, 1);
            if (!updated) throw new Error("insufficient");
            await tx.movements.create({ branchId: f.branch.id, medicineId: f.m.alpha.id, batchId: b.id, type: "sale", quantity: -1, balanceAfter: updated.quantity, reason: null, refType: null, refId: null, userId: "u", userName: "U" });
            return updated.quantity;
          });
        const settled = await Promise.allSettled([sell(), sell()]);
        assert.equal(settled.filter((s) => s.status === "fulfilled").length, 1);
        assert.equal((await r.batches.findById(b.id))?.quantity, 0);
        assert.equal(await r.movements.countForMedicine(f.m.alpha.id), 1);
      }));

    it("counters: concurrent next() values are unique and sequential", () =>
      withRepos(async (r) => {
        const values = await Promise.all(Array.from({ length: 25 }, () => r.counters.next("invoice:2026")));
        assert.deepEqual([...values].sort((a, b) => a - b), Array.from({ length: 25 }, (_, i) => i + 1));
        assert.equal(await r.counters.next("other"), 1);
      }));

    it("unique nullable fields: many null barcodes/phones allowed, duplicates rejected", () =>
      withRepos(async (r) => {
        await r.medicines.create(medicineData({ name: "n1" }));
        await r.medicines.create(medicineData({ name: "n2" }));
        await r.medicines.create(medicineData({ name: "b1", barcode: "999" }));
        await assert.rejects(r.medicines.create(medicineData({ name: "b2", barcode: "999" })));
        await r.customers.create({ name: "c1", phone: null, address: null });
        await r.customers.create({ name: "c2", phone: null, address: null });
        await r.customers.create({ name: "c3", phone: "0171", address: null });
        await assert.rejects(r.customers.create({ name: "c4", phone: "0171", address: null }));
      }));

    it("transactions: errors roll back every write", () =>
      withRepos(async (r) => {
        await assert.rejects(
          r.transaction(async (tx) => {
            await tx.categories.create({ name: "temp", description: null });
            await tx.counters.next("k");
            throw new Error("boom");
          }),
          /boom/,
        );
        assert.equal(await r.categories.findByName("temp"), null);
        assert.equal(await r.counters.next("k"), 1);
        const value = await r.transaction(async (tx) => (await tx.categories.create({ name: "kept", description: null })).name);
        assert.equal(value, "kept");
      }));

    it("transactions: nested calls join the outer transaction", () =>
      withRepos(async (r) => {
        await assert.rejects(
          r.transaction(async (tx) => {
            await tx.transaction(async (inner) => {
              await inner.categories.create({ name: "inner", description: null });
            });
            assert.ok(await tx.categories.findByName("inner"), "inner write visible inside outer transaction");
            throw new Error("outer fails");
          }),
          /outer fails/,
        );
        assert.equal(await r.categories.findByName("inner"), null);
        const result = await r.transaction((tx) => tx.transaction(async (inner) => (await inner.categories.create({ name: "both", description: null })).id));
        assert.ok(await r.categories.findById(result));
      }));

    it("suppliers & purchases: totals, filters, delete refused while purchases exist", () =>
      withRepos(async (r) => {
        const f = await fixture(r);
        const s1 = await r.suppliers.create({ name: "beta Traders", companyName: "Beta", phone: null, email: null, address: null });
        const s2 = await r.suppliers.create({ name: "Alpha Supply", companyName: null, phone: "0199", email: "a@x.com", address: null });
        const p = await r.purchases.create(
          { branchId: f.branch.id, purchaseNumber: "PUR-1", supplierId: s1.id, supplierInvoice: "SI-9", purchaseDate: today, subtotal: 1000, discount: 0, total: 1000, paidAmount: 400, paymentStatus: "partial", notes: null, userId: "u" },
          [{ medicineId: f.m.alpha.id, batchId: "b", medicineName: "alpha", batchNumber: "A1", quantity: 10, unitCost: 100, mfgDate: null, expiryDate: today, lineTotal: 1000 }],
        );
        await r.purchases.create({ branchId: f.branch.id, purchaseNumber: "PUR-2", supplierId: s1.id, supplierInvoice: null, purchaseDate: addDaysKey(today, -3), subtotal: 500, discount: 0, total: 500, paidAmount: 500, paymentStatus: "paid", notes: null, userId: "u" }, []);
        await assert.rejects(r.purchases.create({ branchId: f.branch.id, purchaseNumber: "PUR-3", supplierId: "missing", supplierInvoice: null, purchaseDate: today, subtotal: 1, discount: 0, total: 1, paidAmount: 0, paymentStatus: "unpaid", notes: null, userId: "u" }, []));
        const totals = await r.suppliers.listWithTotals();
        assert.deepEqual(
          totals.map((s) => [s.name, s.purchaseCount, s.totalPurchase, s.paidAmount, s.outstanding]),
          [
            ["Alpha Supply", 0, 0, 0, 0],
            ["beta Traders", 2, 1500, 900, 600],
          ],
        );
        assert.deepEqual(names(await r.suppliers.listWithTotals("0199")), ["Alpha Supply"]);
        const found = await r.purchases.findById(p.id);
        assert.deepEqual([found?.supplierName, found?.itemCount], ["beta Traders", 1]);
        const list = await r.purchases.list({ page: 1, pageSize: 10 });
        assert.deepEqual(list.items.map((x) => x.purchaseNumber), ["PUR-1", "PUR-2"]);
        assert.equal((await r.purchases.list({ page: 1, pageSize: 10, status: "paid" })).total, 1);
        assert.equal((await r.purchases.list({ page: 1, pageSize: 10, search: "si-9" })).total, 1);
        assert.equal((await r.purchases.list({ page: 1, pageSize: 10, search: "BETA" })).total, 2);
        assert.equal((await r.purchases.list({ page: 1, pageSize: 10, fromISO: today, toISO: today })).total, 1);
        assert.deepEqual((await r.purchases.listByDate(addDaysKey(today, -7), today)).map((x) => x.purchaseNumber), ["PUR-2", "PUR-1"]);
        await r.purchases.updatePayment(p.id, 1000, "paid");
        assert.equal((await r.suppliers.findWithTotals(s1.id))?.outstanding, 0);
        await r.supplierPayments.create({ supplierId: s1.id, purchaseId: p.id, amount: 600, method: "cash", note: null, userId: "u" });
        assert.equal((await r.supplierPayments.listBySupplier(s1.id)).length, 1);
        await assert.rejects(r.suppliers.delete(s1.id));
        assert.ok(await r.suppliers.findById(s1.id));
        await r.suppliers.delete(s2.id);
        assert.equal(await r.suppliers.findById(s2.id), null);
      }));

    it("sales, payments and customers: totals, ranges, dues, items by date", () =>
      withRepos(async (r) => {
        const f = await fixture(r);
        const c = await r.customers.create({ name: "Karim", phone: "01711", address: null });
        await r.customers.create({ name: "abdul", phone: null, address: "Dhaka" });
        const base = {
          branchId: f.branch.id, customerName: null, customerPhone: null, subtotal: 1000, itemDiscount: 0, discount: 0, vatPercent: 0, vatAmount: 0, total: 1000,
          changeAmount: 0, paymentMethod: "cash" as const, paymentReference: null, totalCost: 600, profit: 400, status: "completed" as const, userId: "u", userName: "U",
        };
        const t1 = new Date(Date.now() - 2 * 86400000).toISOString();
        const t2 = new Date(Date.now() - 86400000).toISOString();
        const line = { medicineId: f.m.alpha.id, batchId: "b", medicineName: "alpha", batchNumber: "A1", expiryDate: today, quantity: 2, unitPrice: 500, unitCost: 300, discount: 0, lineTotal: 1000 };
        const s1 = await r.sales.create({ ...base, invoiceNumber: "INV-1", customerId: c.id, customerName: "Karim", paidAmount: 600, dueAmount: 400, createdAt: t1 }, [line]);
        await r.sales.create({ ...base, invoiceNumber: "INV-2", customerId: c.id, customerName: "Karim", paidAmount: 1000, dueAmount: 0, paymentMethod: "card", createdAt: t2 }, [line, line]);
        await r.sales.create({ ...base, invoiceNumber: "INV-3", customerId: null, paidAmount: 1000, dueAmount: 0 }, []);
        await assert.rejects(r.sales.create({ ...base, invoiceNumber: "INV-3", customerId: null, paidAmount: 1, dueAmount: 0 }, []));

        const list = await r.sales.list({ page: 1, pageSize: 2 });
        assert.deepEqual([list.items.map((s) => s.invoiceNumber), list.total], [["INV-3", "INV-2"], 3]);
        assert.equal((await r.sales.list({ page: 1, pageSize: 10, search: "karim" })).total, 2);
        assert.equal((await r.sales.list({ page: 1, pageSize: 10, paymentMethod: "card" })).total, 1);
        assert.deepEqual((await r.sales.listInRange({ fromISO: t1, toISO: t2 })).map((s) => s.invoiceNumber), ["INV-1", "INV-2"]);
        const items = await r.sales.itemsInRange({ fromISO: t1, toISO: t2 });
        assert.equal(items.length, 3);
        assert.ok(items.every((i) => i.createdAt === t1 || i.createdAt === t2));
        assert.deepEqual((await r.sales.listDueByCustomer(c.id)).map((s) => s.invoiceNumber), ["INV-1"]);
        await r.sales.updateDue(s1.id, 1000, 0);
        assert.equal((await r.sales.listDueByCustomer(c.id)).length, 0);
        assert.equal(await r.sales.countByCustomer(c.id), 2);
        assert.equal((await r.sales.items(s1.id)).length, 1);

        const totals = await r.customers.listWithTotals();
        assert.deepEqual(
          totals.map((x) => [x.name, x.saleCount, x.totalPurchases, x.outstanding, x.lastPurchaseAt]),
          [
            ["abdul", 0, 0, 0, null],
            ["Karim", 2, 2000, 0, t2],
          ],
        );
        assert.deepEqual(names(await r.customers.list("017")), ["Karim"]);
        assert.equal((await r.customers.findByPhone("01711"))?.id, c.id);
        await r.payments.create({ saleId: null, customerId: c.id, type: "due_collection", amount: 400, method: "cash", reference: null, userId: "u" });
        assert.equal((await r.payments.listByCustomer(c.id))[0].saleId, null);
      }));

    it("movements, expenses, activity, settings", () =>
      withRepos(async (r) => {
        const f = await fixture(r);
        const b = (await r.batches.findByNumber(f.m.bravo.id, f.branch.id, "B-SOON"))!;
        for (let i = 0; i < 3; i++) {
          await r.movements.create({ branchId: f.branch.id, medicineId: f.m.bravo.id, batchId: b.id, type: i ? "sale" : "purchase", quantity: i ? -1 : 50, balanceAfter: 50 - i, reason: i ? `Sale INV-${i}` : "Purchase", refType: null, refId: null, userId: "u", userName: "U", createdAt: new Date(Date.now() - (3 - i) * 1000).toISOString() });
        }
        const mv = await r.movements.list({ branchId: f.branch.id, page: 1, pageSize: 2 });
        assert.deepEqual([mv.total, mv.items.map((m) => m.reason), mv.items[0].medicineName, mv.items[0].batchNumber], [3, ["Sale INV-2", "Sale INV-1"], "Bravo", "B-SOON"]);
        assert.equal((await r.movements.list({ branchId: f.branch.id, page: 1, pageSize: 10, type: "purchase" })).total, 1);
        assert.equal((await r.movements.list({ branchId: f.branch.id, page: 1, pageSize: 10, search: "b-soon" })).total, 3);

        for (const [date, amount, category] of [[addDaysKey(today, -1), 500, "Rent"], [today, 300, "Utilities"], [addDaysKey(today, -40), 100, "Rent"]] as const) {
          await r.expenses.create({ branchId: f.branch.id, userId: "u", category, amount, date, description: null });
        }
        const ex = await r.expenses.list({ page: 1, pageSize: 1, fromKey: addDaysKey(today, -7), toKey: today });
        assert.deepEqual([ex.total, ex.sum, ex.items[0].amount], [2, 800, 300]);
        assert.equal((await r.expenses.list({ page: 1, pageSize: 10, category: "Rent" })).sum, 600);
        assert.deepEqual((await r.expenses.listByDate(addDaysKey(today, -7), today)).map((e) => e.amount), [500, 300]);

        await r.activity.create({ action: "a", entityType: "medicine", entityId: null, description: "Added Napa", userId: null, userName: "System" });
        await r.activity.create({ action: "b", entityType: "sale", entityId: "s", description: "Sale done", userId: "u", userName: "Rakib" });
        assert.equal((await r.activity.list({ page: 1, pageSize: 10, search: "rakib" })).total, 1);
        assert.equal((await r.activity.list({ page: 1, pageSize: 10, entityType: "medicine" })).items[0].entityId, null);
        assert.equal((await r.activity.recent(1)).length, 1);

        assert.equal(await r.settings.get(f.branch.id), null);
        const { DEFAULT_SETTINGS } = await import("../src/server/services/settings-defaults");
        await r.settings.save(f.branch.id, DEFAULT_SETTINGS);
        await r.settings.save(f.branch.id, { ...DEFAULT_SETTINGS, vatPercent: 5 });
        assert.equal((await r.settings.get(f.branch.id))?.vatPercent, 5);
      }));

    it("seeding produces a complete, internally consistent demo database", async () => {
      const inst = await driver.seeded();
      try {
        const r = inst.repos;
        const branch = await r.branches.getDefault();
        assert.equal((await r.users.list()).length, 4);
        assert.equal((await r.categories.list()).length, 11);
        assert.equal((await r.suppliers.list()).length, 4);
        assert.equal((await r.customers.list()).length, 12);
        assert.equal((await r.customers.listLoyal()).length, 4);
        assert.equal((await r.regularMedicines.listActiveWithCustomer()).length, 8);
        const meds = await r.medicines.listAllWithStock(branch.id, today);
        assert.equal(meds.length, 50);
        assert.ok(meds.some((m) => m.stock === 0), "some medicine is out of stock");
        assert.ok(meds.some((m) => m.expiredStock > 0), "some expired stock exists");
        const sales = await r.sales.listInRange({});
        assert.ok(sales.length > 1000, `expected >1000 sales, got ${sales.length}`);
        const numbers = new Set(sales.map((s) => s.invoiceNumber));
        assert.equal(numbers.size, sales.length, "invoice numbers are unique");
        // Every batch's quantity equals the sum of its stock movements.
        const batches = await r.batches.listWithMedicine({ branchId: branch.id });
        const movements = await r.movements.list({ branchId: branch.id, page: 1, pageSize: 200 });
        assert.ok(movements.total > sales.length);
        for (const b of batches.slice(0, 12)) {
          let sum = 0;
          for (let page = 1; ; page++) {
            const mv = await r.movements.list({ branchId: branch.id, medicineId: b.medicineId, page, pageSize: 200 });
            sum += mv.items.filter((m) => m.batchId === b.id).reduce((s, m) => s + m.quantity, 0);
            if (page * 200 >= mv.total) break;
          }
          assert.equal(sum, b.quantity, `batch ${b.batchNumber} quantity matches its movements`);
        }
        assert.ok((await r.users.findByEmailWithSecret("admin@pharmacy.local"))?.passwordHash);
        if (inst.raw) assert.equal(await inst.raw.seedStatus(), "complete");
      } finally {
        await inst.cleanup();
      }
    });
  });
}

describe("mongodb seeding safety", () => {
  it("refuses to seed a database that already has data", async () => {
    const db = mongoClient.db(`contract_guard_${randomUUID().slice(0, 8)}`);
    await db.collection("users").insertOne({ _id: "x" as never, name: "existing" });
    await assert.rejects(seedMongo(db), /not empty/);
    assert.equal(await db.collection("medicines").countDocuments(), 0);
    assert.equal(await getSeedStatus(db), "none");
    await db.dropDatabase();
  });
});

/* ------------------------- Inventory service (both drivers) ------------------------- */
for (const driver of [sqliteDriver, mongoDriver]) {
  describe(`inventory service: ${driver.name}`, () => {
    const withCtx = async (fn: (ctx: import("../src/server/auth/current-user").ServiceContext, f: Fixture) => Promise<void>) => {
      const inst = await driver.make();
      try {
        const f = await fixture(inst.repos);
        const user = await inst.repos.users.create({ name: "Manager", email: "m@x.com", role: "manager", isActive: true, branchId: f.branch.id, passwordHash: "h" });
        await fn({ user, branchId: f.branch.id, repos: inst.repos }, f);
      } finally {
        await inst.cleanup();
      }
    };

    it("stock in: new batch, existing batch, expiry rules, movement + activity", () =>
      withCtx(async (ctx, f) => {
        const { stockIn } = await import("../src/server/services/inventory.service");
        const r = ctx.repos;
        const created = await stockIn(ctx, { medicineId: f.m.charlie.id, batchNumber: "C1", quantity: 40, unitCost: 0, mfgDate: null, expiryDate: addDaysKey(today, 300), reason: null });
        assert.deepEqual([created.quantity, created.initialQuantity, created.purchasePrice], [40, 40, f.m.charlie.purchasePrice]);
        const topped = await stockIn(ctx, { medicineId: f.m.charlie.id, batchNumber: " c1 ".trim().toUpperCase(), quantity: 10, unitCost: 0, mfgDate: null, expiryDate: null, reason: "Found" });
        assert.deepEqual([topped.id, topped.quantity, topped.initialQuantity], [created.id, 50, 50]);
        await assert.rejects(stockIn(ctx, { medicineId: f.m.charlie.id, batchNumber: "C1", quantity: 1, unitCost: 0, mfgDate: null, expiryDate: addDaysKey(today, 5), reason: null }), /already exists/);
        await assert.rejects(stockIn(ctx, { medicineId: f.m.charlie.id, batchNumber: "C2", quantity: 1, unitCost: 0, mfgDate: null, expiryDate: today, reason: null }), /already expired/);
        await assert.rejects(stockIn(ctx, { medicineId: f.m.charlie.id, batchNumber: "C3", quantity: 1, unitCost: 0, mfgDate: null, expiryDate: null, reason: null }), /required/);
        const mv = await r.movements.list({ branchId: f.branch.id, medicineId: f.m.charlie.id, page: 1, pageSize: 10 });
        assert.deepEqual(mv.items.map((m) => [m.type, m.quantity, m.balanceAfter]).sort(), [["stock_in", 10, 50], ["stock_in", 40, 40]]);
        assert.equal((await r.activity.list({ page: 1, pageSize: 10, search: "Stock in" })).total, 2);
        assert.equal((await r.medicines.findWithStock(f.m.charlie.id, f.branch.id, today))?.stock, 50);
      }));

    it("stock out: never below zero, records reason", () =>
      withCtx(async (ctx, f) => {
        const { stockOut } = await import("../src/server/services/inventory.service");
        const b = (await ctx.repos.batches.findByNumber(f.m.alpha.id, f.branch.id, "A1"))!;
        await assert.rejects(stockOut(ctx, { batchId: b.id, quantity: 6, reason: "Damaged" }), /Only 5/);
        assert.equal((await ctx.repos.batches.findById(b.id))?.quantity, 5);
        assert.equal(await ctx.repos.movements.countForMedicine(f.m.alpha.id), 0);
        const after = await stockOut(ctx, { batchId: b.id, quantity: 2, reason: "Damaged" });
        assert.equal(after.quantity, 3);
        const [mv] = (await ctx.repos.movements.list({ branchId: f.branch.id, medicineId: f.m.alpha.id, page: 1, pageSize: 5 })).items;
        assert.deepEqual([mv.type, mv.quantity, mv.balanceAfter, mv.reason, mv.userName], ["stock_out", -2, 3, "Damaged", "Manager"]);
        await assert.rejects(stockOut(ctx, { batchId: "missing", quantity: 1, reason: "x" }), /not found/);
      }));

    it("adjustment: sets counted quantity and records the difference", () =>
      withCtx(async (ctx, f) => {
        const { adjustStock } = await import("../src/server/services/inventory.service");
        const b = (await ctx.repos.batches.findByNumber(f.m.bravo.id, f.branch.id, "B-SOON"))!;
        assert.equal((await adjustStock(ctx, { batchId: b.id, countedQuantity: 46, reason: "Physical count" })).quantity, 46);
        assert.equal((await adjustStock(ctx, { batchId: b.id, countedQuantity: 60, reason: "Found stock" })).quantity, 60);
        await assert.rejects(adjustStock(ctx, { batchId: b.id, countedQuantity: 60, reason: "x" }), /nothing to adjust/);
        const items = (await ctx.repos.movements.list({ branchId: f.branch.id, type: "adjustment", page: 1, pageSize: 5 })).items;
        assert.deepEqual(items.map((m) => [m.quantity, m.balanceAfter]).sort((a, b) => a[1] - b[1]), [[-4, 46], [14, 60]]);
      }));

    it("expired write-off: only expired batches, removes everything, buckets update", () =>
      withCtx(async (ctx, f) => {
        const { writeOffExpired, getExpiryOverview } = await import("../src/server/services/inventory.service");
        const before = await getExpiryOverview(ctx);
        assert.deepEqual(before.buckets.expired.map((b) => b.batchNumber), ["B-EXP"]);
        assert.deepEqual(before.buckets["30"].map((b) => b.batchNumber), ["B-SOON"]);
        assert.equal(before.summary.find((s) => s.key === "expired")?.value, 7 * 50);
        const soon = (await ctx.repos.batches.findByNumber(f.m.bravo.id, f.branch.id, "B-SOON"))!;
        await assert.rejects(writeOffExpired(ctx, soon.id), /not expired/);
        const exp = before.buckets.expired[0];
        assert.deepEqual(await writeOffExpired(ctx, exp.id), { quantity: 7, value: 350 });
        await assert.rejects(writeOffExpired(ctx, exp.id), /no stock left/);
        assert.equal((await getExpiryOverview(ctx)).buckets.expired.length, 0);
        assert.equal((await ctx.repos.medicines.findWithStock(f.m.bravo.id, f.branch.id, today))?.expiredStock, 0);
        assert.equal((await ctx.repos.movements.list({ branchId: f.branch.id, type: "expired_removal", page: 1, pageSize: 5 })).items[0].quantity, -7);
      }));
  });
}

/* ---------------------- Sales & purchases services (both drivers) ---------------------- */
for (const driver of [sqliteDriver, mongoDriver]) {
  describe(`sales & purchases services: ${driver.name}`, () => {
    type Ctx = import("../src/server/auth/current-user").ServiceContext;
    const withCtx = async (fn: (ctx: Ctx, f: Fixture) => Promise<void>) => {
      const inst = await driver.make();
      try {
        const f = await fixture(inst.repos);
        const user = await inst.repos.users.create({ name: "Cashier", email: "c@x.com", role: "salesman", isActive: true, branchId: f.branch.id, passwordHash: "h" });
        await fn({ user, branchId: f.branch.id, repos: inst.repos }, f);
      } finally {
        await inst.cleanup();
      }
    };
    const sale = (lines: { medicineId: string; unit?: "unit" | "pack"; quantity: number }[], extra: Partial<import("../src/server/services/sale.service").CompleteSaleInput> = {}) => ({
      lines: lines.map((l) => ({ unit: "unit" as const, ...l })),
      discount: null,
      paymentMethod: "cash" as const,
      paymentReference: null,
      amountReceived: 100_000_000,
      payInFull: true,
      customer: null,
      ...extra,
    });

    it("sale: FEFO across batches, expired stock skipped, movements, payment, invoice numbers", () =>
      withCtx(async (ctx, f) => {
        const { completeSale, getSaleDetail } = await import("../src/server/services/sale.service");
        const s = await completeSale(ctx, sale([{ medicineId: f.m.bravo.id, quantity: 60 }], { amountReceived: 20_000 }));
        assert.match(s.invoiceNumber, /^INV-\d{4}-000001$/);
        assert.deepEqual([s.subtotal, s.total, s.paidAmount, s.changeAmount, s.dueAmount], [18_000, 18_000, 18_000, 2_000, 0]);
        assert.equal(s.totalCost, 60 * 50);
        const detail = await getSaleDetail(ctx, s.id);
        assert.deepEqual(detail!.items.map((i) => [i.batchNumber, i.quantity]).sort(), [["B-LATE", 10], ["B-SOON", 50]]);
        const byNum = async (n: string) => (await ctx.repos.batches.findByNumber(f.m.bravo.id, f.branch.id, n))!.quantity;
        assert.deepEqual([await byNum("B-SOON"), await byNum("B-LATE"), await byNum("B-EXP")], [0, 10, 7]);
        const mv = await ctx.repos.movements.list({ branchId: f.branch.id, type: "sale", page: 1, pageSize: 10 });
        assert.deepEqual(mv.items.map((m) => [m.batchNumber, m.quantity, m.balanceAfter, m.refId]).sort(), [["B-LATE", -10, 10, s.id], ["B-SOON", -50, 0, s.id]]);
        const s2 = await completeSale(ctx, sale([{ medicineId: f.m.alpha.id, quantity: 1 }]));
        assert.match(s2.invoiceNumber, /-000002$/);
        assert.equal((await ctx.repos.sales.list({ page: 1, pageSize: 5 })).total, 2);
      }));

    it("sale: insufficient (non-expired) stock rolls everything back", () =>
      withCtx(async (ctx, f) => {
        const { completeSale } = await import("../src/server/services/sale.service");
        // 70 sellable (+7 expired). Asking for 71 must fail, and the alpha line before it must not be sold either.
        await assert.rejects(completeSale(ctx, sale([{ medicineId: f.m.alpha.id, quantity: 2 }, { medicineId: f.m.bravo.id, quantity: 71 }])), /only 70 available/);
        assert.equal((await ctx.repos.batches.findByNumber(f.m.alpha.id, f.branch.id, "A1"))!.quantity, 5);
        assert.equal((await ctx.repos.batches.findByNumber(f.m.bravo.id, f.branch.id, "B-SOON"))!.quantity, 50);
        assert.equal((await ctx.repos.sales.list({ page: 1, pageSize: 5 })).total, 0);
        assert.equal(await ctx.repos.counters.next("invoice:" + new Date().getFullYear()), 1, "invoice counter rolled back too");
        // Two lines of the same medicine share the same stock pool.
        await assert.rejects(completeSale(ctx, sale([{ medicineId: f.m.alpha.id, quantity: 3 }, { medicineId: f.m.alpha.id, quantity: 3 }])), /Not enough stock/);
        await assert.rejects(completeSale(ctx, sale([{ medicineId: f.m.charlie.id, quantity: 1 }])), /only 0 available/);
      }));

    it("sale: pack units convert to base units", () =>
      withCtx(async (ctx, f) => {
        const { completeSale } = await import("../src/server/services/sale.service");
        const pk = await ctx.repos.medicines.create(medicineData({ name: "Packed", packUnit: "strip", packSize: 10, sellingPrice: 120 }));
        await ctx.repos.batches.create({ medicineId: pk.id, branchId: f.branch.id, batchNumber: "P1", quantity: 25, initialQuantity: 25, purchasePrice: 90, mfgDate: null, expiryDate: addDaysKey(today, 400), supplierId: null });
        const s = await completeSale(ctx, sale([{ medicineId: pk.id, unit: "pack", quantity: 2 }, { medicineId: pk.id, quantity: 3 }]));
        assert.equal(s.subtotal, 23 * 120);
        assert.equal((await ctx.repos.batches.findByNumber(pk.id, f.branch.id, "P1"))!.quantity, 2);
        await assert.rejects(completeSale(ctx, sale([{ medicineId: pk.id, unit: "pack", quantity: 1 }])), /Not enough stock/);
        await assert.rejects(completeSale(ctx, sale([{ medicineId: f.m.alpha.id, unit: "pack", quantity: 1 }])), /not sold by pack/);
      }));

    it("sale: item discount, cart discount and VAT match the POS preview to the paisa", () =>
      withCtx(async (ctx, f) => {
        const { completeSale } = await import("../src/server/services/sale.service");
        const { computeTotals, percentOf } = await import("../src/server/services/pricing");
        const { DEFAULT_SETTINGS } = await import("../src/server/services/settings-defaults");
        await ctx.repos.settings.save(f.branch.id, { ...DEFAULT_SETTINGS, vatPercent: 5 });
        await ctx.repos.medicines.update(f.m.bravo.id, { discountPercent: 3.33 });
        const s = await completeSale(ctx, sale([{ medicineId: f.m.bravo.id, quantity: 60 }], { discount: { type: "percent", value: 10 } }));
        // What the POS computes client-side: one rounding per line.
        const gross = 60 * 300;
        const preview = computeTotals([{ quantity: 60, unitPrice: 300, unitCost: 0, discountPercent: 3.33, gross, discount: percentOf(gross, 3.33), lineTotal: 0, cost: 0 }], { type: "percent", value: 10 }, 5);
        assert.deepEqual([s.subtotal, s.itemDiscount, s.discount, s.vatAmount, s.total], [preview.subtotal, preview.itemDiscount, preview.discount, preview.vatAmount, preview.total]);
        const items = await ctx.repos.sales.items(s.id);
        assert.equal(items.reduce((a, i) => a + i.discount, 0), s.itemDiscount);
        assert.equal(s.profit, s.total - s.vatAmount - s.totalCost);
      }));

    it("sale: payment and due rules", () =>
      withCtx(async (ctx, f) => {
        const { completeSale } = await import("../src/server/services/sale.service");
        const line = [{ medicineId: f.m.alpha.id, quantity: 1 }]; // 500 paisa
        await assert.rejects(completeSale(ctx, sale(line, { amountReceived: 300, payInFull: false })), /needs a customer/);
        await assert.rejects(completeSale(ctx, sale(line, { amountReceived: 300, payInFull: true })), /less than the total/);
        await assert.rejects(completeSale(ctx, sale(line, { paymentMethod: "card", paymentReference: "T1", amountReceived: 900, payInFull: false })), /cannot exceed/);
        const credit = await completeSale(ctx, sale(line, { amountReceived: 200, payInFull: false, customer: { name: "Rahim", phone: "01700000000" } }));
        assert.deepEqual([credit.paidAmount, credit.dueAmount, credit.customerName], [200, 300, "Rahim"]);
        const again = await completeSale(ctx, sale(line, { customer: { name: "Different name", phone: "01700000000" } }));
        assert.equal(again.customerId, credit.customerId, "existing phone reuses the customer");
        const card = await completeSale(ctx, sale(line, { paymentMethod: "card", paymentReference: "APPR-9", amountReceived: 0, payInFull: true }));
        assert.deepEqual([card.paidAmount, card.changeAmount], [500, 0]);
        const c = await ctx.repos.customers.findWithTotals(credit.customerId!);
        assert.deepEqual([c?.saleCount, c?.outstanding], [2, 300]);
        assert.equal((await ctx.repos.payments.listByCustomer(credit.customerId!)).length, 2);
      }));

    it("sale: two concurrent checkouts of the last units never oversell", () =>
      withCtx(async (ctx, f) => {
        const { completeSale } = await import("../src/server/services/sale.service");
        const results = await Promise.allSettled([completeSale(ctx, sale([{ medicineId: f.m.alpha.id, quantity: 3 }])), completeSale(ctx, sale([{ medicineId: f.m.alpha.id, quantity: 3 }]))]);
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
        assert.equal((await ctx.repos.batches.findByNumber(f.m.alpha.id, f.branch.id, "A1"))!.quantity, 2);
        assert.equal((await ctx.repos.sales.list({ page: 1, pageSize: 5 })).total, 1);
      }));

    it("purchase: creates or tops up batches, converts packs, tracks supplier balance and payments", () =>
      withCtx(async (ctx, f) => {
        const { createPurchase, recordPurchasePayment, getPurchaseDetail } = await import("../src/server/services/purchase.service");
        const sup = await ctx.repos.suppliers.create({ name: "Rahim", companyName: "Dhaka Pharma", phone: null, email: null, address: null });
        const pk = await ctx.repos.medicines.create(medicineData({ name: "Packed", packUnit: "box", packSize: 20, purchasePrice: 100 }));
        const base = { supplierId: sup.id, supplierInvoice: "SI-1", purchaseDate: today, discount: 100, paymentMethod: "cash" as const, notes: null };
        const p = await createPurchase(ctx, {
          ...base,
          paidAmount: 1_000,
          lines: [
            { medicineId: pk.id, batchNumber: "BX1", unit: "pack", quantity: 3, unitCost: 2_500, mfgDate: null, expiryDate: addDaysKey(today, 500) },
            { medicineId: f.m.bravo.id, batchNumber: "B-LATE", unit: "unit", quantity: 30, unitCost: 55, mfgDate: null, expiryDate: addDaysKey(today, 200) },
          ],
        });
        assert.match(p.purchaseNumber, /^PUR-\d{4}-00001$/);
        assert.deepEqual([p.subtotal, p.total, p.paidAmount, p.paymentStatus], [3 * 2_500 + 30 * 55, 3 * 2_500 + 30 * 55 - 100, 1_000, "partial"]);
        const bx = (await ctx.repos.batches.findByNumber(pk.id, f.branch.id, "BX1"))!;
        assert.deepEqual([bx.quantity, bx.purchasePrice, bx.supplierId], [60, 125, sup.id]);
        assert.equal((await ctx.repos.medicines.findById(pk.id))!.purchasePrice, 125, "default cost follows the latest purchase");
        const late = (await ctx.repos.batches.findByNumber(f.m.bravo.id, f.branch.id, "B-LATE"))!;
        assert.deepEqual([late.quantity, late.initialQuantity], [50, 50]);
        const detail = await getPurchaseDetail(ctx, p.id);
        assert.deepEqual(detail!.items.map((i) => [i.batchNumber, i.quantity, i.unitCost, i.lineTotal]).sort(), [["B-LATE", 30, 55, 1_650], ["BX1", 60, 125, 7_500]]);
        assert.equal((await ctx.repos.movements.list({ branchId: f.branch.id, type: "purchase", page: 1, pageSize: 5 })).total, 2);
        let s = await ctx.repos.suppliers.findWithTotals(sup.id);
        assert.deepEqual([s?.purchaseCount, s?.outstanding], [1, p.total - 1_000]);

        await assert.rejects(recordPurchasePayment(ctx, { purchaseId: p.id, amount: p.total, method: "cash", note: null }), /exceeds/);
        await recordPurchasePayment(ctx, { purchaseId: p.id, amount: p.total - 1_000, method: "mobile_banking", note: "bKash" });
        assert.equal((await ctx.repos.purchases.findById(p.id))!.paymentStatus, "paid");
        s = await ctx.repos.suppliers.findWithTotals(sup.id);
        assert.equal(s?.outstanding, 0);
        assert.equal((await ctx.repos.supplierPayments.listBySupplier(sup.id)).length, 2);
        await assert.rejects(recordPurchasePayment(ctx, { purchaseId: p.id, amount: 1, method: "cash", note: null }), /already fully paid/);

        // Mismatched expiry on an existing batch number rolls back the whole purchase.
        await assert.rejects(
          createPurchase(ctx, { ...base, discount: 0, paidAmount: 0, lines: [{ medicineId: pk.id, batchNumber: "NEW", unit: "unit", quantity: 1, unitCost: 1, mfgDate: null, expiryDate: addDaysKey(today, 300) }, { medicineId: f.m.bravo.id, batchNumber: "B-LATE", unit: "unit", quantity: 1, unitCost: 1, mfgDate: null, expiryDate: addDaysKey(today, 999) }] }),
          /already exists with expiry/,
        );
        assert.equal(await ctx.repos.batches.findByNumber(pk.id, f.branch.id, "NEW"), null);
        await assert.rejects(createPurchase(ctx, { ...base, paidAmount: 999_999, lines: [{ medicineId: pk.id, batchNumber: "X", unit: "unit", quantity: 1, unitCost: 1_000, mfgDate: null, expiryDate: addDaysKey(today, 300) }] }), /cannot exceed/);
        await assert.rejects(createPurchase(ctx, { ...base, paidAmount: 0, lines: [{ medicineId: pk.id, batchNumber: "X", unit: "unit", quantity: 1, unitCost: 1_000, mfgDate: null, expiryDate: today }] }), /already expired/);
      }));
  });
}

/* ---------------------- Customers, expenses, reports (both drivers) ---------------------- */
for (const driver of [sqliteDriver, mongoDriver]) {
  describe(`business services: ${driver.name}`, () => {
    type Ctx = import("../src/server/auth/current-user").ServiceContext;
    const withCtx = async (fn: (ctx: Ctx, f: Fixture) => Promise<void>) => {
      const inst = await driver.make();
      try {
        const f = await fixture(inst.repos);
        const user = await inst.repos.users.create({ name: "Owner", email: "o@x.com", role: "admin", isActive: true, branchId: f.branch.id, passwordHash: "h" });
        await fn({ user, branchId: f.branch.id, repos: inst.repos }, f);
      } finally {
        await inst.cleanup();
      }
    };
    const cashSale = (medicineId: string, quantity: number, extra: Record<string, unknown> = {}) => ({
      lines: [{ medicineId, unit: "unit" as const, quantity }],
      discount: null,
      paymentMethod: "cash" as const,
      paymentReference: null,
      amountReceived: 100_000_000,
      payInFull: true,
      customer: null,
      ...extra,
    });

    it("due collection pays the oldest invoices first and never over-collects", () =>
      withCtx(async (ctx, f) => {
        const { completeSale } = await import("../src/server/services/sale.service");
        const { collectDue, createCustomer, deleteCustomer, getCustomerDetail } = await import("../src/server/services/customer.service");
        const c = await createCustomer(ctx, { name: "Karim", phone: "01711", address: null });
        await assert.rejects(createCustomer(ctx, { name: "Other", phone: "01711", address: null }), /belongs to Karim/);
        const s1 = await completeSale(ctx, cashSale(f.m.bravo.id, 10, { customer: { id: c.id }, amountReceived: 1_000, payInFull: false })); // total 3000, due 2000
        const s2 = await completeSale(ctx, cashSale(f.m.bravo.id, 5, { customer: { id: c.id }, amountReceived: 0, payInFull: false })); // due 1500
        assert.equal((await getCustomerDetail(ctx, c.id))?.customer.outstanding, 3_500);
        await assert.rejects(collectDue(ctx, { customerId: c.id, amount: 3_501, method: "cash", reference: null }), /more than the outstanding/);
        const res = await collectDue(ctx, { customerId: c.id, amount: 2_500, method: "mobile_banking", reference: "TX1" });
        assert.deepEqual([res.outstanding, res.settled], [1_000, [s1.invoiceNumber, s2.invoiceNumber]]);
        const a = (await ctx.repos.sales.findById(s1.id))!;
        const b = (await ctx.repos.sales.findById(s2.id))!;
        assert.deepEqual([a.paidAmount, a.dueAmount, b.paidAmount, b.dueAmount], [3_000, 0, 500, 1_000]);
        await collectDue(ctx, { customerId: c.id, amount: 1_000, method: "cash", reference: null });
        await assert.rejects(collectDue(ctx, { customerId: c.id, amount: 1, method: "cash", reference: null }), /no outstanding due/);
        const payments = await ctx.repos.payments.listByCustomer(c.id);
        assert.deepEqual(payments.map((p) => p.type).sort(), ["due_collection", "due_collection", "sale"]);
        await assert.rejects(deleteCustomer(ctx, c.id), /cannot be deleted/);
      }));

    it("reports: sales, profit, products, stock, expiry and expenses agree with the transactions", () =>
      withCtx(async (ctx, f) => {
        const { completeSale } = await import("../src/server/services/sale.service");
        const { createExpense } = await import("../src/server/services/customer.service");
        const { buildReport } = await import("../src/server/services/report.service");
        const s1 = await completeSale(ctx, cashSale(f.m.bravo.id, 60));
        const s2 = await completeSale(ctx, cashSale(f.m.alpha.id, 2));
        await createExpense(ctx, { category: "Rent", amount: 1_000, date: today, description: null });
        await createExpense(ctx, { category: "Utilities", amount: 250, date: today, description: "Power" });
        const q = { from: addDaysKey(today, -2), to: today };

        const sales = await buildReport(ctx, { type: "sales", ...q, grouping: "day" });
        assert.equal(sales.rows.length, 3, "every day in range is listed");
        const value = (r: typeof sales, label: string) => r.summary.find((s) => s.label === label)?.value;
        assert.equal(value(sales, "Invoices"), 2);
        assert.equal(value(sales, "Net sales"), s1.total + s2.total);
        assert.equal(value(sales, "Gross profit"), s1.profit + s2.profit);

        const monthly = await buildReport(ctx, { type: "sales", ...q, grouping: "month" });
        assert.ok(monthly.rows.length <= 2);
        assert.equal(monthly.rows.reduce((s, r) => s + Number(r.net), 0), s1.total + s2.total);

        const profit = await buildReport(ctx, { type: "profit", ...q, grouping: "day" });
        assert.equal(value(profit, "Expenses"), 1_250);
        assert.equal(value(profit, "Net profit"), s1.profit + s2.profit - 1_250);

        const products = await buildReport(ctx, { type: "products", ...q, grouping: "day" });
        assert.deepEqual(products.rows.map((r) => [r.medicine, r.quantity]), [["Bravo", 60], ["alpha", 2]]);

        const stock = await buildReport(ctx, { type: "stock", ...q, grouping: "day" });
        const bravoRow = stock.rows.find((r) => r.medicine === "Bravo")!;
        assert.deepEqual([bravoRow.stock, bravoRow.expired, bravoRow.costValue], [10, 7, 10 * 50]);

        const expiry = await buildReport(ctx, { type: "expiry", ...q, grouping: "day" });
        assert.deepEqual(expiry.rows.map((r) => r.batch), ["B-EXP"]); // A1 is 100 days out; B-SOON sold out

        const expenses = await buildReport(ctx, { type: "expenses", ...q, grouping: "day" });
        assert.deepEqual(expenses.summary.map((s) => [s.label, s.value]), [["Total expenses", 1_250], ["Rent", 1_000], ["Utilities", 250]]);

        await assert.rejects(buildReport(ctx, { type: "sales", from: today, to: addDaysKey(today, -1), grouping: "day" }), /before the end date/);
        await assert.rejects(buildReport(ctx, { type: "sales", from: "2000-01-01", to: today, grouping: "day" }), /too many periods/);
      }));
  });
}

/* --------------------------- Firebase auth provider rules --------------------------- */
describe("firebase auth provider", () => {
  it("accepts only fresh password sign-ins that match an active pharmacy user", async () => {
    const { createFirebaseAuthProvider } = await import("../src/server/auth/providers");
    const inst = await sqliteDriver.make();
    try {
      const r = inst.repos;
      const b = await r.branches.create({ name: "Main", address: null, phone: null, isDefault: true });
      const active = await r.users.create({ name: "Active", email: "active@x.com", role: "manager", isActive: true, branchId: b.id, passwordHash: "unused" });
      await r.users.create({ name: "Off", email: "off@x.com", role: "admin", isActive: false, branchId: b.id, passwordHash: "unused" });
      const now = Math.floor(Date.now() / 1000);
      const tokens: Record<string, unknown> = {
        good: { uid: "1", email: "ACTIVE@x.com", auth_time: now - 10, firebase: { sign_in_provider: "password" } },
        stale: { uid: "1", email: "active@x.com", auth_time: now - 3600, firebase: { sign_in_provider: "password" } },
        google: { uid: "1", email: "active@x.com", auth_time: now, firebase: { sign_in_provider: "google.com" } },
        anonymous: { uid: "2", auth_time: now, firebase: { sign_in_provider: "anonymous" } },
        inactive: { uid: "3", email: "off@x.com", auth_time: now, firebase: { sign_in_provider: "password" } },
        stranger: { uid: "4", email: "nobody@x.com", auth_time: now, firebase: { sign_in_provider: "password" } },
      };
      const provider = createFirebaseAuthProvider(r, async (t) => {
        if (!(t in tokens)) throw new Error("invalid signature");
        return tokens[t] as never;
      });
      const user = await provider.authenticate({ idToken: "good" });
      assert.deepEqual([user?.id, user?.role], [active.id, "manager"]);
      assert.equal((user as unknown as Record<string, unknown>).passwordHash, undefined);
      for (const t of ["stale", "google", "anonymous", "inactive", "stranger", "forged", ""]) {
        assert.equal(await provider.authenticate({ idToken: t }), null, `token "${t}" must be rejected`);
      }
      assert.equal(await provider.authenticate({ email: "active@x.com", password: "x" }), null, "passwords are not accepted in Firebase mode");
    } finally {
      await inst.cleanup();
    }
  });
});

/* -------------------- Loyal customers & payment due (both drivers) -------------------- */
for (const driver of [sqliteDriver, mongoDriver]) {
  describe(`loyal customers & dues: ${driver.name}`, () => {
    type Ctx = import("../src/server/auth/current-user").ServiceContext;
    const withCtx = async (fn: (ctx: Ctx, f: Fixture) => Promise<void>) => {
      const inst = await driver.make();
      try {
        const f = await fixture(inst.repos);
        const user = await inst.repos.users.create({ name: "Owner", email: "o@x.com", role: "admin", isActive: true, branchId: f.branch.id, passwordHash: "h" });
        await fn({ user, branchId: f.branch.id, repos: inst.repos }, f);
      } finally {
        await inst.cleanup();
      }
    };

    it("repositories: loyal flag, regular medicines, cascade and reference rules, sales with due", () =>
      withCtx(async (ctx, f) => {
        const r = ctx.repos;
        const a = await r.customers.create({ name: "Amina", phone: "011", address: null });
        const b = await r.customers.create({ name: "bashir", phone: null, address: null });
        assert.equal(a.isLoyal, false);
        assert.equal((await r.customers.findById(a.id))?.isLoyal, false);
        await r.customers.setLoyal(a.id, true);
        assert.deepEqual(names(await r.customers.listLoyal()), ["Amina"]);
        assert.equal((await r.customers.findWithTotals(a.id))?.isLoyal, true);
        const base = { medicineName: "x", dosePerDay: null, daysSupply: 30, lastDispensedAt: today, notes: null, isActive: true };
        const ra = await r.regularMedicines.create({ ...base, customerId: a.id, medicineId: f.m.alpha.id, medicineName: "alpha" });
        await r.regularMedicines.create({ ...base, customerId: b.id, medicineId: f.m.bravo.id, medicineName: "Bravo" });
        assert.equal(ra.dosePerDay, null);
        assert.deepEqual((await r.regularMedicines.listActiveWithCustomer()).map((x) => [x.customerName, x.medicineName]), [["Amina", "alpha"]], "only loyal customers");
        assert.equal((await r.regularMedicines.findActive(a.id, f.m.alpha.id))?.id, ra.id);
        assert.equal((await r.regularMedicines.update(ra.id, { daysSupply: 10 })).daysSupply, 10);
        await assert.rejects(r.regularMedicines.create({ ...base, customerId: "missing", medicineId: f.m.alpha.id }));
        await assert.rejects(r.medicines.delete(f.m.alpha.id), "medicine referenced by a regular medicine cannot be deleted");
        await r.customers.delete(b.id);
        assert.equal((await r.regularMedicines.listByCustomer(b.id)).length, 0, "deleting a customer removes their regular medicines");
        const line = { medicineId: f.m.alpha.id, batchId: "b", medicineName: "alpha", batchNumber: "A1", expiryDate: today, quantity: 1, unitPrice: 500, unitCost: 300, discount: 0, lineTotal: 500 };
        const saleBase = { branchId: f.branch.id, customerName: "Amina", customerPhone: null, subtotal: 500, itemDiscount: 0, discount: 0, vatPercent: 0, vatAmount: 0, total: 500, changeAmount: 0, paymentMethod: "cash" as const, paymentReference: null, totalCost: 300, profit: 200, status: "completed" as const, userId: "u", userName: "U" };
        await r.sales.create({ ...saleBase, invoiceNumber: "D-2", customerId: a.id, paidAmount: 100, dueAmount: 400, createdAt: new Date(Date.now() - 1000).toISOString() }, [line]);
        await r.sales.create({ ...saleBase, invoiceNumber: "D-1", customerId: a.id, paidAmount: 0, dueAmount: 500, createdAt: new Date(Date.now() - 5000).toISOString() }, [line]);
        await r.sales.create({ ...saleBase, invoiceNumber: "P-1", customerId: null, paidAmount: 500, dueAmount: 0 }, [line]);
        assert.deepEqual((await r.sales.listWithDue()).map((s) => s.invoiceNumber), ["D-1", "D-2"]);
      }));

    it("services: countdown, adding medicines, POS sale restarts the countdown, due overview", () =>
      withCtx(async (ctx, f) => {
        const loyal = await import("../src/server/services/loyal.service");
        const { completeSale } = await import("../src/server/services/sale.service");
        const { getDueOverview, countDebtors } = await import("../src/server/services/dues.service");
        assert.deepEqual(
          [loyal.refillInfo({ lastDispensedAt: addDaysKey(today, -25), daysSupply: 30 }).daysLeft, loyal.refillInfo({ lastDispensedAt: addDaysKey(today, -25), daysSupply: 30 }).status],
          [5, "soon"],
        );
        assert.equal(loyal.refillInfo({ lastDispensedAt: addDaysKey(today, -30), daysSupply: 30 }).status, "today");
        assert.equal(loyal.refillInfo({ lastDispensedAt: addDaysKey(today, -40), daysSupply: 30 }).status, "overdue");
        assert.equal(loyal.refillInfo({ lastDispensedAt: today, daysSupply: 30 }).status, "ok");

        const c = await loyal.makeLoyal(ctx, { name: "Rahima", phone: "01999", address: null });
        assert.equal(c.isLoyal, true);
        const plain = await ctx.repos.customers.create({ name: "Plain", phone: null, address: null });
        await assert.rejects(loyal.addRegularMedicine(ctx, plain.id, { medicineId: f.m.bravo.id, dosePerDay: 1, daysSupply: 30, lastDispensedAt: today, notes: null }), /not a loyal customer/);
        await loyal.addRegularMedicine(ctx, c.id, { medicineId: f.m.bravo.id, dosePerDay: 2, daysSupply: 30, lastDispensedAt: addDaysKey(today, -28), notes: "after meals" });
        await assert.rejects(loyal.addRegularMedicine(ctx, c.id, { medicineId: f.m.bravo.id, dosePerDay: 1, daysSupply: 30, lastDispensedAt: today, notes: null }), /already/);
        await assert.rejects(loyal.addRegularMedicine(ctx, c.id, { medicineId: f.m.alpha.id, dosePerDay: 1, daysSupply: 30, lastDispensedAt: addDaysKey(today, 1), notes: null }), /future/);

        let overview = await loyal.getLoyalOverview(ctx);
        assert.deepEqual(overview.due.map((d) => [d.customerName, d.daysLeft]), [["Rahima", 2]]);
        assert.equal(await loyal.countRefillsDue(ctx.repos), 1);

        // Buying 40 units at 2 per day at the POS restarts the countdown with 20 days, and leaves 120 (৳1.20) due.
        const sale = await completeSale(ctx, { lines: [{ medicineId: f.m.bravo.id, unit: "unit", quantity: 40 }], discount: null, paymentMethod: "cash", paymentReference: null, amountReceived: 11_880, payInFull: false, customer: { id: c.id } });
        assert.equal(sale.dueAmount, 120);
        const item = (await ctx.repos.regularMedicines.findActive(c.id, f.m.bravo.id))!;
        assert.deepEqual([item.lastDispensedAt, item.daysSupply], [today, 20]);
        overview = await loyal.getLoyalOverview(ctx);
        assert.equal(overview.due.length, 0);

        // Manual refill and a non-loyal buyer leaves the countdown untouched.
        await loyal.recordRefill(ctx, item.id, { date: addDaysKey(today, -3), daysSupply: 7 });
        assert.equal(loyal.refillInfo((await ctx.repos.regularMedicines.findById(item.id))!).daysLeft, 4);
        await completeSale(ctx, { lines: [{ medicineId: f.m.bravo.id, unit: "unit", quantity: 2 }], discount: null, paymentMethod: "cash", paymentReference: null, amountReceived: 0, payInFull: false, customer: { id: plain.id } });

        const dues = await getDueOverview(ctx);
        assert.deepEqual(dues.customers.map((x) => [x.customerName, x.totalDue, x.invoices.length, x.isLoyal]), [["Plain", 600, 1, false], ["Rahima", 120, 1, true]]);
        assert.deepEqual([dues.totalDue, dues.invoiceCount, await countDebtors(ctx.repos)], [720, 2, 2]);

        await loyal.removeLoyal(ctx, c.id);
        assert.equal((await loyal.getLoyalOverview(ctx)).customers.length, 0);
        assert.equal((await ctx.repos.regularMedicines.listByCustomer(c.id)).length, 1, "history kept after removal");
      }));
  });
}

/* ----------------- Action input validation (exact client payload shapes) ----------------- */
describe("POS sale input validation", () => {
  it("accepts what the POS sends (null reference for cash, new customer without phone, % discount)", async () => {
    const { saleSchema } = await import("../src/features/trade/schema");
    const base = { lines: [{ medicineId: "m1", unit: "pack", quantity: 1 }], discount: { type: "percent", value: 5 }, paymentMethod: "cash", paymentReference: null, amountReceived: 50, payInFull: false };
    const r1 = saleSchema.safeParse({ ...base, customer: { name: "bofi", phone: "" } });
    assert.ok(r1.success, JSON.stringify(!r1.success && r1.error.issues));
    assert.deepEqual([r1.data?.paymentReference, r1.data?.amountReceived, r1.data?.discount], [null, 5000, { type: "percent", value: 5 }]);
    assert.ok(saleSchema.safeParse({ ...base, customer: null, amountReceived: 66.5, payInFull: true }).success);
    assert.ok(saleSchema.safeParse({ ...base, customer: { id: "c1" } }).success);
    const card = saleSchema.safeParse({ ...base, paymentMethod: "card", customer: null });
    assert.equal(card.success, false, "card payments still require a reference");
  });
});

/* --------------------------------- Translations --------------------------------- */
describe("translations", () => {
  const flatten = (obj: Record<string, unknown>, prefix = ""): string[] =>
    Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? flatten(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`]));

  it("every t(\"…\") key used in the code exists in the English dictionary", async () => {
    const { en } = await import("../src/i18n/dictionaries/en");
    const keys = new Set(flatten(en));
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(tsx?|ts)$/.test(e.name)) files.push(p);
      }
    };
    walk(path.join(process.cwd(), "src"));
    const missing = new Set<string>();
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      for (const m of src.matchAll(/\bt\("([a-zA-Z0-9_.]+)"/g)) if (!keys.has(m[1])) missing.add(`${m[1]} (${path.basename(f)})`);
    }
    assert.deepEqual([...missing], []);
  });

  it("Bangla has a translation for every English key", async () => {
    const { en } = await import("../src/i18n/dictionaries/en");
    const { bn } = await import("../src/i18n/dictionaries/bn");
    const bnKeys = new Set(flatten(bn as Record<string, unknown>));
    assert.deepEqual(flatten(en).filter((k) => !bnKeys.has(k)), []);
  });
});
