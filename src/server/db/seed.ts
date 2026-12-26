/**
 * Demo data. Written against the repository interfaces (not SQL), so the same
 * seed can populate any implementation. Deterministic (seeded PRNG).
 *
 * Simulates ~4 months of operation: purchases create batches, then daily sales
 * consume stock FEFO exactly like the POS does. Some batches are deliberately
 * expired / expiring soon and some medicines end low or out of stock.
 */
import bcrypt from "bcryptjs";
import { addDays, startOfDay } from "date-fns";
import type { Repositories } from "@/server/repositories/types";
import { allocateFefo, computeTotals, paymentStatusFor, pricePortion } from "@/server/services/pricing";
import { DEFAULT_SETTINGS } from "@/server/services/settings-defaults";
import { nextDocumentNumber } from "@/server/services/numbering";
import { toDateKey } from "@/lib/dates";
import type { Batch, Medicine, PaymentMethod } from "@/types/domain";

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEMO_USERS = [
  { name: "Ayesha Rahman", email: "admin@pharmacy.local", password: "Admin@123", role: "admin" as const },
  { name: "Tanvir Hasan", email: "manager@pharmacy.local", password: "Manager@123", role: "manager" as const },
  { name: "Rakib Ahmed", email: "sales@pharmacy.local", password: "Sales@123", role: "salesman" as const },
  { name: "Nusrat Jahan", email: "viewer@pharmacy.local", password: "Viewer@123", role: "viewer" as const },
];

const CATEGORIES = [
  ["Analgesics & Antipyretics", "Pain relief and fever reducers"],
  ["Antibiotics", "Antibacterial medicines"],
  ["Gastrointestinal", "Acid control, anti-emetics and digestive care"],
  ["Antihistamines & Allergy", "Allergy and respiratory allergy relief"],
  ["Cardiovascular", "Blood pressure, cholesterol and heart care"],
  ["Antidiabetic", "Blood glucose management"],
  ["Vitamins & Supplements", "Vitamins, minerals and nutritional supplements"],
  ["Respiratory", "Asthma and cough care"],
  ["Dermatology & Antifungal", "Skin, antiseptic and antifungal care"],
  ["Eye & Ear Care", "Ophthalmic and otic preparations"],
  ["Medical Devices & First Aid", "Devices, consumables and first aid"],
] as const;

const SUPPLIERS = [
  { name: "Rahim Uddin", companyName: "Dhaka Pharma Distributors", phone: "01711-200301", email: "orders@dhakapharma.local", address: "Mitford Road, Dhaka 1100" },
  { name: "Kamal Hossain", companyName: "Green Life Medical Supply", phone: "01811-450120", email: "sales@greenlife.local", address: "Agrabad, Chattogram" },
  { name: "Shirin Akter", companyName: "Metro Medicine Wholesale", phone: "01911-335577", email: "info@metromed.local", address: "Mirpur 10, Dhaka 1216" },
  { name: "Faruk Ahmed", companyName: "Bengal Healthcare Traders", phone: "01611-778899", email: "contact@bengalhc.local", address: "Zindabazar, Sylhet" },
];

const CUSTOMERS = [
  ["Abdul Karim", "01712-345678", "Dhanmondi 27, Dhaka"],
  ["Farhana Islam", "01819-112233", "Lalmatia, Dhaka"],
  ["Mizanur Rahman", "01556-778812", "Mohammadpur, Dhaka"],
  ["Sabrina Chowdhury", "01913-445566", "Dhanmondi 9/A, Dhaka"],
  ["Jahid Hasan", "01674-990011", "Kalabagan, Dhaka"],
  ["Rokeya Begum", "01715-220044", "Jigatola, Dhaka"],
  ["Imran Khan", "01821-667788", "Shankar, Dhaka"],
  ["Nasima Sultana", "01733-889900", "Science Lab, Dhaka"],
  ["Shafiqul Alam", "01977-123987", "Hazaribagh, Dhaka"],
  ["Tahmina Akter", "01688-456123", "Rayer Bazar, Dhaka"],
  ["Mahmudul Hoque", "01799-654321", "Green Road, Dhaka"],
  ["Lubna Yasmin", "01558-321654", "Panthapath, Dhaka"],
] as const;

