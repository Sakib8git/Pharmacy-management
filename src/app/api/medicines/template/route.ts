import type { NextRequest } from "next/server";
import { authorize } from "@/server/auth/current-user";
import { fileResponse, toCsv, toXlsx } from "@/server/export/table";
import { importTemplateTable } from "@/server/services/medicine-import.service";
import { AppError } from "@/lib/errors";

export async function GET(req: NextRequest) {
  try {
    await authorize("medicines:manage");
    const format = req.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
    const table = importTemplateTable();
    return format === "xlsx"
      ? fileResponse(await toXlsx({ ...table, title: "Import", plain: true }), "medicine-import-template.xlsx", "xlsx")
      : fileResponse(toCsv(table), "medicine-import-template.csv", "csv");
  } catch (err) {
    if (err instanceof AppError) return new Response(err.message, { status: 403 });
    console.error("[export] template failed", err);
    return new Response("Failed", { status: 500 });
  }
}
