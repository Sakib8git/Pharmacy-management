import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { MedicineForm } from "@/features/medicines/medicine-form";
import { requirePage } from "@/server/auth/current-user";
import { getSettings } from "@/server/services/settings.service";

export const metadata: Metadata = { title: "Add medicine" };

export default async function NewMedicinePage() {
  const ctx = await requirePage("medicines:manage");
  const [categories, settings] = await Promise.all([ctx.repos.categories.list(), getSettings(ctx.repos, ctx.branchId)]);
  return (
    <>
      <PageHeader title="Add medicine" description="Create a catalog item. Stock is added through opening stock or purchases." />
      <MedicineForm categories={categories} defaultMinStock={settings.defaultMinStock} />
    </>
  );
}
