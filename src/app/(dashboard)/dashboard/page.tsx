import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Boxes,
  CalendarClock,
  CalendarX2,
  CircleDollarSign,
  PackageX,
  Pill,
  Plus,
  ReceiptText,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard, pctChange } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { ExpiryBadge } from "@/components/shared/status-badges";
import { DateText, Money } from "@/components/layout/app-settings";
import { MonthlyRevenueChart, SalesTrendChart, TopSellingList } from "@/features/dashboard/charts";
import { requirePage } from "@/server/auth/current-user";
import { getDashboardData } from "@/server/services/dashboard.service";
import { getSettings } from "@/server/services/settings.service";
import { can } from "@/lib/permissions";
import { formatNumber } from "@/lib/money";
import { getT } from "@/i18n/server";
import { PaymentMethodLabel } from "@/components/shared/status-badges";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { user, repos, branchId } = await requirePage("dashboard:view");
  const settings = await getSettings(repos, branchId);
  const d = await getDashboardData(repos, branchId, settings.expiryAlertDays);
  const s = d.stats;
  const t = await getT();
  const hour = new Date().getHours();
  const greetingKey = hour < 12 ? "dashboard.morning" : hour < 17 ? "dashboard.afternoon" : "dashboard.evening";

  return (
    <>
      <PageHeader
        title={t(greetingKey, { name: user.name.split(" ")[0] })}
        description={`${format(new Date(), "EEEE, d MMMM yyyy")} · ${t("dashboard.intro", { pharmacy: settings.pharmacyName })}`}
        actions={
          <>
            {can(user.role, "purchases:manage") && (
              <Button variant="outline" asChild>
                <Link href="/purchases/new">
                  <ShoppingCart /> {t("dashboard.newPurchase")}
                </Link>
              </Button>
            )}
            {can(user.role, "pos:use") && (
              <Button asChild>
                <Link href="/pos">
                  <Plus /> {t("dashboard.newSale")}
                </Link>
              </Button>
            )}
          </>
        }
      />

      {/* Business KPIs */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t("dashboard.todaySales")}
          value={<Money value={s.todaySales} />}
          icon={ReceiptText}
          tone="primary"
          href="/sales"
          delta={(() => {
            const v = pctChange(s.todaySales, s.yesterdaySales);
            return v === null ? null : { value: v, label: t("dashboard.vsYesterday") };
          })()}
          hint={<span>{t("dashboard.invoices", { n: s.todaySaleCount })}</span>}
        />
        <StatCard
          label={t("dashboard.todayProfit")}
          value={<Money value={s.todayProfit} />}
          icon={TrendingUp}
          tone="success"
          hint={s.todaySales > 0 ? <span>{t("dashboard.margin", { pct: ((s.todayProfit / s.todaySales) * 100).toFixed(1) })}</span> : <span>{t("dashboard.noSalesToday")}</span>}
        />
        <StatCard
          label={t("dashboard.monthSales")}
          value={<Money value={s.monthSales} />}
          icon={CircleDollarSign}
          tone="info"
          href="/reports?type=sales&group=month"
          delta={(() => {
            const v = pctChange(s.monthSales, s.lastMonthSamePeriod);
            return v === null ? null : { value: v, label: t("dashboard.vsLastMonth") };
          })()}
          hint={
            <span>
              {t("dashboard.profit")} <Money value={s.monthProfit} />
            </span>
          }
        />
        <StatCard
          label={t("dashboard.monthPurchases")}
          value={<Money value={s.monthPurchases} />}
          icon={Wallet}
          tone="default"
          href="/purchases"
          hint={
            <span>
              {t("dashboard.allTime")} <Money value={s.totalPurchases} compact />
            </span>
          }
        />
      </section>

      {/* Inventory health */}
      <section className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label={t("dashboard.products")} value={formatNumber(s.totalProducts)} icon={Pill} href="/medicines" hint={<span>{t("dashboard.medicinesCount", { n: s.totalMedicines })}</span>} />
        <StatCard
          label={t("dashboard.availableStock")}
          value={formatNumber(s.availableUnits)}
          icon={Boxes}
          href="/inventory"
          hint={
            <span>
              {t("dashboard.value")} <Money value={s.stockValue} compact />
            </span>
          }
        />
        <StatCard label={t("dashboard.lowStock")} value={s.lowStock} icon={TrendingDown} tone={s.lowStock ? "warning" : "default"} href="/inventory?status=low" hint={t("dashboard.atOrBelowMin")} />
        <StatCard label={t("dashboard.outOfStock")} value={s.outOfStock} icon={PackageX} tone={s.outOfStock ? "danger" : "default"} href="/inventory?status=out" hint={t("dashboard.needReorder")} />
        <StatCard
          label={t("dashboard.expiringSoon")}
          value={s.expiringSoon}
          icon={CalendarClock}
          tone={s.expiringSoon ? "warning" : "default"}
          href="/expiry"
          hint={t("dashboard.batchesDays", { days: d.expiryAlertDays })}
        />
        <StatCard
          label={t("dashboard.expired")}
          value={s.expired}
          icon={CalendarX2}
          tone={s.expired ? "danger" : "default"}
          href="/expiry?tab=expired"
          hint={
            <span>
              <Money value={s.expiredValue} compact /> {t("dashboard.atCost")}
            </span>
          }
        />
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t("dashboard.salesAnalytics")}</CardTitle>
            <CardDescription>{t("dashboard.salesAnalyticsDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <SalesTrendChart data={d.daily} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("dashboard.topSelling")}</CardTitle>
            <CardDescription>{t("dashboard.topSellingDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            {d.topSelling.length ? <TopSellingList data={d.topSelling} /> : <EmptyState compact icon={Pill} title={t("dashboard.noSales30")} />}
          </CardContent>
        </Card>
      </section>

      <section className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t("dashboard.monthlyRevenue")}</CardTitle>
            <CardDescription>{t("dashboard.last12")}</CardDescription>
          </CardHeader>
          <CardContent>
            <MonthlyRevenueChart data={d.monthly} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("dashboard.lowStockNotifications")}</CardTitle>
            <CardDescription>{t("dashboard.belowMin")}</CardDescription>
            <CardAction>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/inventory?status=low">
                  {t("dashboard.viewAll")} <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {d.lowStockItems.length === 0 ? (
              <EmptyState compact icon={Boxes} title={t("dashboard.healthy")} />
            ) : (
              <ul className="divide-y">
                {d.lowStockItems.map((m) => {
                  const pct = Math.min(100, (m.stock / Math.max(m.minStock, 1)) * 100);
                  return (
                    <li key={m.id} className="py-2.5 first:pt-0 last:pb-0">
                      <Link href={`/medicines/${m.id}`} className="group block">
                        <div className="flex items-baseline justify-between gap-2 text-sm">
                          <span className="truncate font-medium group-hover:text-primary">
                            {m.name} <span className="text-muted-foreground">{m.strength}</span>
                          </span>
                          <span className={`num shrink-0 text-xs font-medium ${m.stock === 0 ? "text-destructive" : "text-warning"}`}>
                            {m.stock} / {m.minStock}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div className={`h-full rounded-full ${m.stock === 0 ? "bg-destructive" : "bg-warning"}`} style={{ width: `${Math.max(pct, 2)}%` }} />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>{t("dashboard.recentSales")}</CardTitle>
            <CardAction>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/sales">
                  {t("dashboard.allSales")} <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent className="px-0">
            {d.recentSales.length === 0 ? (
              <EmptyState compact icon={ReceiptText} title={t("dashboard.noSalesYet")} description={t("dashboard.noSalesYetDesc")} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-xs text-muted-foreground">
                      <th className="px-6 pb-2 font-medium">{t("dashboard.invoice")}</th>
                      <th className="px-3 pb-2 font-medium">{t("common.customer")}</th>
                      <th className="px-3 pb-2 font-medium">{t("dashboard.payment")}</th>
                      <th className="px-3 pb-2 font-medium">{t("dashboard.time")}</th>
                      <th className="px-6 pb-2 text-right font-medium">{t("common.total")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {d.recentSales.map((sale) => (
                      <tr key={sale.id} className="transition-colors hover:bg-muted/50">
                        <td className="px-6 py-2.5">
                          <Link href={`/sales/${sale.id}`} className="font-medium text-primary hover:underline">
                            {sale.invoiceNumber}
                          </Link>
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">{sale.customerName ?? t("common.walkIn")}</td>
                        <td className="px-3 py-2.5 text-muted-foreground"><PaymentMethodLabel method={sale.paymentMethod} /></td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                          <DateText value={sale.createdAt} withTime />
                        </td>
                        <td className="px-6 py-2.5 text-right font-medium">
                          <Money value={sale.total} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("dashboard.expiryAlerts")}</CardTitle>
            <CardDescription>{t("dashboard.expiryAlertsDesc", { days: d.expiryAlertDays })}</CardDescription>
            <CardAction>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/expiry">
                  {t("dashboard.tracker")} <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {d.expiryItems.length === 0 ? (
              <EmptyState compact icon={CalendarClock} title={t("dashboard.noExpiryRisks")} />
            ) : (
              <ul className="divide-y">
                {d.expiryItems.map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{b.medicineName}</div>
                      <div className="text-xs text-muted-foreground">
                        {t("dashboard.batch")} {b.batchNumber} · {b.quantity} {b.unitType}
                      </div>
                    </div>
                    <ExpiryBadge expiryDate={b.expiryDate} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>

      <section className="mt-4">
        <Card>
          <CardHeader>
            <CardTitle>{t("dashboard.recentActivity")}</CardTitle>
            {can(user.role, "activity:view") && (
              <CardAction>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/activity">
                    {t("dashboard.activityLog")} <ArrowRight />
                  </Link>
                </Button>
              </CardAction>
            )}
          </CardHeader>
          <CardContent>
            {d.recentActivity.length === 0 ? (
              <EmptyState compact title={t("dashboard.noActivity")} />
            ) : (
              <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
                {d.recentActivity.map((a) => (
                  <li key={a.id} className="flex gap-3">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary/60" />
                    <div className="min-w-0">
                      <div className="truncate text-sm">{a.description}</div>
                      <div className="text-xs text-muted-foreground">
                        {a.userName} · <DateText value={a.createdAt} withTime />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
    </>
  );
}
