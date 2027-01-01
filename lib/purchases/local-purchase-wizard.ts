/**
 * Local Purchase 4-step wizard (Booking → Goods → Payment & Loading → Verify & Transfer) — pure rules.
 *
 * Shared by `features/purchases/components/local-purchase-view.tsx`, its panels
 * (`local-purchase-wizard-panels.tsx`) and tests. Nothing here saves, posts or moves stock.
 *
 * The STORED `payment_mode` text is what posting, payment routing and the loading gate read
 * (`lib/purchases/local-purchase-payment-routing.ts` classifyLocalPurchaseCondition). The formats
 * built here are the ones the ERP already stored ("Credit (Due: …)", "Advance (20% Paid: …, Bal Due: …)")
 * plus "Final Payment (…)" and "Endorsement (…)", which the classifier reads as final / endorsement.
 */

export const LP_CONDITIONS = ["Credit", "Advance", "Final", "Endorsed"] as const;
export type LpCondition = (typeof LP_CONDITIONS)[number];

export const LP_FINAL_INSTRUMENTS = ["Cash", "Bank Transfer", "Cheque", "Hawala"] as const;

/** Loading types the existing destination routing understands (shipping_mode Loading / Warehouse / Export). */
export const LP_LOADING_TYPES = ["Loading by Truck", "Warehouse Transfer", "Export Shipment"] as const;
export type LpLoadingType = (typeof LP_LOADING_TYPES)[number];

export type LpPaymentForm = {
  condition: LpCondition;
  /** Credit: the only scheduling date. */
  creditDueDate: string;
  /** Advance / Endorsed. */
  advancePercent: string;
  advanceAmount: string;
  advanceDate: string;
  remainingDate: string;
  /** Final. */
  finalInstrument: string;
  finalDate: string;
  /** Endorsed. */
  endorsementRef: string;
  endorsedBy: string;
};

const DATE_RE = /\d{4}-\d{2}-\d{2}/;

function pick(text: string, label: RegExp): string {
  const m = text.match(label);
  return m && m[1] ? m[1].trim() : "";
}

/** Which of the four conditions a stored payment_mode belongs to. Cash / Bank / Hawala (older bills) read as Final. */
export function conditionFromStored(paymentMode: unknown): { condition: LpCondition; legacy: boolean } {
  const full = String(paymentMode ?? "").trim().toLowerCase();
  const base = full.split("(")[0].trim();
  if (!full) return { condition: "Credit", legacy: false };
  if (base.includes("endorse")) return { condition: "Endorsed", legacy: false };
  if (base.includes("advance")) return { condition: "Advance", legacy: false };
  if (base.includes("credit")) return { condition: "Credit", legacy: false };
  if (base.includes("final") || base.includes("remaining")) return { condition: "Final", legacy: false };
  // Invoice / Cash / Bank / Hawala are older conditions. They open as Final in the form, but the
  // original text is kept unless the user changes the condition (see `resolveStoredPaymentMode`).
  return { condition: "Final", legacy: true };
}

/** Reads the dates / references back out of a stored payment_mode so a reopened draft keeps them. */
export function parseStoredPaymentMode(paymentMode: unknown): Partial<LpPaymentForm> {
  const text = String(paymentMode ?? "");
  const { condition } = conditionFromStored(text);
  const out: Partial<LpPaymentForm> = { condition };
  if (condition === "Credit") {
    const due = pick(text, /Due:\s*(\d{4}-\d{2}-\d{2})/i);
    if (due) out.creditDueDate = due;
  } else if (condition === "Advance" || condition === "Endorsed") {
    const pct = pick(text, /(\d+(?:\.\d+)?)%/);
    if (pct) out.advancePercent = pct;
    const paid = pick(text, /(?:Paid|Endorsed):\s*(\d{4}-\d{2}-\d{2})/i);
    if (paid) out.advanceDate = paid;
    const bal = pick(text, /Bal Due:\s*(\d{4}-\d{2}-\d{2})/i);
    if (bal) out.remainingDate = bal;
    const ref = pick(text, /Ref:\s*([^,)]+)/i);
    if (ref) out.endorsementRef = ref;
    const by = pick(text, /By:\s*([^,)]+)/i);
    if (by) out.endorsedBy = by;
  } else {
    const inner = pick(text, /\(([^)]*)\)/);
    const date = inner.match(DATE_RE)?.[0] ?? "";
    if (date) out.finalDate = date;
    const inst = inner.split(/\s+on\s+/i)[0]?.trim();
    if (inst && !DATE_RE.test(inst)) out.finalInstrument = inst;
  }
  return out;
}

