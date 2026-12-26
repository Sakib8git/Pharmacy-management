import type { Metadata } from "next";
import { PosTerminal } from "@/features/pos/pos-terminal";
import { posSearchAction, type PosProduct } from "@/features/trade/actions";
import { requirePage } from "@/server/auth/current-user";
import { getSettings } from "@/server/services/settings.service";
import { str } from "@/lib/params";
import { todayKey } from "@/lib/dates";

export const metadata: Metadata = { title: "Point of Sale" };

export default async function PosPage({ searchParams }: PageProps<"/pos">) {
  const ctx = await requirePage("pos:use");
  const sp = await searchParams;
  const [settings, products] = await Promise.all([getSettings(ctx.repos, ctx.branchId), posSearchAction("")]);

  // Optional preselection, e.g. a refill started from the Loyal Customers page: /pos?customer=<id>&add=<medicineId>
  const customerId = str(sp, "customer");
  const customer = customerId ? await ctx.repos.customers.findById(customerId) : null;
  const addIds = (str(sp, "add") ?? "").split(",").filter(Boolean).slice(0, 20);
  const initialCart: PosProduct[] = [];
  for (const id of addIds) {
    const m = await ctx.repos.medicines.findWithStock(id, ctx.branchId, todayKey());
    if (m && m.isActive) {
      initialCart.push({
        id: m.id,
        name: m.name,
        strength: m.strength,
        genericName: m.genericName,
        dosageForm: m.dosageForm,
        imageKey: m.imageKey,
        unitType: m.unitType,
        packUnit: m.packUnit,
        packSize: m.packSize,
        sellingPrice: m.sellingPrice,
        discountPercent: m.discountPercent,
        barcode: m.barcode,
        stock: m.stock,
        nearestExpiry: m.nearestExpiry,
      });
    }
  }

  return (
    <>
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Point of Sale</h1>
        <p className="mt-1 text-sm text-muted-foreground">Search a medicine by name and add it. Stock is taken from the earliest-expiring batch; expired batches are never sold.</p>
      </div>
      <PosTerminal
        key={`${customer?.id ?? "walk-in"}-${addIds.join(",")}`}
        vatPercent={settings.vatPercent}
        initialProducts={products}
        initialCustomer={customer ? { id: customer.id, name: customer.name, phone: customer.phone } : null}
        initialCart={initialCart}
      />
    </>
  );
}
