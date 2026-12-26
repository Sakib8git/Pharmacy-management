import { cn } from "@/lib/utils";
import type { MovementType } from "@/types/domain";

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  initial: "Opening stock",
  purchase: "Purchase",
  sale: "Sale",
  stock_in: "Stock in",
  stock_out: "Stock out",
  adjustment: "Adjustment",
  expired_removal: "Expired write-off",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
};

const TONES: Record<MovementType, string> = {
  initial: "bg-info/10 text-info",
  purchase: "bg-success/12 text-success",
  stock_in: "bg-success/12 text-success",
  transfer_in: "bg-success/12 text-success",
  sale: "bg-primary/10 text-primary",
  stock_out: "bg-warning/15 text-warning",
  transfer_out: "bg-warning/15 text-warning",
  adjustment: "bg-muted text-foreground",
  expired_removal: "bg-destructive/10 text-destructive",
};

export function MovementTypeBadge({ type }: { type: MovementType }) {
  return <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", TONES[type])}>{MOVEMENT_LABELS[type] ?? type}</span>;
}
