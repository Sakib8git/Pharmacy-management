import type { Metadata } from "next";
import Link from "next/link";
import { AlarmClock, HeartHandshake, Phone, Pill, ShoppingCart, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { DateText } from "@/components/layout/app-settings";
import { AddLoyalCustomerDialog, RefillBadge, RefillDialog, SupplyBar } from "@/features/loyal/components";
import { requirePage } from "@/server/auth/current-user";
import { getLoyalOverview, REFILL_ALERT_DAYS } from "@/server/services/loyal.service";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { getT } from "@/i18n/server";

export const metadata: Metadata = { title: "Loyal customers" };

export default async function LoyalCustomersPage() {
  const ctx = await requirePage("customers:view");
  const { due, customers, today } = await getLoyalOverview(ctx);
  const canManage = can(ctx.user.role, "customers:manage");
  const canSell = can(ctx.user.role, "pos:use");
  const overdue = due.filter((d) => d.status === "overdue" || d.status === "today").length;
  const tracked = customers.reduce((s, c) => s + c.items.length, 0);
  const t = await getT();

  return (
    <>
      <PageHeader
        title={t("loyal.title")}
        description={t("loyal.subtitle")}
        actions={canManage && <AddLoyalCustomerDialog />}
      />

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          { label: t("loyal.count"), value: customers.length, icon: Users, tone: "text-primary" },
          { label: t("loyal.tracked"), value: tracked, icon: Pill, tone: "text-info" },
          { label: t("loyal.refillDueStat", { days: REFILL_ALERT_DAYS }), value: due.length, icon: AlarmClock, tone: due.length ? "text-warning" : "text-muted-foreground" },
          { label: t("loyal.finishedStat"), value: overdue, icon: AlarmClock, tone: overdue ? "text-destructive" : "text-muted-foreground" },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border bg-card p-4">
            <div className="flex items-start justify-between">
              <span className="text-[13px] font-medium text-muted-foreground">{s.label}</span>
              <s.icon className={cn("size-4", s.tone)} />
            </div>
            <div className={cn("num mt-1 text-2xl font-semibold", s.value ? s.tone : "")}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* The section the pharmacist checks daily: whose medicine is about to finish. */}
      <section className="mb-6 rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              <AlarmClock className="size-4 text-warning" /> {t("loyal.refillDue")}
            </h2>
            <p className="text-xs text-muted-foreground">{t("loyal.refillDueDesc", { days: REFILL_ALERT_DAYS })}</p>
          </div>
        </div>
        {due.length === 0 ? (
          <EmptyState compact icon={HeartHandshake} title={t("loyal.noRefills")} description={t("loyal.noRefillsDesc", { days: REFILL_ALERT_DAYS })} />
        ) : (
          <ul className="divide-y">
            {due.map((d) => (
              <li key={d.id} className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/loyal/${d.customerId}`} className="font-medium hover:text-primary">
                      {d.customerName}
                    </Link>
                    {d.customerPhone && (
                      <a href={`tel:${d.customerPhone}`} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-primary">
                        <Phone className="size-3" /> {d.customerPhone}
                      </a>
                    )}
                  </div>
                  <div className="mt-0.5 text-sm">
                    {d.medicineName}
                    <span className="text-muted-foreground">
                      {" "}
                      · {t("loyal.givenOn", { days: d.daysSupply })} <DateText value={d.lastDispensedAt} />
                      {d.dosePerDay ? ` · ${t("loyal.perDay", { n: d.dosePerDay })}` : ""}
                    </span>
                  </div>
                  <div className="mt-2 max-w-sm">
                    <SupplyBar remaining={d.remaining} status={d.status} />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="text-right">
                    <RefillBadge daysLeft={d.daysLeft} status={d.status} />
                    <div className="mt-1 text-xs text-muted-foreground">
                      {d.daysLeft < 0 ? t("loyal.finishedOn") : t("loyal.runsOut")} <DateText value={d.runsOutOn} />
                    </div>
                  </div>
                  {canSell && (
                    <Button size="sm" asChild>
                      <Link href={`/pos?customer=${d.customerId}&add=${d.medicineId}`}>
                        <ShoppingCart /> {t("loyal.sellRefill")}
                      </Link>
                    </Button>
                  )}
                  {canManage && <RefillDialog item={d} today={today} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 font-semibold">{t("loyal.all")}</h2>
        {customers.length === 0 ? (
          <div className="rounded-xl border bg-card">
            <EmptyState icon={Users} title={t("loyal.none")} description={t("loyal.noneDesc")} action={canManage && <AddLoyalCustomerDialog />} />
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {customers.map(({ customer, items, next }) => (
              <Link key={customer.id} href={`/loyal/${customer.id}`} className="group rounded-xl border bg-card p-4 transition-all hover:-translate-y-px hover:border-primary/30 hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-medium group-hover:text-primary">{customer.name}</div>
                    <div className="text-xs text-muted-foreground">{customer.phone ?? t("loyal.noPhone")}</div>
                  </div>
                  <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                    {items.length === 1 ? t("loyal.medicine1") : t("loyal.medicinesN", { n: items.length })}
                  </span>
                </div>
                {next ? (
                  <div className="mt-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="truncate text-muted-foreground">{t("loyal.nextMed", { name: next.medicineName })}</span>
                      <RefillBadge daysLeft={next.daysLeft} status={next.status} />
                    </div>
                    <SupplyBar remaining={next.remaining} status={next.status} />
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-muted-foreground">{t("loyal.noMeds")}</p>
                )}
              </Link>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
