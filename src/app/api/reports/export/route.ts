import type { NextRequest } from "next/server";
import { authorize } from "@/server/auth/current-user";
import { fileResponse, toCsv, toPdf, toXlsx, type ExportTable } from "@/server/export/table";
import { buildReport } from "@/server/services/report.service";
import { parseReportQuery } from "@/server/services/report-query";
import { getSettings } from "@/server/services/settings.service";
import { AppError } from "@/lib/errors";
import { formatNumber } from "@/lib/money";

/** GET /api/reports/export?type=sales&from=…&to=…&group=day&format=csv|xlsx|pdf */
export async function GET(req: NextRequest) {
  try {
    const ctx = await authorize("reports:view");
    const params = req.nextUrl.searchParams;
    const query = parseReportQuery(params);
    const format = params.get("format") === "xlsx" ? "xlsx" : params.get("format") === "pdf" ? "pdf" : "csv";
    const [report, settings] = await Promise.all([buildReport(ctx, query), getSettings(ctx.repos, ctx.branchId)]);
    const table: ExportTable = {
      title: `${settings.pharmacyName} — ${report.title}`,
      subtitle: `${report.subtitle} · amounts in ${settings.currency}`,
      columns: report.columns,
      rows: report.rows,
      summary: report.summary.map((s) => ({
        label: s.label,
        value: s.kind === "money" ? formatNumber(s.value / 100, 2) : s.kind === "percent" ? `${s.value}%` : formatNumber(s.value),
      })),
    };
    const name = `${report.type}-report-${query.from}_${query.to}.${format}`;
    if (format === "xlsx") return fileResponse(await toXlsx(table), name, "xlsx");
    if (format === "pdf") return fileResponse(toPdf(table), name, "pdf");
    return fileResponse(toCsv(table), name, "csv");
  } catch (err) {
    if (err instanceof AppError) {
      const status = err.code === "UNAUTHENTICATED" ? 401 : err.code === "FORBIDDEN" ? 403 : 400;
      return new Response(err.message, { status });
    }
    console.error("[export] report failed", err);
    return new Response("Export failed", { status: 500 });
  }
}
