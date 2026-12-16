/**
 * The Reports Center register as a printable / exportable table: which columns a report shows and how each cell reads in the viewer's language.
 * The screen, Print / PDF and Excel all use these cells, so they cannot disagree. Pure: no window, no fetch.
 */
import type { CenterDomain, CenterRow } from "@/lib/reports/center-totals";
import type { PrintTemplateStyle } from "@/lib/reports/print-template-style";
import { currencyLabel } from "@/lib/i18n/currency-label";
import { translateCountry, translateValue } from "@/lib/i18n/table-values";
import { localizeName } from "@/lib/i18n/transliteration";

export type CenterColumn = "serials" | "user" | "date" | "type" | "entry" | "reference" | "party" | "bl" | "container" | "truck" | "vessel" | "port" | "country" | "branch" | "currency" | "amount" | "balance" | "status";

export const PRINT_COLUMNS: Record<CenterDomain, readonly CenterColumn[]> = {
  business: ["serials", "date", "type", "entry", "reference", "party", "branch", "user", "currency", "amount", "balance", "status"],
  shipping: ["date", "type", "entry", "party", "bl", "container", "truck", "vessel", "port", "branch", "user", "currency", "amount", "status"]
};

const money = (v: number | null) => (v == null ? "" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** One cell as text. Names, currencies, countries and statuses follow the language; numbers, dates and references stay as saved. */
export function centerCell(row: CenterRow, column: CenterColumn, lang: string, typeLabel: (key: string) => string): string {
  switch (column) {
    case "date": return row.date;
    case "serials": return row.serials ? row.serials.branch || row.serials.country || row.serials.global || row.serials.entry : "";
    case "user": return localizeName(row.userName, lang);
    case "type": return typeLabel(row.type);
    case "entry": return row.entryNo;
    case "reference": return row.referenceNo;
    case "party": return localizeName(row.party, lang);
    case "bl": return row.blNumber;
    case "container": return row.container;
    case "truck": return row.truck;
    case "vessel": return localizeName(row.vessel, lang);
    case "port": return row.port.split(" → ").map((p) => localizeName(p, lang)).join(" → ");
    case "country": return row.countryName ? translateCountry(row.countryName, lang) : "";
    case "branch": return localizeName(row.branchName, lang);
    case "currency": return currencyLabel(row.currency, lang);
    case "amount": return money(row.amount);
    case "balance": return money(row.balance);
    case "status": return row.status ? translateValue(lang, row.status.replace(/_/g, " ")) : "";
  }
}

export type ReportLevel = "global" | "country" | "main_branch" | "branch" | "own";

/** The report's own title and opening template: each kind of login gets its report, limited to its scope by the server. */
export function reportIdentity(level: ReportLevel, domain: CenterDomain): { titleKey: string; fallback: string; template: PrintTemplateStyle } {
  if (domain === "shipping") return { titleKey: "rc.report.shipping", fallback: "Shipping Line Report", template: "shipping" };
  if (level === "global") return { titleKey: "rc.report.global", fallback: "Super Admin Full Report", template: "modern" };
  if (level === "country") return { titleKey: "rc.report.country", fallback: "Country Report", template: "professional" };
  if (level === "own") return { titleKey: "rc.report.own", fallback: "My Records Report", template: "compact" };
  return { titleKey: "rc.report.branch", fallback: "Branch Report", template: "compact" };
}

/** CSV for Excel (UTF-8 with BOM). A cell that a spreadsheet would run as a formula is neutralised. */
export function toCsv(head: string[], body: string[][]): string {
  const cell = (v: string) => {
    const numeric = /^-?[\d,]+(\.\d+)?$/.test(v);
    const safe = !numeric && /^[=+\-@\t\r]/.test(v) ? `'${v}` : numeric ? v.replace(/,/g, "") : v;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return "\uFEFF" + [head, ...body].map((r) => r.map(cell).join(",")).join("\r\n");
}
