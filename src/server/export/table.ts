import "server-only";
import Papa from "papaparse";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

/** A format-neutral table used by every CSV / Excel / PDF export. */
export interface ExportColumn {
  key: string;
  label: string;
  type?: "text" | "number" | "money" | "date";
}

export interface ExportTable {
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  /** Money values are integer paisa; they are converted to decimals on export. */
  rows: Record<string, string | number | null>[];
  summary?: { label: string; value: string }[];
  /** Excel only: header on row 1 with no title rows (re-importable files). */
  plain?: boolean;
}

function cell(col: ExportColumn, v: string | number | null): string | number {
  if (v === null || v === undefined) return "";
  if (col.type === "money" && typeof v === "number") return Math.round(v) / 100;
  return v;
}

export function toCsv(t: ExportTable): string {
  const data = t.rows.map((r) => Object.fromEntries(t.columns.map((c) => [c.label, cell(c, r[c.key])])));
  // Excel opens UTF-8 CSV correctly (৳ etc.) when a BOM is present.
  return "﻿" + Papa.unparse({ fields: t.columns.map((c) => c.label), data: data.map((d) => t.columns.map((c) => d[c.label])) });
}

export async function toXlsx(t: ExportTable): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Nirapod Pharmacy Management";
  const ws = wb.addWorksheet(t.title.slice(0, 31).replace(/[\\/?*[\]:]/g, "-"));
  let rowIdx = 1;
  if (!t.plain) {
    ws.getCell(rowIdx, 1).value = t.title;
    ws.getCell(rowIdx, 1).font = { bold: true, size: 14 };
    rowIdx++;
    if (t.subtitle) {
      ws.getCell(rowIdx, 1).value = t.subtitle;
      ws.getCell(rowIdx, 1).font = { color: { argb: "FF666666" } };
      rowIdx++;
    }
    rowIdx++;
  }
  const header = ws.getRow(rowIdx);
  t.columns.forEach((c, i) => {
    const h = header.getCell(i + 1);
    h.value = c.label;
    h.font = { bold: true, color: { argb: "FFFFFFFF" } };
    h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
  });
  for (const r of t.rows) {
    rowIdx++;
    const row = ws.getRow(rowIdx);
    t.columns.forEach((c, i) => {
      const v = cell(c, r[c.key]);
      const target = row.getCell(i + 1);
      target.value = v;
      if (c.type === "money") target.numFmt = "#,##0.00";
    });
  }
  if (t.summary?.length) {
    rowIdx += 2;
    for (const s of t.summary) {
      ws.getCell(rowIdx, 1).value = s.label;
      ws.getCell(rowIdx, 1).font = { bold: true };
      ws.getCell(rowIdx, 2).value = s.value;
      rowIdx++;
    }
  }
  ws.columns.forEach((col, i) => {
    const c = t.columns[i];
    const longest = Math.max(c?.label.length ?? 10, ...t.rows.slice(0, 200).map((r) => String(r[c?.key ?? ""] ?? "").length));
    col.width = Math.min(Math.max(longest + 2, 10), 48);
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function toPdf(t: ExportTable): Buffer {
  const landscape = t.columns.length > 6;
  const doc = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  doc.setFontSize(15);
  doc.text(t.title, 40, 44);
  doc.setFontSize(9);
  doc.setTextColor(110);
  if (t.subtitle) doc.text(t.subtitle, 40, 60);
  doc.setTextColor(0);
  let startY = t.subtitle ? 74 : 60;
  if (t.summary?.length) {
    doc.setFontSize(9);
    const line = t.summary.map((s) => `${s.label}: ${s.value}`).join("    ");
    const wrapped = doc.splitTextToSize(line, doc.internal.pageSize.getWidth() - 80);
    doc.text(wrapped, 40, startY);
    startY += wrapped.length * 12 + 6;
  }
  autoTable(doc, {
    startY,
    head: [t.columns.map((c) => c.label)],
    body: t.rows.map((r) =>
      t.columns.map((c) => {
        const v = cell(c, r[c.key]);
        // jsPDF's built-in fonts cannot render "৳", so amounts are plain decimals.
        return c.type === "money" && typeof v === "number" ? v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v);
      }),
    ),
    styles: { fontSize: 8, cellPadding: 4 },
    headStyles: { fillColor: [15, 118, 110] },
    columnStyles: Object.fromEntries(t.columns.map((c, i) => [i, { halign: c.type === "money" || c.type === "number" ? "right" : "left" }])),
    didDrawPage: () => {
      const page = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(140);
      doc.text(`Page ${page}`, doc.internal.pageSize.getWidth() - 70, doc.internal.pageSize.getHeight() - 20);
      doc.setTextColor(0);
    },
  });
  return Buffer.from(doc.output("arraybuffer"));
}

export function fileResponse(body: string | Buffer, filename: string, format: "csv" | "xlsx" | "pdf") {
  const types = {
    csv: "text/csv; charset=utf-8",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    pdf: "application/pdf",
  };
  const payload = typeof body === "string" ? body : new Uint8Array(body);
  return new Response(payload, {
    headers: {
      "Content-Type": types[format],
      "Content-Disposition": `attachment; filename="${filename.replace(/[^\w.-]+/g, "_")}"`,
      "Cache-Control": "no-store",
    },
  });
}
