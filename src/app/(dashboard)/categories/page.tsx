import type { Metadata } from "next";
import Link from "next/link";
import { Tags } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { CategoryDialog, CategoryRowActions } from "@/features/medicines/category-dialog";
import { requirePage } from "@/server/auth/current-user";
import { can } from "@/lib/permissions";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const ctx = await requirePage("medicines:view");
  const categories = await ctx.repos.categories.list();
  const canManage = can(ctx.user.role, "medicines:manage");
  return (
    <>
      <PageHeader title="Categories" description="Group medicines for filtering and reports." actions={canManage && <CategoryDialog />} />
      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        {categories.length === 0 ? (
          <EmptyState icon={Tags} title="No categories yet" description="Create categories such as Antibiotics or Vitamins." action={canManage && <CategoryDialog />} />
        ) : (
          <ul className="divide-y">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center gap-4 px-4 py-3">
                <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <Tags className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{c.name}</div>
                  {c.description && <div className="truncate text-xs text-muted-foreground">{c.description}</div>}
                </div>
                <Link href={`/medicines?category=${c.id}`} className="num text-sm text-muted-foreground hover:text-primary">
                  {c.medicineCount} medicine{c.medicineCount === 1 ? "" : "s"}
                </Link>
                {canManage && <CategoryRowActions category={c} />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
