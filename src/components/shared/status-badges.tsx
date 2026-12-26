"use client";

import { AlertTriangle, CalendarX2, CheckCircle2, CircleDashed, Clock, PackageX, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { daysUntil, expiryStatus, todayKey } from "@/lib/dates";
import type { PaymentStatus } from "@/types/domain";
import { useT } from "@/i18n/client";

const base = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap";

export function StockBadge({ stock, minStock }: { stock: number; minStock: number }) {
  const t = useT();
  if (stock <= 0)
    return (
      <span className={cn(base, "bg-destructive/10 text-destructive")}>
        <PackageX className="size-3" /> {t("stock.outOfStock")}
      </span>
    );
  if (stock <= minStock)
    return (
      <span className={cn(base, "bg-warning/15 text-warning")}>
        <TrendingDown className="size-3" /> {t("stock.lowStock")}
      </span>
    );
  return (
    <span className={cn(base, "bg-success/12 text-success")}>
      <CheckCircle2 className="size-3" /> {t("stock.inStock")}
    </span>
  );
}

export function ExpiryBadge({ expiryDate, today = todayKey() }: { expiryDate: string; today?: string }) {
  const t = useT();
  const status = expiryStatus(expiryDate, today);
  const days = daysUntil(expiryDate, today);
  if (status === "expired")
    return (
      <span className={cn(base, "bg-destructive/10 text-destructive")}>
        <CalendarX2 className="size-3" /> {days < 0 ? t("stock.expiredAgo", { n: Math.abs(days) }) : t("stock.expiredToday")}
      </span>
    );
  if (status === "30")
    return (
      <span className={cn(base, "bg-destructive/10 text-destructive")}>
        <AlertTriangle className="size-3" /> {t("stock.daysLeft", { n: days })}
      </span>
    );
  if (status === "60" || status === "90")
    return (
      <span className={cn(base, "bg-warning/15 text-warning")}>
        <Clock className="size-3" /> {t("stock.daysLeft", { n: days })}
      </span>
    );
  return (
    <span className={cn(base, "bg-muted text-muted-foreground")}>
      <CheckCircle2 className="size-3" /> {days > 365 ? t("stock.monthsLeft", { n: Math.floor(days / 30) }) : t("stock.daysLeft", { n: days })}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const t = useT();
  const map = {
    paid: ["bg-success/12 text-success", CheckCircle2, "Paid"],
    partial: ["bg-warning/15 text-warning", CircleDashed, "Partial"],
    unpaid: ["bg-destructive/10 text-destructive", AlertTriangle, "Unpaid"],
  } as const;
  const [tone, Icon, label] = map[status];
  return (
    <span className={cn(base, tone)}>
      <Icon className="size-3" /> {t(`paymentStatus.${status}`) || label}
    </span>
  );
}


export function PaymentMethodLabel({ method }: { method: string }) {
  const t = useT();
  return <>{t(`payment.${method}`)}</>;
}
