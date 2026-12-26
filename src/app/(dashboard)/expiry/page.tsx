import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CalendarCheck, CalendarClock, CalendarX2, Clock, ShieldBan } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { SearchInput } from "@/components/shared/url-state";
import { ExpiryBadge } from "@/components/shared/status-badges";
import { DateText, Money } from "@/components/layout/app-settings";
import { WriteOffButton } from "@/features/inventory/stock-dialogs";
import { requirePage } from "@/server/auth/current-user";
import { getExpiryOverview, type ExpiryWindow } from "@/server/services/inventory.service";
import { can } from "@/lib/permissions";
import { oneOf, str } from "@/lib/params";
import { daysUntil } from "@/lib/dates";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Expiry management" };

const WINDOWS: { key: ExpiryWindow; label: string; hint: string; icon: typeof Clock; tone: string; active: string }[] = [
  { key: "expired", label: "Expired", hint: "Blocked from sale", icon: CalendarX2, tone: "text-destructive", active: "border-destructive/50 bg-destructive/[0.06]" },
  { key: "30", label: "Within 30 days", hint: "Sell first or return", icon: AlertTriangle, tone: "text-destructive", active: "border-destructive/40 bg-destructive/[0.04]" },
  { key: "60", label: "31–60 days", hint: "Plan promotions", icon: Clock, tone: "text-warning", active: "border-warning/50 bg-warning/[0.07]" },
  { key: "90", label: "61–90 days", hint: "Watch list", icon: CalendarClock, tone: "text-warning", active: "border-warning/40 bg-warning/[0.05]" },
];

export default async function ExpiryPage({ searchParams }: PageProps<"/expiry">) {
  const ctx = await requirePage("inventory:view");
  const sp = await searchParams;
  const tab = oneOf(sp, "tab", ["expired", "30", "60", "90"] as const, "expired");
  const q = str(sp, "q");
  const { buckets, summary, today } = await getExpiryOverview(ctx, q);
  const rows = buckets[tab];
  const canManage = can(ctx.user.role, "inventory:manage");
  const tabHref = (key: string) => {
    const p = new URLSearchParams();
    p.set("tab", key);
    if (q) p.set("q", q);
    return `/expiry?${p.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Expiry management"
        description="Batches with stock that are expired or expiring within 90 days. Expired batches are automatically excluded from sales."
      />

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {WINDOWS.map((w) => {
          const s = summary.find((x) => x.key === w.key)!;
          const active = tab === w.key;
          return (
            <Link
              key={w.key}
              href={tabHref(w.key)}
              scroll={false}
              aria-current={active ? "page" : undefined}
              className={cn("rounded-xl border bg-card p-4 transition-all hover:-translate-y-px hover:shadow-md", active && w.active)}
            >
              <div className="flex items-start justify-between">
                <span className="text-[13px] font-medium text-muted-foreground">{w.label}</span>
                <w.icon className={cn("size-4", s.count ? w.tone : "text-muted-foreground")} />
              </div>
              <div className={cn("num mt-1 text-2xl font-semibold", s.count ? w.tone : "")}>{s.count}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                batches · <Money value={s.value} compact /> at cost
              </div>
              <div className="mt-2 text-[11px] text-muted-foreground">{w.hint}</div>
            </Link>
          );
        })}
      </div>

      {tab === "expired" && rows.length > 0 && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/[0.05] px-4 py-3 text-sm">
          <ShieldBan className="mt-0.5 size-4 shrink-0 text-destructive" />
          <p>
            <strong className="text-destructive">These batches cannot be sold.</strong> The POS skips them automatically. Remove them from the shelf and write them off
            so stock figures stay accurate.
          </p>
        </div>
      )}

      <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="border-b p-3">
          <SearchInput placeholder="Search medicine or batch…" />
        </div>
        {rows.length === 0 ? (
          <EmptyState
            icon={CalendarCheck}
            title={tab === "expired" ? "No expired stock on the shelf" : "Nothing expiring in this window"}
            description={q ? "No batches match your search." : "Great — nothing needs attention here."}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Medicine</th>
                  <th className="px-3 py-2.5 font-medium">Batch</th>
                  <th className="px-3 py-2.5 text-right font-medium">Quantity</th>
                  <th className="px-3 py-2.5 text-right font-medium">Value (cost)</th>
                  <th className="px-3 py-2.5 font-medium">Expiry date</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  {canManage && tab === "expired" && <th className="px-4 py-2.5" />}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((b) => {
                  const days = daysUntil(b.expiryDate, today);
                  return (
                    <tr key={b.id} className="hover:bg-muted/40">
                      <td className="px-4 py-2.5">
                        <Link href={`/medicines/${b.medicineId}`} className="font-medium hover:text-primary">
                          {b.medicineName} <span className="font-normal text-muted-foreground">{b.strength}</span>
                        </Link>
                        <div className="text-xs text-muted-foreground">{b.genericName}</div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs">{b.batchNumber}</td>
                      <td className="num px-3 py-2.5 text-right font-medium">
                        {b.quantity.toLocaleString()} <span className="text-xs font-normal text-muted-foreground">{b.unitType}</span>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Money value={b.quantity * b.purchasePrice} />
                      </td>
                      <td className="px-3 py-2.5">
                        <DateText value={b.expiryDate} />
                        <div className="text-xs text-muted-foreground">{days <= 0 ? `${Math.abs(days)} days ago` : `in ${days} days`}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <ExpiryBadge expiryDate={b.expiryDate} today={today} />
                      </td>
                      {canManage && tab === "expired" && (
                        <td className="px-4 py-2.5 text-right">
                          <WriteOffButton
                            batch={{ id: b.id, batchNumber: b.batchNumber, quantity: b.quantity, medicineName: b.medicineName, unitType: b.unitType, valueAtCost: b.quantity * b.purchasePrice }}
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
