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
