import type { NextRequest } from "next/server";
import { authorize } from "@/server/auth/current-user";
import { fileResponse, toCsv, toXlsx } from "@/server/export/table";
import { medicineExportTable } from "@/server/services/medicine-import.service";
import { AppError } from "@/lib/errors";
import { todayKey } from "@/lib/dates";

export async function GET(req: NextRequest) {
  try {
    const ctx = await authorize("medicines:view");
    const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
    const table = await medicineExportTable(ctx);
    const name = `medicines-${todayKey()}.${format}`;
    return format === "xlsx" ? fileResponse(await toXlsx({ ...table, plain: true }), name, "xlsx") : fileResponse(toCsv(table), name, "csv");
  } catch (err) {
    if (err instanceof AppError) return new Response(err.message, { status: err.code === "UNAUTHENTICATED" ? 401 : 403 });
    console.error("[export] medicines failed", err);
    return new Response("Export failed", { status: 500 });
  }
}
