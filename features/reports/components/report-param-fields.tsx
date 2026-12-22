"use client";

import { ErpDateRangeField } from "@/components/ui/erp-date-range-field";
import { currencyLabel } from "@/lib/i18n/currency-label";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";

export type ReportParams = { from: string; to: string; currency: string; amountMin: string; amountMax: string };
export const EMPTY_REPORT_PARAMS: ReportParams = { from: "", to: "", currency: "", amountMin: "", amountMax: "" };

/** True when a loaded row passes the parameters. With an amount bound set, a row without an amount never matches. */
export function matchesReportParams(row: { date?: string | null; currency?: string | null; amount?: number | null }, p: ReportParams): boolean {
  const day = String(row.date ?? "").slice(0, 10);
  if (p.from && (!day || day < p.from)) return false;
  if (p.to && (!day || day > p.to)) return false;
  if (p.currency && String(row.currency ?? "").toUpperCase() !== p.currency) return false;
  if (p.amountMin !== "" && !(row.amount != null && row.amount >= Number(p.amountMin))) return false;
  if (p.amountMax !== "" && !(row.amount != null && row.amount <= Number(p.amountMax))) return false;
  return true;
}

/** Date, currency and amount-range fields shared by the report screens, in the viewer's language. */
export function ReportParamFields({ lang, value, onChange, currencies, showDates = true }: {
  lang: SupportedLanguage; value: ReportParams; onChange: (next: ReportParams) => void; currencies: string[]; showDates?: boolean;
}) {
  const field = "h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200";
  const label = "mb-0.5 block text-[11px] font-semibold text-slate-500";
  const set = (patch: Partial<ReportParams>) => onChange({ ...value, ...patch });
  const codes = [...new Set([...currencies, value.currency].map((c) => String(c ?? "").toUpperCase()).filter((c) => /^[A-Z]{3}$/.test(c)))].sort();
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-5" data-testid="report-param-fields">
      {showDates ? (
        <div className="col-span-2">
          <span className={label}>{t(lang, "rc.f.from", "Date from")} → {t(lang, "rc.f.to", "Date to")}</span>
          <ErpDateRangeField lang={lang} from={value.from} to={value.to} onChange={(from, to) => set({ from, to })} className="w-full" />
        </div>
      ) : null}
      <label><span className={label}>{t(lang, "rc.f.currency", "Currency")}</span>
        <select className={field} value={value.currency} onChange={(e) => set({ currency: e.target.value })}>
          <option value="">{t(lang, "rc.f.all_currency", "All currencies")}</option>
          {codes.map((c) => <option key={c} value={c}>{currencyLabel(c, lang)}</option>)}
        </select></label>
      {(["amountMin", "amountMax"] as const).map((k) => (
        <label key={k}><span className={label}>{k === "amountMin" ? t(lang, "rc.f.amount_min", "Amount from") : t(lang, "rc.f.amount_max", "Amount to")}</span>
          <input type="number" inputMode="decimal" dir="ltr" className={field} value={value[k]} onChange={(e) => set({ [k]: e.target.value })} /></label>
      ))}
    </div>
  );
}
