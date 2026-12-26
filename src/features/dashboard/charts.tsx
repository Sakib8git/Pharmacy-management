"use client";

import { useState } from "react";
import { format, parseISO } from "date-fns";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useFormat } from "@/components/layout/app-settings";
import { cn } from "@/lib/utils";
import { useT } from "@/i18n/client";

/*
 * Chart conventions (see dataviz skill): one y-axis, recessive grid, 2px lines,
 * 4px rounded bar ends, validated series colors (--series-1/--series-2),
 * hover tooltip on every chart, legend for ≥2 series, and a screen-reader table.
 */

interface TooltipRow {
  label: string;
  value: number;
  color: string;
}

function ChartTooltip({ title, rows }: { title: string; rows: TooltipRow[] }) {
  const { money } = useFormat();
  return (
    <div className="min-w-40 rounded-lg border bg-popover px-3 py-2 text-xs shadow-lg">
      <div className="mb-1.5 font-medium text-foreground">{title}</div>
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 py-0.5">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="size-2 rounded-full" style={{ background: r.color }} />
            {r.label}
          </span>
          <span className="num font-medium text-foreground">{money(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="flex items-center gap-4 text-xs text-muted-foreground">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="h-0.5 w-3.5 rounded-full" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

const axisProps = {
  tickLine: false,
  axisLine: false,
  tick: { fill: "var(--muted-foreground)", fontSize: 11 },
} as const;

export function SalesTrendChart({ data }: { data: { date: string; revenue: number; profit: number; count: number }[] }) {
  const { money } = useFormat();
  const t = useT();
  const totalRevenue = data.reduce((s, d) => s + d.revenue, 0);
  const totalProfit = data.reduce((s, d) => s + d.profit, 0);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex gap-6">
          <div>
            <div className="text-xs text-muted-foreground">{t("dashboard.revenue30")}</div>
            <div className="num text-lg font-semibold">{money(totalRevenue)}</div>
          </div>
          <div>
            <div className="text-xs text-muted-foreground">{t("dashboard.grossProfit")}</div>
            <div className="num text-lg font-semibold">{money(totalProfit)}</div>
          </div>
        </div>
        <Legend
          items={[
            { label: t("dashboard.revenue"), color: "var(--series-1)" },
            { label: t("dashboard.profit"), color: "var(--series-2)" },
          ]}
        />
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.18} />
                <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis dataKey="date" {...axisProps} tickFormatter={(d: string) => format(parseISO(d), "d MMM")} minTickGap={28} />
            <YAxis {...axisProps} width={56} tickFormatter={(v: number) => money(v, true).replace(/\.00$/, "")} />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeWidth: 1, strokeDasharray: "3 3" }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <ChartTooltip
                    title={`${format(parseISO(String(label)), "EEE, d MMM yyyy")} · ${payload[0].payload.count} sales`}
                    rows={[
                      { label: t("dashboard.revenue"), value: payload[0].payload.revenue, color: "var(--series-1)" },
                      { label: t("dashboard.profit"), value: payload[0].payload.profit, color: "var(--series-2)" },
                    ]}
                  />
                ) : null
              }
            />
            <Area type="monotone" dataKey="revenue" stroke="var(--series-1)" strokeWidth={2} fill="url(#revFill)" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
            <Area type="monotone" dataKey="profit" stroke="var(--series-2)" strokeWidth={2} fill="none" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Daily revenue and profit, last 30 days</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Revenue</th>
            <th>Profit</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.date}>
              <td>{d.date}</td>
              <td>{money(d.revenue)}</td>
              <td>{money(d.profit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function MonthlyRevenueChart({ data }: { data: { month: string; label: string; revenue: number; profit: number }[] }) {
  const { money } = useFormat();
  const t = useT();
  const [active, setActive] = useState<number | null>(null);
  return (
    <div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%" onMouseLeave={() => setActive(null)}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis dataKey="label" {...axisProps} interval="preserveStartEnd" />
            <YAxis {...axisProps} width={56} tickFormatter={(v: number) => money(v, true).replace(/\.00$/, "")} />
            <Tooltip
              cursor={{ fill: "var(--muted)", opacity: 0.6 }}
              content={({ active: isActive, payload }) =>
                isActive && payload?.length ? (
                  <ChartTooltip
                    title={format(parseISO(`${payload[0].payload.month}-01`), "MMMM yyyy")}
                    rows={[
                      { label: t("dashboard.revenue"), value: payload[0].payload.revenue, color: "var(--series-1)" },
                      { label: t("dashboard.profit"), value: payload[0].payload.profit, color: "var(--series-2)" },
                    ]}
                  />
                ) : null
              }
            />
            <Bar
              dataKey="revenue"
              radius={[4, 4, 0, 0]}
              fill="var(--series-1)"
              onMouseEnter={(_, i) => setActive(i)}
              shape={(props: unknown) => {
                const p = props as { x: number; y: number; width: number; height: number; index: number };
                const h = Math.max(p.height, 0);
                const r = Math.min(4, p.width / 2, h);
                return (
                  <path
                    d={`M${p.x},${p.y + h} L${p.x},${p.y + r} Q${p.x},${p.y} ${p.x + r},${p.y} L${p.x + p.width - r},${p.y} Q${p.x + p.width},${p.y} ${p.x + p.width},${p.y + r} L${p.x + p.width},${p.y + h} Z`}
                    fill="var(--series-1)"
                    opacity={active === null || active === p.index ? 1 : 0.45}
                  />
                );
              }}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Monthly revenue, last 12 months</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.month}>
              <td>{d.label}</td>
              <td>{money(d.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Ranked list with inline magnitude bars (single series → no legend). */
export function TopSellingList({ data }: { data: { medicineId: string; name: string; quantity: number; revenue: number }[] }) {
  const { money } = useFormat();
  const t = useT();
  const max = Math.max(...data.map((d) => d.revenue), 1);
  return (
    <ol className="space-y-3">
      {data.map((d, i) => (
        <li key={d.medicineId}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="num w-4 shrink-0 text-xs text-muted-foreground">{i + 1}</span>
              <span className="truncate font-medium">{d.name}</span>
            </span>
            <span className="num shrink-0 font-medium">{money(d.revenue)}</span>
          </div>
          <div className="mt-1.5 flex items-center gap-2 pl-6">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div className={cn("h-full rounded-full bg-series-1")} style={{ width: `${(d.revenue / max) * 100}%` }} />
            </div>
            <span className="num w-20 shrink-0 text-right text-xs text-muted-foreground">{d.quantity.toLocaleString()} {t("dashboard.units")}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}
