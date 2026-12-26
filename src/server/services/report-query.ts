import { isDateKey, rangeForPreset } from "@/lib/dates";
import { GROUPINGS, REPORT_TYPES, type Grouping, type ReportQuery, type ReportType } from "./report.service";

type SP = Record<string, string | string[] | undefined> | URLSearchParams;

function get(sp: SP, key: string): string | undefined {
  if (sp instanceof URLSearchParams) return sp.get(key) ?? undefined;
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

/** Parses report parameters from page search params or an API URL, with safe defaults. */
export function parseReportQuery(sp: SP): ReportQuery {
  const typeRaw = get(sp, "type");
  const type: ReportType = REPORT_TYPES.includes(typeRaw as ReportType) ? (typeRaw as ReportType) : "sales";
  const fallback = rangeForPreset("this_month");
  const fromRaw = get(sp, "from");
  const toRaw = get(sp, "to");
  const from = fromRaw && isDateKey(fromRaw) ? fromRaw : fallback.from;
  const to = toRaw && isDateKey(toRaw) ? toRaw : fallback.to;
  const groupRaw = get(sp, "group");
  const grouping: Grouping = GROUPINGS.includes(groupRaw as Grouping) ? (groupRaw as Grouping) : "day";
  return { type, from, to, grouping };
}
