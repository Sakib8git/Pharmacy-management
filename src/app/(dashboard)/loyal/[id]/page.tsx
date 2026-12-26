import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, HeartHandshake, MapPin, Phone, Pill, ShoppingCart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { DateText, Money } from "@/components/layout/app-settings";
import { RefillBadge, RefillDialog, RegularItemActions, RegularMedicineDialog, RemoveLoyalButton, SupplyBar } from "@/features/loyal/components";
import { makeLoyalAction } from "@/features/loyal/actions";
import { requirePage } from "@/server/auth/current-user";
import { getLoyalCustomer } from "@/server/services/loyal.service";
import { can } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { getT } from "@/i18n/server";

export const metadata: Metadata = { title: "Loyal customer" };

export default async function LoyalCustomerPage({ params }: PageProps<"/loyal/[id]">) {
  const ctx = await requirePage("customers:view");
  const { id } = await params;
  const data = await getLoyalCustomer(ctx, id);
  if (!data) notFound();
  const { customer: c, items, today } = data;
  const canManage = can(ctx.user.role, "customers:manage");
  const canSell = can(ctx.user.role, "pos:use");
  const active = items.filter((i) => i.isActive);
  const dueIds = active.filter((i) => i.status !== "ok").map((i) => i.medicineId);
  const t = await getT();

  async function reAdd() {
    "use server";
    await makeLoyalAction({ customerId: id });
  }

  return (
    <>
      <div className="mb-4">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href="/loyal">
            <ArrowLeft /> {t("loyal.back")}
          </Link>
        </Button>
      </div>

      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{c.name}</h1>
            {c.isLoyal ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                <HeartHandshake className="size-3" /> {t("loyal.badge")}
              </span>
            ) : (
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{t("loyal.notLoyal")}</span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            {c.phone && (
              <a href={`tel:${c.phone}`} className="flex items-center gap-1.5 hover:text-primary">
                <Phone className="size-3.5" /> {c.phone}
              </a>
            )}
            {c.address && (
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5" /> {c.address}
              </span>
            )}
            <span>
              {t("loyal.purchasesSummary", { n: c.saleCount })} · <Money value={c.totalPurchases} />
              {c.outstanding > 0 && (
                <>
                  {" "}
                  · {t("common.due")} <Money value={c.outstanding} className="font-medium text-warning" />
                </>
              )}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href={`/customers/${c.id}`}>{t("loyal.history")}</Link>
          </Button>
          {canManage && c.isLoyal && <RemoveLoyalButton customerId={c.id} name={c.name} />}
          {canManage && !c.isLoyal && (
            <form action={reAdd}>
              <Button type="submit" variant="outline">
                <HeartHandshake /> {t("loyal.makeAgain")}
              </Button>
            </form>
          )}
          {canSell && (
            <Button variant="outline" asChild>
              <Link href={`/pos?customer=${c.id}${dueIds.length ? `&add=${dueIds.join(",")}` : ""}`}>
                <ShoppingCart /> {dueIds.length ? t("loyal.sellDue", { n: dueIds.length }) : t("loyal.newSale")}
              </Link>
            </Button>
          )}
          {canManage && c.isLoyal && <RegularMedicineDialog customerId={c.id} today={today} />}
        </div>
      </div>

      <section className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <div className="border-b px-4 py-3">
          <h2 className="font-semibold">{t("loyal.regular")}</h2>
          <p className="text-xs text-muted-foreground">{t("loyal.regularDesc", { name: c.name })}</p>
        </div>
        {items.length === 0 ? (
          <EmptyState icon={Pill} title={t("loyal.noRegular")} description={t("loyal.noRegularDesc")} action={canManage && c.isLoyal && <RegularMedicineDialog customerId={c.id} today={today} />} />
        ) : (
          <ul className="divide-y">
            {items.map((i) => (
              <li key={i.id} className={cn("grid gap-3 px-4 py-4 md:grid-cols-[1fr_auto] md:items-center", !i.isActive && "opacity-60")}>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/medicines/${i.medicineId}`} className="font-medium hover:text-primary">
                      {i.medicineName}
                    </Link>
                    <RefillBadge daysLeft={i.daysLeft} status={i.status} />
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                    <span>
                      {t("loyal.givenOn", { days: i.daysSupply })} <DateText value={i.lastDispensedAt} />
                    </span>
                    <span>
                      {i.daysLeft < 0 ? t("loyal.finishedOn") : t("loyal.runsOutOn")} <DateText value={i.runsOutOn} />
                    </span>
                    {i.dosePerDay && <span>{t("loyal.perDay", { n: i.dosePerDay })}</span>}
                    {i.notes && <span>{i.notes}</span>}
                  </div>
                  <div className="mt-2 max-w-md">
                    <SupplyBar remaining={i.remaining} status={i.status} />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {canSell && (
                    <Button size="sm" variant={i.status === "ok" ? "outline" : "default"} asChild>
                      <Link href={`/pos?customer=${c.id}&add=${i.medicineId}`}>
                        <ShoppingCart /> {t("loyal.sellRefill")}
                      </Link>
                    </Button>
                  )}
                  {canManage && <RefillDialog item={i} today={today} />}
                  {canManage && <RegularItemActions customerId={c.id} item={i} today={today} />}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
