import type { Metadata } from "next";
import { Activity } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterSelect, Pagination, SearchInput } from "@/components/shared/url-state";
import { DateText } from "@/components/layout/app-settings";
import { requirePage } from "@/server/auth/current-user";
import { int, str } from "@/lib/params";

export const metadata: Metadata = { title: "Activity log" };

const ENTITY_TYPES = [
  ["medicine", "Medicines & stock"],
  ["category", "Categories"],
  ["sale", "Sales"],
  ["purchase", "Purchases"],
  ["supplier", "Suppliers"],
  ["customer", "Customers"],
  ["expense", "Expenses"],
  ["user", "Users & sign-ins"],
  ["settings", "Settings"],
  ["system", "System"],
] as const;

const TONE: Record<string, string> = {
  medicine: "bg-primary/10 text-primary",
  sale: "bg-success/12 text-success",
  purchase: "bg-info/10 text-info",
  expense: "bg-warning/15 text-warning",
  user: "bg-muted text-foreground",
  settings: "bg-muted text-foreground",
};

export default async function ActivityPage({ searchParams }: PageProps<"/activity">) {
  const ctx = await requirePage("activity:view");
  const sp = await searchParams;
  const result = await ctx.repos.activity.list({ page: int(sp, "page", 1), pageSize: 40, entityType: str(sp, "entity"), search: str(sp, "q") });
  return (
    <>
      <PageHeader title="Activity log" description="Audit trail of important actions with the responsible user and time." />
      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center">
          <SearchInput placeholder="Search description or user…" />
          <FilterSelect param="entity" placeholder="Area" allLabel="All areas" options={ENTITY_TYPES.map(([value, label]) => ({ value, label }))} className="sm:w-52" />
        </div>
        {result.items.length === 0 ? (
          <EmptyState icon={Activity} title="No activity found" />
        ) : (
          <ul className="divide-y">
            {result.items.map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-4 py-3">
                <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE[a.entityType] ?? "bg-muted text-muted-foreground"}`}>{a.entityType}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm">{a.description}</div>
                  <div className="text-xs text-muted-foreground">
                    {a.userName} · <span className="font-mono">{a.action}</span>
                  </div>
                </div>
                <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">
                  <DateText value={a.createdAt} withTime />
                </span>
              </li>
            ))}
          </ul>
        )}
        <Pagination page={result.page} pageSize={result.pageSize} total={result.total} />
      </div>
    </>
  );
}