function clean(v: string): string {
  return String(v ?? "").replace(/[(),]/g, " ").replace(/\s+/g, " ").trim();
}

/** The stored payment_mode text for a condition. */
export function buildStoredPaymentMode(form: LpPaymentForm): string {
  switch (form.condition) {
    case "Credit":
      return `Credit (Due: ${form.creditDueDate})`;
    case "Advance":
      return `Advance (${Number(form.advancePercent || 0)}% Paid: ${form.advanceDate}, Bal Due: ${form.remainingDate})`;
    case "Endorsed": {
      const parts = [`Ref: ${clean(form.endorsementRef)}`];
      if (clean(form.endorsedBy)) parts.push(`By: ${clean(form.endorsedBy)}`);
      parts.push(`${Number(form.advancePercent || 0)}% Endorsed: ${form.advanceDate}`, `Bal Due: ${form.remainingDate}`);
      return `Endorsement (${parts.join(", ")})`;
    }
    case "Final":
    default:
      return `Final Payment (${clean(form.finalInstrument) || "Cash"} on ${form.finalDate})`;
  }
}

/**
 * The value to save. An older condition (Cash / Bank / Hawala / Invoice) that the user did not change keeps its
 * original text, so its payment route and loading gate stay exactly as they were.
 */
export function resolveStoredPaymentMode(form: LpPaymentForm, original: { text: string; condition: LpCondition; legacy: boolean } | null): string {
  if (original && original.legacy && original.condition === form.condition && original.text.trim()) return original.text;
  return buildStoredPaymentMode(form);
}

/** Validation for Step 3; returns i18n keys + English text for the first problem, or null. */
export function validatePaymentForm(form: LpPaymentForm, billTotal: number): { key: string; text: string } | null {
  const isDate = (v: string) => DATE_RE.test(String(v || ""));
  if (!LP_CONDITIONS.includes(form.condition)) return { key: "lpw.err_condition", text: "Select the payment condition in Step 1." };
  if (form.condition === "Credit" && !isDate(form.creditDueDate)) return { key: "lpw.err_credit_due", text: "Enter the credit due date." };
  if (form.condition === "Final" && !isDate(form.finalDate)) return { key: "lpw.err_final_date", text: "Enter the payment date." };
  if (form.condition === "Advance" || form.condition === "Endorsed") {
    const pct = Number(form.advancePercent);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) return { key: "lpw.err_advance_pct", text: "Enter a percentage between 0 and 100." };
    const amt = advanceAmountOf(form, billTotal);
    if (amt <= 0 || amt > billTotal + 0.005) return { key: "lpw.err_advance_amt", text: "The amount must be more than zero and not more than the bill total." };
    if (!isDate(form.advanceDate) || !isDate(form.remainingDate)) return { key: "lpw.err_advance_dates", text: "Enter both payment dates." };
    if (form.condition === "Endorsed" && !clean(form.endorsementRef)) return { key: "lpw.err_endorse_ref", text: "Enter the endorsement reference." };
  }
  return null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Advance / endorsed amount: a typed amount wins, else the percentage of the bill. */
export function advanceAmountOf(form: Pick<LpPaymentForm, "condition" | "advancePercent" | "advanceAmount">, billTotal: number): number {
  if (form.condition !== "Advance" && form.condition !== "Endorsed") return 0;
  const typed = String(form.advanceAmount ?? "").trim();
  if (typed !== "" && Number.isFinite(Number(typed))) return round2(Number(typed));
  return round2((billTotal * Number(form.advancePercent || 0)) / 100);
}

/** Booked split of the bill (what is due now / later). Nothing here is a paid amount. */
export function paymentSplit(form: LpPaymentForm, billTotal: number): { upfront: number; remaining: number; remainingPercent: number } {
  const total = round2(billTotal);
  if (form.condition === "Advance" || form.condition === "Endorsed") {
    const upfront = Math.min(advanceAmountOf(form, total), total);
    const remaining = round2(Math.max(0, total - upfront));
    return { upfront, remaining, remainingPercent: total > 0 ? round2((remaining / total) * 100) : 0 };
  }
  if (form.condition === "Final") return { upfront: total, remaining: 0, remainingPercent: 0 };
  return { upfront: 0, remaining: total, remainingPercent: 100 };
}

export type LoadingField = "truckNo" | "driverName" | "loadingDate" | "route" | "warehouse" | "plotNo" | "warehouseAccount" | "transferDate";

