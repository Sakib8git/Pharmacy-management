import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { DateText, Money } from "@/components/layout/app-settings";
import { ReportChart, ReportControls } from "@/features/reports/report-controls";
import { requirePage } from "@/server/auth/current-user";
import { buildReport, REPORT_DEFS, REPORT_TYPES } from "@/server/services/report.service";
import { parseReportQuery } from "@/server/services/report-query";
import { AppError } from "@/lib/errors";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const ctx = await requirePage("reports:view");
  const sp = await searchParams;
  const query = parseReportQuery(sp);
  const def = REPORT_DEFS[query.type];
  let report: Awaited<ReturnType<typeof buildReport>> | null = null;
  let error: string | null = null;
  try {
    report = await buildReport(ctx, query);
  } catch (err) {
    if (err instanceof AppError) error = err.message;
    else throw err;
  }
  const tabHref = (type: string) => {
    const p = new URLSearchParams({ type, from: query.from, to: query.to, group: query.grouping });
    return `/reports?${p.toString()}`;
  };

  return (
    <>
      <PageHeader title="Reports" description="Business reports built from your real transactions. Export any report as PDF, Excel or CSV." />
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-1 overflow-x-auto lg:flex-col" aria-label="Report types">
          {REPORT_TYPES.map((t) => (
            <Link
              key={t}
              href={tabHref(t)}
              scroll={false}
              className={cn(
                "rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors",
                t === query.type ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {REPORT_DEFS[t].label}
            </Link>
          ))}
        </nav>

        <div className="min-w-0 space-y-4">
          <div className="rounded-xl border bg-card p-4">
            <div className="mb-3">
              <h2 className="font-semibold">{def.label}</h2>
              <p className="text-sm text-muted-foreground">{def.description}</p>
            </div>
            <ReportControls from={query.from} to={query.to} grouping={query.grouping} showRange={def.range} showGrouping={def.grouping} />
          </div>

          {error && <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}</div>}

          {report && (
            <>
              <div className="grid grid-cols-2 gap-3 xl:grid-cols-3 2xl:grid-cols-6">
                {report.summary.map((s) => (
                  <div key={s.label} className="rounded-xl border bg-card px-4 py-3">
                    <div className="truncate text-xs text-muted-foreground" title={s.label}>
                      {s.label}
                    </div>
                    <div className={cn("num mt-0.5 text-lg font-semibold", s.kind === "money" && s.value < 0 && "text-destructive")}>
                      {s.kind === "money" ? <Money value={s.value} /> : s.kind === "percent" ? `${s.value}%` : s.value.toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>

              {report.chart && report.chart.length > 1 && (
                <Card>
                  <CardHeader>
                    <CardTitle>{report.chartLabel}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ReportChart data={report.chart} label={report.chartLabel ?? ""} />
                  </CardContent>
                </Card>
              )}

              <div className="rounded-xl border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
                <div className="flex items-center justify-between border-b px-4 py-3 text-sm">
                  <span className="font-medium">{report.rows.length.toLocaleString()} rows</span>
                  <span className="text-muted-foreground">{report.subtitle}</span>
                </div>
                {report.rows.length === 0 ? (
                  <EmptyState icon={BarChart3} title="No data for this report" description="Try a different date range." />
                ) : (
                  <div className="max-h-[640px] overflow-auto">
                    <table className="w-full min-w-[720px] text-sm">
                      <thead className="sticky top-0 bg-muted/90 text-left text-xs text-muted-foreground backdrop-blur">
                        <tr>
                          {report.columns.map((c) => (
                            <th key={c.key} className={cn("px-4 py-2.5 font-medium whitespace-nowrap", (c.type === "money" || c.type === "number") && "text-right")}>
                              {c.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {report.rows.map((row, i) => (
                          <tr key={i} className="hover:bg-muted/40">
                            {report!.columns.map((c) => {
                              const v = row[c.key];
                              return (
                                <td key={c.key} className={cn("px-4 py-2", (c.type === "money" || c.type === "number") && "num text-right", i >= 0 && c === report!.columns[0] && "font-medium")}>
                                  {v === null || v === undefined || v === "" ? (
                                    <span className="text-muted-foreground">—</span>
                                  ) : c.type === "money" ? (
                                    <Money value={Number(v)} className={Number(v) < 0 ? "text-destructive" : undefined} />
                                  ) : c.type === "date" ? (
                                    <DateText value={String(v)} />
                                  ) : c.type === "number" ? (
                                    Number(v).toLocaleString()
                                  ) : (
                                    String(v)
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
