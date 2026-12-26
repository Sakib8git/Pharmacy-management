"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NativeSelect } from "@/components/shared/form";
import { useFormat } from "@/components/layout/app-settings";
import { rangeForPreset, type RangePreset } from "@/lib/dates";

const PRESETS: { value: RangePreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "this_week", label: "This week" },
  { value: "30d", label: "Last 30 days" },
  { value: "this_month", label: "This month" },
  { value: "this_year", label: "This year" },
];

export function ReportControls({ from, to, grouping, showRange, showGrouping }: { from: string; to: string; grouping: string; showRange: boolean; showGrouping: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) next.set(k, v);
    startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };

  const exportHref = (format: string) => {
    const next = new URLSearchParams(params.toString());
    next.set("from", from);
    next.set("to", to);
    next.set("group", grouping);
    next.set("format", format);
    return `/api/reports/export?${next.toString()}`;
  };

  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
      {showRange && (
        <>
          <NativeSelect
            aria-label="Date range preset"
            className="lg:w-40"
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              const r = rangeForPreset(e.target.value as RangePreset);
              update({ from: r.from, to: r.to });
            }}
          >
            <option value="">Quick range…</option>
            {PRESETS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </NativeSelect>
          <div className="flex items-center gap-1.5">
            <Input type="date" aria-label="From" value={from} max={to} onChange={(e) => e.target.value && update({ from: e.target.value })} className="h-9 w-[9.5rem]" />
            <span className="text-xs text-muted-foreground">to</span>
            <Input type="date" aria-label="To" value={to} min={from} onChange={(e) => e.target.value && update({ to: e.target.value })} className="h-9 w-[9.5rem]" />
          </div>
        </>
      )}
      {showGrouping && (
        <NativeSelect aria-label="Group by" value={grouping} onChange={(e) => update({ group: e.target.value })} className="lg:w-36">
          <option value="day">Daily</option>
          <option value="week">Weekly</option>
          <option value="month">Monthly</option>
          <option value="year">Yearly</option>
        </NativeSelect>
      )}
      {pending && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      <div className="lg:ml-auto">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              <Download /> Export
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <a href={exportHref("pdf")}>
                <FileText /> PDF
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={exportHref("xlsx")}>
                <FileSpreadsheet /> Excel (.xlsx)
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={exportHref("csv")}>
                <FileText /> CSV
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

/** Single-series bar chart for report trends (validated --series-1 color, hover tooltip). */
export function ReportChart({ data, label }: { data: { label: string; value: number }[]; label: string }) {
  const { money } = useFormat();
  return (
    <div className="h-60">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} minTickGap={16} tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)} />
          <YAxis tickLine={false} axisLine={false} width={60} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickFormatter={(v: number) => money(v, true).replace(/\.00$/, "")} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.6 }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-lg">
                  <div className="font-medium">{payload[0].payload.label}</div>
                  <div className="mt-1 flex items-center gap-1.5 text-muted-foreground">
                    <span className="size-2 rounded-full bg-series-1" />
                    {label}: <span className="num font-medium text-foreground">{money(payload[0].payload.value)}</span>
                  </div>
                </div>
              ) : null
            }
          />
          <Bar dataKey="value" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={48} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
