"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";

/** Updates URL search params (filters live in the URL so they survive refresh and can be shared). */
export function useUpdateParams() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const update = (patch: Record<string, string | null | undefined>, opts: { resetPage?: boolean } = { resetPage: true }) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined || v === "" || v === "all") next.delete(k);
      else next.set(k, v);
    }
    if (opts.resetPage !== false) next.delete("page");
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };
  return { update, pending, params };
}

export function SearchInput({ placeholder = "Search…", param = "q", className }: { placeholder?: string; param?: string; className?: string }) {
  const { update, pending, params } = useUpdateParams();
  const [value, setValue] = useState(params.get(param) ?? "");
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => update({ [param]: value.trim() || null }), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      {pending ? (
        <Loader2 className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
      ) : (
        <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
      )}
      <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} className="h-9 pr-8 pl-8" aria-label={placeholder} />
      {value && (
        <button type="button" onClick={() => setValue("")} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground" aria-label="Clear search">
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export function FilterSelect({
  param,
  options,
  placeholder,
  allLabel = "All",
  className,
}: {
  param: string;
  options: { value: string; label: string }[];
  placeholder: string;
  allLabel?: string;
  className?: string;
}) {
  const { update, params } = useUpdateParams();
  return (
    <Select value={params.get(param) ?? "all"} onValueChange={(v) => update({ [param]: v })}>
      <SelectTrigger className={cn("h-9 w-full sm:w-44", className)} aria-label={placeholder}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{allLabel}</SelectItem>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** From/to date inputs bound to `from` and `to` URL params. */
export function DateRangeFilter({ className }: { className?: string }) {
  const { update, params } = useUpdateParams();
  const t = useT();
  const from = params.get("from") ?? "";
  const to = params.get("to") ?? "";
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Input type="date" aria-label="From date" value={from} max={to || undefined} onChange={(e) => update({ from: e.target.value || null })} className="h-9 w-[9.5rem]" />
      <span className="text-xs text-muted-foreground">{t("common.to")}</span>
      <Input type="date" aria-label="To date" value={to} min={from || undefined} onChange={(e) => update({ to: e.target.value || null })} className="h-9 w-[9.5rem]" />
      {(from || to) && (
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Clear dates" onClick={() => update({ from: null, to: null })}>
          <X />
        </Button>
      )}
    </div>
  );
}

export function SortHeader({ label, field, className, defaultDir = "asc" }: { label: string; field: string; className?: string; defaultDir?: "asc" | "desc" }) {
  const { update, params } = useUpdateParams();
  const active = params.get("sort") === field;
  const dir = params.get("dir") === "desc" ? "desc" : "asc";
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <button
      type="button"
      onClick={() => update({ sort: field, dir: active ? (dir === "asc" ? "desc" : "asc") : defaultDir })}
      className={cn("inline-flex items-center gap-1 hover:text-foreground", active && "text-foreground", className)}
    >
      {label}
      <Icon className={cn("size-3.5", !active && "opacity-40")} />
    </button>
  );
}

export function Pagination({ page, pageSize, total }: { page: number; pageSize: number; total: number }) {
  const params = useSearchParams();
  const t = useT();
  const pathname = usePathname();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const href = (p: number) => {
    const next = new URLSearchParams(params.toString());
    if (p <= 1) next.delete("page");
    else next.set("page", String(p));
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t px-4 py-3 text-sm text-muted-foreground sm:flex-row">
      <span className="num">{t("common.showing", { from, to, total: total.toLocaleString() })}</span>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" asChild={page > 1} disabled={page <= 1}>
          {page > 1 ? (
            <Link href={href(page - 1)} scroll={false}>
              <ChevronLeft /> {t("common.previous")}
            </Link>
          ) : (
            <span>
              <ChevronLeft /> {t("common.previous")}
            </span>
          )}
        </Button>
        <span className="num px-2">{t("common.pageOf", { page, pages })}</span>
        <Button variant="outline" size="sm" asChild={page < pages} disabled={page >= pages}>
          {page < pages ? (
            <Link href={href(page + 1)} scroll={false}>
              {t("common.next")} <ChevronRight />
            </Link>
          ) : (
            <span>
              {t("common.next")} <ChevronRight />
            </span>
          )}
        </Button>
      </div>
    </div>
  );
}
