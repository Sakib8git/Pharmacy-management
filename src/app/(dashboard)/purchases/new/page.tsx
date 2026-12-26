import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { PurchaseForm } from "@/features/purchases/purchase-form";
import { requirePage } from "@/server/auth/current-user";
import { can } from "@/lib/permissions";
import { todayKey } from "@/lib/dates";

export const metadata: Metadata = { title: "New purchase" };

export default async function NewPurchasePage() {
  const ctx = await requirePage("purchases:manage");
  const suppliers = await ctx.repos.suppliers.list();
  return (
    <>
      <PageHeader title="New purchase" description="Receive stock from a supplier. Batches are created or topped up and stock increases immediately." />
      <PurchaseForm suppliers={suppliers} today={todayKey()} canAddSupplier={can(ctx.user.role, "suppliers:manage")} />
    </>
  );
}
