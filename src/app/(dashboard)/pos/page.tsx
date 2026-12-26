import type { Metadata } from "next";
import { PosTerminal } from "@/features/pos/pos-terminal";
import { posSearchAction } from "@/features/trade/actions";
import { requirePage } from "@/server/auth/current-user";
import { getSettings } from "@/server/services/settings.service";

export const metadata: Metadata = { title: "Point of Sale" };

export default async function PosPage() {
  const ctx = await requirePage("pos:use");
  const [settings, products] = await Promise.all([getSettings(ctx.repos, ctx.branchId), posSearchAction("")]);
  return (
    <>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Point of Sale</h1>
          <p className="mt-1 text-sm text-muted-foreground">Stock is taken from the earliest-expiring batch first. Expired batches are never sold.</p>
        </div>
      </div>
      <PosTerminal vatPercent={settings.vatPercent} initialProducts={products} />
    </>
  );
}