type Plan = "normal" | "expiring" | "expired" | "low" | "out";

// [name, generic, strength, form, brand, manufacturer, category idx, unit, packUnit, packSize, sell (taka/unit), discount %, minStock, plan, demand weight]
type Row = [string, string, string, string, string, string, number, string, string | null, number, number, number, number, Plan, number];

const MEDICINES: Row[] = [
  ["Napa", "Paracetamol", "500mg", "Tablet", "Beximco", "Beximco Pharmaceuticals Ltd.", 0, "tablet", "strip", 10, 1.2, 0, 200, "normal", 10],
  ["Napa Extra", "Paracetamol + Caffeine", "500mg+65mg", "Tablet", "Beximco", "Beximco Pharmaceuticals Ltd.", 0, "tablet", "strip", 10, 2.5, 0, 150, "expiring", 8],
  ["Ace", "Paracetamol", "500mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 0, "tablet", "strip", 10, 1.2, 0, 200, "normal", 7],
  ["Ace Plus", "Paracetamol + Caffeine", "500mg+65mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 0, "tablet", "strip", 10, 2.5, 0, 100, "normal", 5],
  ["Rolac", "Ketorolac Tromethamine", "10mg", "Tablet", "Renata", "Renata PLC", 0, "tablet", "strip", 10, 12, 0, 50, "low", 3],
  ["Clofenac", "Diclofenac Sodium", "50mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 0, "tablet", "strip", 10, 2, 0, 60, "normal", 3],
  ["Napa Syrup", "Paracetamol", "120mg/5ml", "Syrup", "Beximco", "Beximco Pharmaceuticals Ltd.", 0, "bottle", null, 1, 35, 0, 15, "expired", 3],
  ["Zimax", "Azithromycin", "500mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 1, "tablet", "strip", 3, 40, 5, 30, "normal", 3],
  ["Azithrocin", "Azithromycin", "500mg", "Tablet", "Beximco", "Beximco Pharmaceuticals Ltd.", 1, "tablet", "strip", 3, 40, 0, 30, "expiring", 2],
  ["Cef-3", "Cefixime", "200mg", "Capsule", "Square", "Square Pharmaceuticals PLC", 1, "capsule", "strip", 6, 45, 5, 24, "normal", 2],
  ["Ciprocin", "Ciprofloxacin", "500mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 1, "tablet", "strip", 10, 15, 0, 40, "out", 2],
  ["Moxacil", "Amoxicillin", "500mg", "Capsule", "Square", "Square Pharmaceuticals PLC", 1, "capsule", "strip", 10, 10, 0, 50, "normal", 2],
  ["Filmet", "Metronidazole", "400mg", "Tablet", "Beximco", "Beximco Pharmaceuticals Ltd.", 1, "tablet", "strip", 10, 2, 0, 60, "expired", 3],
  ["Seclo", "Omeprazole", "20mg", "Capsule", "Square", "Square Pharmaceuticals PLC", 2, "capsule", "strip", 10, 6, 0, 150, "normal", 9],
  ["Losectil", "Omeprazole", "20mg", "Capsule", "Eskayef", "Eskayef Pharmaceuticals Ltd.", 2, "capsule", "strip", 10, 5, 0, 100, "normal", 5],
  ["Sergel", "Esomeprazole", "20mg", "Capsule", "Healthcare", "Healthcare Pharmaceuticals Ltd.", 2, "capsule", "strip", 10, 7, 0, 100, "expiring", 6],
  ["Maxpro", "Esomeprazole", "20mg", "Tablet", "Renata", "Renata PLC", 2, "tablet", "strip", 10, 7, 0, 100, "normal", 6],
  ["Pantonix", "Pantoprazole", "20mg", "Tablet", "Incepta", "Incepta Pharmaceuticals Ltd.", 2, "tablet", "strip", 10, 6, 0, 80, "low", 4],
  ["Omidon", "Domperidone", "10mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 2, "tablet", "strip", 10, 3, 0, 60, "normal", 3],
  ["Emistat", "Ondansetron", "8mg", "Tablet", "Incepta", "Incepta Pharmaceuticals Ltd.", 2, "tablet", "strip", 10, 15, 0, 30, "normal", 2],
  ["Orsaline-N", "Oral Rehydration Salts", "10.25g", "Powder", "SMC", "SMC Enterprise Ltd.", 2, "sachet", "box", 20, 6, 0, 100, "normal", 6],
  ["Fexo", "Fexofenadine", "120mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 3, "tablet", "strip", 10, 9, 0, 80, "normal", 5],
  ["Alatrol", "Cetirizine", "10mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 3, "tablet", "strip", 10, 3, 0, 80, "expiring", 5],
  ["Monas", "Montelukast", "10mg", "Tablet", "ACME", "The ACME Laboratories Ltd.", 3, "tablet", "strip", 10, 16, 0, 60, "normal", 4],
  ["Rupa", "Rupatadine", "10mg", "Tablet", "Beacon", "Beacon Pharmaceuticals PLC", 3, "tablet", "strip", 10, 10, 0, 40, "low", 2],
  ["Angilock", "Losartan Potassium", "50mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 4, "tablet", "strip", 10, 10, 0, 80, "normal", 4],
  ["Osartil", "Losartan Potassium", "50mg", "Tablet", "Incepta", "Incepta Pharmaceuticals Ltd.", 4, "tablet", "strip", 10, 10, 0, 60, "normal", 3],
  ["Camlodin", "Amlodipine", "5mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 4, "tablet", "strip", 10, 6, 0, 80, "expiring", 4],
  ["Bisocor", "Bisoprolol Fumarate", "5mg", "Tablet", "Healthcare", "Healthcare Pharmaceuticals Ltd.", 4, "tablet", "strip", 10, 8, 0, 60, "normal", 2],
  ["Atova", "Atorvastatin", "10mg", "Tablet", "Beximco", "Beximco Pharmaceuticals Ltd.", 4, "tablet", "strip", 10, 12, 0, 60, "normal", 3],
  ["Ecosprin", "Aspirin", "75mg", "Tablet", "ACME", "The ACME Laboratories Ltd.", 4, "tablet", "strip", 10, 0.8, 0, 100, "normal", 3],
  ["Comet", "Metformin Hydrochloride", "500mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 5, "tablet", "strip", 10, 4, 0, 150, "normal", 6],
  ["Secrin", "Glimepiride", "2mg", "Tablet", "Healthcare", "Healthcare Pharmaceuticals Ltd.", 5, "tablet", "strip", 10, 8, 0, 60, "normal", 2],
  ["Linatab", "Linagliptin", "5mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 5, "tablet", "strip", 10, 45, 0, 30, "out", 1],
  ["Mixtard 30", "Human Insulin (Biphasic)", "100 IU/ml", "Injection", "Novo Nordisk", "Novo Nordisk Pharma (Pvt.) Ltd.", 5, "vial", null, 1, 650, 0, 5, "normal", 1],
  ["Ceevit", "Vitamin C (Ascorbic Acid)", "250mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 6, "tablet", "strip", 10, 1.5, 0, 100, "normal", 4],
  ["Calbo-D", "Calcium Carbonate + Vitamin D3", "500mg+200IU", "Tablet", "Square", "Square Pharmaceuticals PLC", 6, "tablet", "strip", 15, 9, 0, 90, "normal", 4],
  ["Neuro-B", "Vitamin B1 + B6 + B12", "100mg+200mg+200mcg", "Tablet", "Square", "Square Pharmaceuticals PLC", 6, "tablet", "strip", 10, 8, 0, 60, "expired", 2],
  ["Folison", "Folic Acid", "5mg", "Tablet", "Square", "Square Pharmaceuticals PLC", 6, "tablet", "strip", 10, 1, 0, 60, "normal", 2],
  ["Azmasol Inhaler", "Salbutamol", "100mcg/puff", "Inhaler", "Beximco", "Beximco Pharmaceuticals Ltd.", 7, "inhaler", null, 1, 250, 0, 8, "normal", 1],
  ["Adovas Syrup", "Adhatoda vasica (herbal)", "100ml", "Syrup", "Square", "Square Pharmaceuticals PLC", 7, "bottle", null, 1, 75, 0, 15, "normal", 2],
  ["Brodil Syrup", "Salbutamol Sulphate", "2mg/5ml", "Syrup", "ACME", "The ACME Laboratories Ltd.", 7, "bottle", null, 1, 30, 0, 15, "low", 1],
  ["Flugal", "Fluconazole", "150mg", "Capsule", "Square", "Square Pharmaceuticals PLC", 8, "capsule", "strip", 4, 25, 0, 20, "normal", 1],
  ["Fungidal Cream", "Clotrimazole", "1% 10g", "Cream", "ACI", "ACI Limited", 8, "tube", null, 1, 60, 0, 10, "normal", 1],
  ["Povisep Solution", "Povidone-Iodine", "5% 100ml", "Solution", "Jayson", "Jayson Pharmaceuticals Ltd.", 8, "bottle", null, 1, 85, 0, 10, "normal", 1],
  ["Optimox Eye Drops", "Moxifloxacin", "0.5% 5ml", "Drops", "Aristopharma", "Aristopharma Ltd.", 9, "bottle", null, 1, 120, 0, 10, "expiring", 1],
  ["Digital Thermometer", "Clinical thermometer", "Digital", "Device", "Generic", "Generic Medical Devices", 10, "piece", null, 1, 250, 10, 5, "normal", 1],
  ["Surgical Face Mask", "3-ply disposable mask", "Adult", "Device", "Generic", "Generic Medical Devices", 10, "piece", "box", 50, 5, 0, 100, "normal", 4],
  ["Hand Sanitizer", "Ethyl alcohol 70%", "250ml", "Solution", "ACI", "ACI Limited", 10, "bottle", null, 1, 180, 5, 10, "normal", 1],
  ["Cotton Bandage", "Cotton crepe bandage", "4 inch", "Device", "Generic", "Generic Medical Devices", 10, "piece", null, 1, 30, 0, 20, "normal", 1],
];

const SUPPLIER_FOR_BRAND: Record<string, number> = {
  Square: 0,
  Beximco: 1,
  Incepta: 2,
  Renata: 2,
  Healthcare: 3,
  Eskayef: 3,
  ACME: 1,
  Beacon: 2,
  SMC: 0,
  "Novo Nordisk": 3,
  ACI: 2,
  Jayson: 0,
  Aristopharma: 3,
  Generic: 2,
};

export async function seedDatabase(repos: Repositories, log: (msg: string) => void = () => {}) {
  const rand = mulberry32(20261226);
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
  const between = (min: number, max: number) => Math.floor(min + rand() * (max - min + 1));

  const now = new Date();
  const today0 = startOfDay(now);
  const dayKey = (offset: number) => toDateKey(addDays(today0, offset));
  const at = (offset: number, hour: number, minute: number) => {
    const d = addDays(today0, offset);
    d.setHours(hour, minute, between(0, 59), 0);
    return d;
  };

  await repos.transaction(async (r) => {
    log("Creating branch, settings and users…");
    const branch = await r.branches.create({ name: "Main Branch", address: DEFAULT_SETTINGS.address, phone: DEFAULT_SETTINGS.phone, isDefault: true });
    await r.settings.save(branch.id, DEFAULT_SETTINGS);

    const users = [];
    for (const u of DEMO_USERS) {
      users.push(
        await r.users.create({
          name: u.name,
          email: u.email,
          role: u.role,
          isActive: true,
          branchId: branch.id,
          passwordHash: bcrypt.hashSync(u.password, 10),
        }),
      );
    }
    const [admin, manager, salesman] = users;
    const cashiers = [salesman, salesman, manager, admin];

    log("Creating catalog…");
    const categories = [];
    for (const [name, description] of CATEGORIES) categories.push(await r.categories.create({ name, description }));

    const suppliers = [];
    for (const s of SUPPLIERS) suppliers.push(await r.suppliers.create(s));

    const customers = [];
    for (const [name, phone, address] of CUSTOMERS) customers.push(await r.customers.create({ name, phone, address }));

    interface Meta {
      med: Medicine;
      plan: Plan;
      weight: number;
      supplierIdx: number;
      batches: (Batch & { arrival: string })[];
    }
    const metas: Meta[] = [];
    let barcode = 8941100500017;
    for (const row of MEDICINES) {
      const [name, generic, strength, form, brand, manufacturer, catIdx, unit, packUnit, packSize, sell, discount, minStock, plan, weight] = row;
      const sellingPrice = Math.round(sell * 100);
      const med = await r.medicines.create({
        name,
        genericName: generic,
        brandName: brand,
        manufacturer,
        categoryId: categories[catIdx].id,
        strength,
        dosageForm: form,
        description: `${generic} ${strength} ${form.toLowerCase()} by ${manufacturer}.`,
        imageKey: null,
        unitType: unit,
        packUnit,
        packSize,
        purchasePrice: Math.round(sellingPrice * 0.82),
        sellingPrice,
        discountPercent: discount,
        minStock,
        barcode: String(barcode++),
        isActive: true,
      });
      metas.push({ med, plan, weight, supplierIdx: SUPPLIER_FOR_BRAND[brand] ?? 0, batches: [] });
    }

    /* ------------------------------ Purchases ------------------------------ */
    log("Simulating purchases…");
    // Two purchase rounds per supplier (≈115 and ≈45 days ago) plus a recent top-up round.
    const rounds = [
      { offset: -115, paid: 1 },
      { offset: -45, paid: 0.6 },
      { offset: -6, paid: 0 },
    ];
    const prefix = (brand: string | null) => (brand ?? "GN").replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase();

    for (const [roundIdx, round] of rounds.entries()) {
      for (const [sIdx, supplier] of suppliers.entries()) {
        const lines = metas.filter((m) => m.supplierIdx === sIdx && (roundIdx < 2 || (m.plan === "normal" && rand() < 0.35)));
        if (!lines.length) continue;
        const purchaseDay = round.offset + sIdx;
        const purchaseDate = dayKey(purchaseDay);
        const items = [];
        for (const m of lines) {
          const unitsPerDay = m.weight * 5;
          let qty: number;
          if (m.plan === "low" || m.plan === "out") qty = roundIdx === 0 ? Math.max(m.med.minStock * 3, unitsPerDay * 30) : roundIdx === 1 ? m.med.minStock : 0;
          else qty = Math.round((unitsPerDay * between(50, 70)) / Math.max(m.med.packSize, 1)) * Math.max(m.med.packSize, 1);
          if (qty <= 0) continue;

          let expiry: string;
          if (roundIdx === 0 && m.plan === "expired") expiry = dayKey(-between(5, 35));
          else if (roundIdx === 0 && m.plan === "expiring") expiry = dayKey(between(12, 80));
          else expiry = dayKey(between(420, 760));
          const mfg = dayKey(purchaseDay - between(30, 120));
          const unitCost = Math.round(m.med.sellingPrice * (0.78 + rand() * 0.06));
          const batchNumber = `${prefix(m.med.brandName)}${String(26 - (roundIdx === 0 ? 1 : 0))}${String.fromCharCode(65 + roundIdx)}${between(100, 999)}`;
          const batch = await r.batches.create({
            medicineId: m.med.id,
            branchId: branch.id,
            batchNumber,
            quantity: qty,
            initialQuantity: qty,
            purchasePrice: unitCost,
            mfgDate: mfg,
            expiryDate: expiry,
            supplierId: supplier.id,
            createdAt: at(purchaseDay, 11, 0).toISOString(),
          });
          m.batches.push({ ...batch, arrival: purchaseDate });
          items.push({ m, batch, qty, unitCost, mfg, expiry });
        }
        if (!items.length) continue;

        const subtotal = items.reduce((s, i) => s + i.qty * i.unitCost, 0);
        const discount = Math.round(subtotal * 0.02);
        const total = subtotal - discount;
        const paidAmount = round.paid === 1 ? total : round.paid === 0 ? 0 : Math.round(total * round.paid);
        const createdAt = at(purchaseDay, 11, 0).toISOString();
        const purchase = await r.purchases.create(
          {
            branchId: branch.id,
            purchaseNumber: await nextDocumentNumber(r, "purchase", "PUR", new Date(createdAt)),
            supplierId: supplier.id,
            supplierInvoice: `SI-${between(10000, 99999)}`,
            purchaseDate,
            subtotal,
            discount,
            total,
            paidAmount,
            paymentStatus: paymentStatusFor(total, paidAmount),
            notes: null,
            userId: manager.id,
            createdAt,
          },
          items.map((i) => ({
            medicineId: i.m.med.id,
            batchId: i.batch.id,
            medicineName: i.m.med.name,
            batchNumber: i.batch.batchNumber,
            quantity: i.qty,
            unitCost: i.unitCost,
            mfgDate: i.mfg,
            expiryDate: i.expiry,
            lineTotal: i.qty * i.unitCost,
          })),
        );
        if (paidAmount > 0) {
          await r.supplierPayments.create({
            supplierId: supplier.id,
            purchaseId: purchase.id,
            amount: paidAmount,
            method: "cash",
            note: "Paid on purchase",
            userId: manager.id,
            createdAt,
          });
        }
        for (const i of items) {
          await r.movements.create({
            branchId: branch.id,
            medicineId: i.m.med.id,
            batchId: i.batch.id,
            type: "purchase",
            quantity: i.qty,
            balanceAfter: i.qty,
            reason: `Purchase ${purchase.purchaseNumber}`,
            refType: "purchase",
            refId: purchase.id,
            userId: manager.id,
            userName: manager.name,
            createdAt,
          });
        }
        await r.activity.create({
          action: "purchase.created",
          entityType: "purchase",
          entityId: purchase.id,
          description: `Purchase ${purchase.purchaseNumber} from ${supplier.companyName} received`,
          userId: manager.id,
          userName: manager.name,
          createdAt,
        });
      }
    }

    /* -------------------------------- Sales -------------------------------- */
    log("Simulating 90 days of sales…");
    const totalWeight = metas.reduce((s, m) => s + m.weight, 0);
    const pickMedicine = () => {
      let x = rand() * totalWeight;
      for (const m of metas) {
        x -= m.weight;
        if (x <= 0) return m;
      }
      return metas[0];
    };
    const floorFor = (m: Meta) => (m.plan === "low" ? Math.ceil(m.med.minStock * 0.5) : 0);

    for (let offset = -89; offset <= 0; offset++) {
      const day = dayKey(offset);
      const isFriday = addDays(today0, offset).getDay() === 5;
      let salesToday = between(isFriday ? 12 : 22, isFriday ? 24 : 40);
      // Today only gets sales that already happened (a few early ones even before opening hours).
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      if (offset === 0) salesToday = nowMinutes < 30 ? 0 : Math.max(3, Math.round((salesToday * Math.min(nowMinutes, 780)) / 780));

      const times: number[] = [];
      for (let i = 0; i < salesToday; i++) {
        const minutes = offset === 0 ? between(Math.max(0, nowMinutes - 300), nowMinutes - 1) : between(540, 1320);
        times.push(minutes);
      }
      times.sort((a, b) => a - b);

      for (const minutes of times) {
        const lineCount = between(1, 4);
        const chosen = new Set<Meta>();
        for (let i = 0; i < lineCount; i++) chosen.add(pickMedicine());

        const portions = [];
        for (const m of chosen) {
          const sellable = m.batches
            .filter((b) => b.arrival <= day && b.expiryDate > day && b.quantity > 0)
            .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
          const available = sellable.reduce((s, b) => s + b.quantity, 0) - floorFor(m);
          let qty = m.med.packSize > 1 && rand() < 0.55 ? m.med.packSize * between(1, 2) : between(1, m.med.unitType === "tablet" || m.med.unitType === "capsule" ? 10 : 2);
          qty = Math.min(qty, available);
          if (qty <= 0) continue;
          const alloc = allocateFefo(sellable, qty);
          if (!alloc) continue;
          for (const a of alloc) {
            portions.push({
              m,
              batch: a.batch,
              priced: pricePortion({
                quantity: a.quantity,
                unitPrice: m.med.sellingPrice,
                unitCost: a.batch.purchasePrice,
                discountPercent: m.med.discountPercent,
              }),
            });
          }
        }
        if (!portions.length) continue;

        const withCustomer = rand() < 0.28;
        const customer = withCustomer ? pick(customers) : null;
        const cartDiscount = rand() < 0.12 ? { type: "percent" as const, value: pick([2, 5]) } : null;
        const totals = computeTotals(
          portions.map((p) => p.priced),
          cartDiscount,
          0,
        );
        const method: PaymentMethod = rand() < 0.68 ? "cash" : rand() < 0.6 ? "mobile_banking" : "card";
        let paid = totals.total;
        if (customer && rand() < 0.18 && offset > -60) paid = Math.round((totals.total * between(0, 6)) / 10);
        const due = totals.total - paid;
        const cashier = pick(cashiers);
        const createdAt = at(offset, Math.floor(minutes / 60), minutes % 60);
        const createdISO = createdAt.toISOString();

        const sale = await r.sales.create(
          {
            branchId: branch.id,
            invoiceNumber: await nextDocumentNumber(r, "invoice", DEFAULT_SETTINGS.invoicePrefix, createdAt),
            customerId: customer?.id ?? null,
            customerName: customer?.name ?? null,
            customerPhone: customer?.phone ?? null,
            subtotal: totals.subtotal,
            itemDiscount: totals.itemDiscount,
            discount: totals.discount,
            vatPercent: 0,
            vatAmount: totals.vatAmount,
            total: totals.total,
            paidAmount: paid,
            dueAmount: due,
            changeAmount: 0,
            paymentMethod: method,
            paymentReference: method === "cash" ? null : `TX${between(1000000, 9999999)}`,
            totalCost: totals.totalCost,
            profit: totals.profit,
            status: "completed",
            userId: cashier.id,
            userName: cashier.name,
            createdAt: createdISO,
          },
          portions.map((p) => ({
            medicineId: p.m.med.id,
            batchId: p.batch.id,
            medicineName: p.m.med.name,
            batchNumber: p.batch.batchNumber,
            expiryDate: p.batch.expiryDate,
            quantity: p.priced.quantity,
            unitPrice: p.priced.unitPrice,
            unitCost: p.priced.unitCost,
            discount: p.priced.discount,
            lineTotal: p.priced.lineTotal,
          })),
        );

        for (const p of portions) {
          const updated = await r.batches.decrement(p.batch.id, p.priced.quantity);
          if (!updated) throw new Error("Seed stock simulation went negative");
          p.batch.quantity = updated.quantity;
          await r.movements.create({
            branchId: branch.id,
            medicineId: p.m.med.id,
            batchId: p.batch.id,
            type: "sale",
            quantity: -p.priced.quantity,
            balanceAfter: updated.quantity,
            reason: `Sale ${sale.invoiceNumber}`,
            refType: "sale",
            refId: sale.id,
            userId: cashier.id,
            userName: cashier.name,
            createdAt: createdISO,
          });
        }
        if (paid > 0) {
          await r.payments.create({
            saleId: sale.id,
            customerId: customer?.id ?? null,
            type: "sale",
            amount: paid,
            method,
            reference: sale.paymentReference,
            userId: cashier.id,
            createdAt: createdISO,
          });
        }
      }
    }

    // Drain the "out of stock" medicines completely with a recorded damage write-off.
    for (const m of metas.filter((x) => x.plan === "out")) {
      for (const b of m.batches.filter((x) => x.quantity > 0 && x.expiryDate > dayKey(0))) {
        const qty = b.quantity;
        const updated = await r.batches.decrement(b.id, qty);
        if (!updated) continue;
        b.quantity = 0;
        await r.movements.create({
          branchId: branch.id,
          medicineId: m.med.id,
          batchId: b.id,
          type: "stock_out",
          quantity: -qty,
          balanceAfter: 0,
          reason: "Damaged in storage (water leak) — written off",
          refType: null,
          refId: null,
          userId: manager.id,
          userName: manager.name,
          createdAt: at(-2, 18, 30).toISOString(),
        });
      }
    }

    /* ---------------------------- Loyal customers --------------------------- */
    log("Creating loyal customers…");
    // [customer index, medicine name, dose per day, days supply, last given (days ago)]
    const loyalPlan: [number, string, number, number, number][] = [
      [0, "Comet", 2, 30, 27], // 3 days left
      [0, "Angilock", 1, 30, 27],
      [0, "Atova", 1, 30, 12],
      [1, "Seclo", 1, 14, 16], // finished 2 days ago
      [1, "Calbo-D", 1, 30, 5],
      [3, "Ecosprin", 1, 30, 30], // runs out today
      [3, "Bisocor", 1, 30, 8],
      [5, "Secrin", 1, 30, 24], // 6 days left
    ];
    const loyalIdx = [...new Set(loyalPlan.map((p) => p[0]))];
    for (const i of loyalIdx) await r.customers.setLoyal(customers[i].id, true);
    for (const [ci, medName, dose, days, ago] of loyalPlan) {
      const m = metas.find((x) => x.med.name === medName)!.med;
      await r.regularMedicines.create({
        customerId: customers[ci].id,
        medicineId: m.id,
        medicineName: [m.name, m.strength].filter(Boolean).join(" "),
        dosePerDay: dose,
        daysSupply: days,
        lastDispensedAt: dayKey(-ago),
        notes: null,
        isActive: true,
      });
    }

    /* ------------------------------- Expenses ------------------------------ */
    log("Creating expenses…");
    for (let monthBack = 3; monthBack >= 0; monthBack--) {
      const first = new Date(today0.getFullYear(), today0.getMonth() - monthBack, 1);
      const dateAt = (day: number) => toDateKey(new Date(first.getFullYear(), first.getMonth(), day));
      const entries: [string, number, number, string][] = [
        ["Rent", 1, 3500000, "Shop rent"],
        ["Utilities", 8, between(450000, 700000), "Electricity bill"],
        ["Utilities", 10, 150000, "Internet & phone"],
        ["Supplies", between(3, 25), between(80000, 250000), "Packaging bags and receipt rolls"],
        ["Transport", between(3, 25), between(50000, 150000), "Delivery & stock pickup"],
        ["Salary", 28, 6000000, "Staff salaries"],
        ["Maintenance", between(5, 20), between(100000, 300000), "Refrigerator servicing"],
      ];
      for (const [category, day, amount, description] of entries) {
        const date = dateAt(day);
        if (date > dayKey(0)) continue;
        await r.expenses.create({ branchId: branch.id, category, amount, date, description, userId: admin.id });
      }
    }

    await r.activity.create({
      action: "system.seeded",
      entityType: "system",
      entityId: null,
      description: "Demo data loaded (catalog, purchases, 90 days of sales, expenses)",
      userId: null,
      userName: "System",
    });
  });
  log("Seed complete.");
}