export function loadingFieldsFor(type: unknown): LoadingField[] {
  const raw = String(type ?? "").toLowerCase();
  if (raw.includes("warehouse")) return ["warehouse", "plotNo", "warehouseAccount", "transferDate"];
  if (raw.includes("export")) return ["loadingDate", "route"];
  return ["truckNo", "driverName", "loadingDate", "route"];
}

// ── Canonical serials ────────────────────────────────────────────────────────────────────────────

export type LpSerials = { global: string | null; country: string | null; branch: string | null; bill: string | null };

/** The four canonical serials, exactly as the database assigned them; null when not assigned yet (never invented). */
export function canonicalSerials(row: any): LpSerials {
  const s = (v: unknown) => (v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim());
  return {
    global: s(row?.super_admin_serial),
    country: s(row?.country_serial) ?? s(row?.country_serial_no),
    branch: s(row?.branch_serial) ?? s(row?.branch_serial_no),
    bill: s(row?.journal_serial_no),
  };
}

/** Booking number shown on the card: the same rule the Local Purchase register uses (getBillNumber). */
export function bookingNumberOf(row: any): string | null {
  if (!row) return null;
  const v = row.manual_bill_no || row.bill_no || row.journal_serial_no || row.serial_no;
  if (v) return String(v);
  return row.id ? `LP-${String(row.id).slice(0, 6).toUpperCase()}` : null;
}

// ── Transfer & posting history ───────────────────────────────────────────────────────────────────

export type LpStage = "pending" | "awaiting_posting" | "posted";

export function postingStage(row: any): LpStage {
  const status = String(row?.status ?? "").toLowerCase();
  if (status === "posted" && row?.roznamcha_entry_id) return "posted";
  if (status === "accepted") return "awaiting_posting";
  return "pending";
}

/** Can this bill still be changed from the wizard (reports, fields)? Only an unsent draft. */
export function isEditableStage(row: any): boolean {
  if (!row) return true;
  return String(row.status ?? "draft").toLowerCase() === "draft";
}

// ── Reports (stored inside local_purchases.loading_details.reports; no new column) ──────────────

export const LP_REPORT_KEYS = ["loading", "payment", "goods", "final"] as const;
export type LpReportKey = (typeof LP_REPORT_KEYS)[number];
/** Other-language versions of a report (the bill is read in the selected language). Cleared when the text is re-written. */
export type LpReportTranslations = Partial<Record<"ur" | "ar" | "fa" | "ps", string>>;
export type LpReport = { text: string; savedAt: string | null; savedBy: string | null; translations?: LpReportTranslations };
export const LP_REPORT_LANGS = ["ur", "ar", "fa", "ps"] as const;
export type LpReports = Record<LpReportKey, LpReport>;

export const EMPTY_REPORT: LpReport = { text: "", savedAt: null, savedBy: null };
export const MAX_REPORT_LENGTH = 8000;

export function readReports(loadingDetails: unknown): LpReports {
  const src = (loadingDetails && typeof loadingDetails === "object" ? (loadingDetails as any).reports : null) || {};
  const out = {} as LpReports;
  for (const k of LP_REPORT_KEYS) {
    const r = src[k];
    out[k] = r && typeof r === "object"
      ? { text: String(r.text ?? "").slice(0, MAX_REPORT_LENGTH), savedAt: r.savedAt ? String(r.savedAt) : null, savedBy: r.savedBy ? String(r.savedBy) : null,
          ...(readReportTranslations(r.translations) ? { translations: readReportTranslations(r.translations) } : {}) }
      : { ...EMPTY_REPORT };
  }
  return out;
}

export function readReportTranslations(value: unknown): LpReportTranslations | undefined {
  if (!value || typeof value !== "object") return undefined;
  const out: LpReportTranslations = {};
  for (const lang of LP_REPORT_LANGS) {
    const v = (value as any)[lang];
    if (typeof v === "string" && v.trim()) out[lang] = v.slice(0, MAX_REPORT_LENGTH);
  }
  return Object.keys(out).length ? out : undefined;
}

/** The report in the reader's language: its saved translation, else the written text. */
export function reportText(report: LpReport | null | undefined, lang: string): string {
  if (!report) return "";
  const tr = report.translations?.[lang as keyof LpReportTranslations];
  return (tr && tr.trim()) ? tr : report.text;
}

// A re-written text drops the old translations (they described the previous text).
export function withReport(reports: LpReports, key: LpReportKey, text: string, savedBy: string | null, now: Date = new Date()): LpReports {
  return { ...reports, [key]: { text: String(text ?? "").slice(0, MAX_REPORT_LENGTH), savedAt: now.toISOString(), savedBy } };
}
