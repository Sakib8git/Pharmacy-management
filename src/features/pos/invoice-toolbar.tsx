"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function InvoiceToolbar({ saleId, format, autoPrint }: { saleId: string; format: "a4" | "thermal"; autoPrint: boolean }) {
  useEffect(() => {
    if (!autoPrint) return;
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, [autoPrint]);

  return (
    <div className="flex items-center gap-2">
      <div className="flex rounded-lg border bg-card p-0.5 text-xs">
        {(["a4", "thermal"] as const).map((f) => (
          <Link
            key={f}
            href={`/invoice/${saleId}?format=${f}`}
            replace
            className={cn("rounded-md px-2.5 py-1", format === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {f === "a4" ? "A4" : "80mm"}
          </Link>
        ))}
      </div>
      <Button size="sm" onClick={() => window.print()}>
        <Printer /> Print
      </Button>
    </div>
  );
}
