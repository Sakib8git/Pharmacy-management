import { AlertTriangle, CalendarX2, CheckCircle2, CircleDashed, Clock, PackageX, TrendingDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { daysUntil, expiryStatus, todayKey } from "@/lib/dates";
import type { PaymentStatus } from "@/types/domain";

const base = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap";

export function StockBadge({ stock, minStock }: { stock: number; minStock: number }) {
  if (stock <= 0)
    return (
      <span className={cn(base, "bg-destructive/10 text-destructive")}>
        <PackageX className="size-3" /> Out of stock
      </span>
    );
  if (stock <= minStock)
    return (
      <span className={cn(base, "bg-warning/15 text-warning")}>
        <TrendingDown className="size-3" /> Low stock
      </span>
    );
  return (
    <span className={cn(base, "bg-success/12 text-success")}>
      <CheckCircle2 className="size-3" /> In stock
    </span>
  );
}

export function ExpiryBadge({ expiryDate, today = todayKey() }: { expiryDate: string; today?: string }) {
  const status = expiryStatus(expiryDate, today);
  const days = daysUntil(expiryDate, today);
  if (status === "expired")
    return (
      <span className={cn(base, "bg-destructive/10 text-destructive")}>
        <CalendarX2 className="size-3" /> Expired{days < 0 ? ` ${Math.abs(days)}d ago` : " today"}
      </span>
    );
  if (status === "30")
    return (
      <span className={cn(base, "bg-destructive/10 text-destructive")}>
        <AlertTriangle className="size-3" /> {days}d left
      </span>
    );
  if (status === "60" || status === "90")
    return (
      <span className={cn(base, "bg-warning/15 text-warning")}>
        <Clock className="size-3" /> {days}d left
      </span>
    );
  return (
    <span className={cn(base, "bg-muted text-muted-foreground")}>
      <CheckCircle2 className="size-3" /> {days > 365 ? `${Math.floor(days / 30)}mo left` : `${days}d left`}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const map = {
    paid: ["bg-success/12 text-success", CheckCircle2, "Paid"],
    partial: ["bg-warning/15 text-warning", CircleDashed, "Partial"],
    unpaid: ["bg-destructive/10 text-destructive", AlertTriangle, "Unpaid"],
  } as const;
  const [tone, Icon, label] = map[status];
  return (
    <span className={cn(base, tone)}>
      <Icon className="size-3" /> {label}
    </span>
  );
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  card: "Card",
  mobile_banking: "Mobile banking",
};
