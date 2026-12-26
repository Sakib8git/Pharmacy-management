"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Boxes, History, Layers } from "lucide-react";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/inventory", label: "Stock levels", icon: Boxes },
  { href: "/inventory/batches", label: "Batches", icon: Layers },
  { href: "/inventory/history", label: "Stock history", icon: History },
];

export function InventoryTabs() {
  const pathname = usePathname();
  return (
    <nav className="mb-5 flex gap-1 overflow-x-auto border-b" aria-label="Inventory sections">
      {TABS.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            className={cn(
              "-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors",
              active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <t.icon className="size-4" />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
