import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { MedicineForm } from "@/features/medicines/medicine-form";
import { requirePage } from "@/server/auth/current-user";
import { getSettings } from "@/server/services/settings.service";

export const metadata: Metadata = { title: "Edit medicine" };

export default async function EditMedicinePage({ params }: PageProps<"/medicines/[id]/edit">) {
  const ctx = await requirePage("medicines:manage");
  const { id } = await params;
  const [medicine, categories, settings] = await Promise.all([
    ctx.repos.medicines.findById(id),
    ctx.repos.categories.list(),
    getSettings(ctx.repos, ctx.branchId),
  ]);
  if (!medicine) notFound();
  return (
    <>
      <PageHeader title={`Edit ${medicine.name}`} description="Changes apply to future sales; past invoices keep their original prices." />
      <MedicineForm medicine={medicine} categories={categories} defaultMinStock={settings.defaultMinStock} />
    </>
  );
}
