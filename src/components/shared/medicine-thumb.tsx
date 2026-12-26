import { Pill, Syringe, Droplets, FlaskConical, Stethoscope, Wind } from "lucide-react";
import { fileUrl } from "@/lib/files";
import { cn } from "@/lib/utils";

const FORM_ICON: Record<string, typeof Pill> = {
  Injection: Syringe,
  Infusion: Syringe,
  Syrup: FlaskConical,
  Suspension: FlaskConical,
  Solution: FlaskConical,
  Drops: Droplets,
  Inhaler: Wind,
  Device: Stethoscope,
};

export function MedicineThumb({
  imageKey,
  dosageForm,
  name,
  size = "md",
  className,
}: {
  imageKey: string | null;
  dosageForm?: string | null;
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const dims = size === "sm" ? "size-9" : size === "lg" ? "size-28" : "size-11";
  const url = fileUrl(imageKey);
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- served from our authenticated file route
      <img src={url} alt={name} className={cn(dims, "shrink-0 rounded-lg border bg-white object-contain", className)} loading="lazy" />
    );
  }
  const Icon = FORM_ICON[dosageForm ?? ""] ?? Pill;
  return (
    <span className={cn(dims, "flex shrink-0 items-center justify-center rounded-lg border bg-accent/60 text-accent-foreground", className)}>
      <Icon className={size === "lg" ? "size-10" : "size-4"} />
    </span>
  );
}
