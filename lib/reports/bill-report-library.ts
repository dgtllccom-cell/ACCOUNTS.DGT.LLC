/**
 * Bill Report Details library (Settings → Bill Report Details).
 *
 * Texts written in a bill's Step 4 report cards (Loading / Payment / Goods / Final report) are kept in ONE shared
 * library so the same wording can be picked again on any other bill — Purchase Booking, Sales Booking, Local
 * Purchase, Local Sales. Stored as one JSON document in `app_settings` (setting_key = BILL_REPORT_LIBRARY_KEY).
 */

export const BILL_REPORT_LIBRARY_KEY = "bill_report_library";

export const BILL_REPORT_KINDS = ["loading", "receiving", "payment", "goods", "final"] as const;
export type BillReportKind = (typeof BILL_REPORT_KINDS)[number];

export type BillReportEntry = {
  id: string;
  kind: BillReportKind;
  text: string;
  createdAt: string;
  createdBy: string | null;
  createdByName: string | null;
};

export const BILL_REPORT_TEXT_LIMIT = 5000;
export const BILL_REPORT_LIBRARY_MAX = 2000;

export function isBillReportKind(v: unknown): v is BillReportKind {
  return typeof v === "string" && (BILL_REPORT_KINDS as readonly string[]).includes(v);
}

/** Step 4 card kind (booking-report) → library kind. */
export function libraryKindForRemark(kind: string): BillReportKind {
  if (kind === "quantity") return "goods";
  if (kind === "journal") return "final";
  return isBillReportKind(kind) ? kind : "final";
}

export function normalizeReportText(text: unknown): string {
  return String(text ?? "").replace(/\r\n/g, "\n").trim().slice(0, BILL_REPORT_TEXT_LIMIT);
}

export function parseLibrary(raw: unknown): BillReportEntry[] {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try { value = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(value)) return [];
  return value
    .filter((e) => e && typeof e === "object" && isBillReportKind((e as BillReportEntry).kind) && typeof (e as BillReportEntry).text === "string")
    .map((e) => e as BillReportEntry);
}

/** Add a text; same kind + same text (case/space-insensitive) is kept once. Newest first. */
export function addToLibrary(list: BillReportEntry[], entry: BillReportEntry): { list: BillReportEntry[]; added: boolean } {
  const key = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
  if (list.some((e) => e.kind === entry.kind && key(e.text) === key(entry.text))) return { list, added: false };
  return { list: [entry, ...list].slice(0, BILL_REPORT_LIBRARY_MAX), added: true };
}
