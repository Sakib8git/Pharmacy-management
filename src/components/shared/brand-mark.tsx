import { cn } from "@/lib/utils";

/** MediLedger logomark: a rounded capsule split by a cross — pharmacy + care. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn("size-8", className)}>
      <rect width="32" height="32" rx="9" className="fill-sidebar-primary" />
      <path d="M16 8.5v15M8.5 16h15" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" className="text-sidebar-primary-foreground" />
      <circle cx="16" cy="16" r="3.4" className="fill-sidebar-primary" />
      <circle cx="16" cy="16" r="1.6" className="fill-sidebar-primary-foreground" />
    </svg>
  );
}
