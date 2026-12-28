/**
 * Local adapter for the per-country HR rules (Attendance & Leave page).
 *
 * The canonical module is `lib/hr/country-rules.ts` (developer A — `HrCountryRules` + `getHrCountryRules()`), backed by the
 * editable `hr_country_rules` table (developer D). Until both are on `main`, this adapter codes against the SAME interface so the
 * page works for every country today: rows from `hr_country_rules` (when the table exists) win, then the built-in defaults below,
 * then a neutral fallback. When A's module lands, replace `DEFAULT_RULES` / `resolveCountryRules` with a call into it — the
 * interface is identical, nothing else changes.
 *
 * Defaults are a sensible starting point, NOT legal advice — each country's row is editable by HR.
 */
export type HrCountryRules = {
  countryCode: string;
  /** e.g. ["Mon","Tue","Wed","Thu","Fri"] */
  workWeekDays: string[];
  dailyHours: number;
  /** "HH:MM" */
  dutyFrom: string;
  dutyTo: string;
  annualLeaveDays: number;
  sickLeaveDays: number;
  probationMonths: number;
  gratuityRule: string;
  payrollCompliance: string;
  currency: string;
};

export const WEEK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const BASE: Omit<HrCountryRules, "countryCode" | "currency"> = {
  workWeekDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  dailyHours: 8,
  dutyFrom: "09:00",
  dutyTo: "17:00",
  annualLeaveDays: 21,
  sickLeaveDays: 10,
  probationMonths: 3,
  gratuityRule: "none",
  payrollCompliance: "none",
};

/** Built-in starting values for the countries where the company has offices today; every other country uses the neutral fallback. */
export const DEFAULT_RULES: Record<string, HrCountryRules> = {
  AE: { ...BASE, countryCode: "AE", workWeekDays: ["Mon", "Tue", "Wed", "Thu", "Fri"], dailyHours: 8, dutyFrom: "09:00", dutyTo: "18:00", annualLeaveDays: 30, sickLeaveDays: 15, probationMonths: 6, gratuityRule: "uae_labour_law", payrollCompliance: "wps", currency: "AED" },
  PK: { ...BASE, countryCode: "PK", workWeekDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], dailyHours: 8, dutyFrom: "09:00", dutyTo: "17:00", annualLeaveDays: 14, sickLeaveDays: 8, probationMonths: 3, gratuityRule: "pk_gratuity", payrollCompliance: "eobi", currency: "PKR" },
};

export function fallbackRules(countryCode: string | null | undefined, currency?: string | null): HrCountryRules {
  return { ...BASE, countryCode: (countryCode || "").toUpperCase(), currency: currency || "" };
}

const asNum = (v: unknown, d: number) => (v == null || v === "" || Number.isNaN(Number(v)) ? d : Number(v));
const asTime = (v: unknown, d: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v ?? ""));
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : d;
};
function asDays(v: unknown, d: string[]): string[] {
  if (Array.isArray(v)) return v.map(String).map(normDay).filter(Boolean) as string[];
  if (typeof v === "string" && v.trim()) {
    const parts = v.split(/[,\s|;]+/).map(normDay).filter(Boolean) as string[];
    return parts.length ? parts : d;
  }
  return d;
}
export function normDay(v: string): string | null {
  const k = String(v || "").trim().slice(0, 3).toLowerCase();
  const hit = WEEK_DAYS.find((d) => d.toLowerCase() === k);
  return hit ?? null;
}

/**
 * Normalises a raw `hr_country_rules` row (snake_case or camelCase — whatever D's table ships) onto the interface,
 * falling back to the built-in default for that country.
 */
export function rulesFromRow(row: Record<string, unknown>, fallback?: HrCountryRules): HrCountryRules {
  const code = String(row.country_code ?? row.countryCode ?? row.iso2 ?? fallback?.countryCode ?? "").toUpperCase();
  const base = fallback ?? DEFAULT_RULES[code] ?? fallbackRules(code);
  const g = (a: string, b: string) => (row[a] ?? row[b]) as unknown;
  return {
    countryCode: code,
    workWeekDays: asDays(g("work_week_days", "workWeekDays"), base.workWeekDays),
    dailyHours: asNum(g("daily_hours", "dailyHours"), base.dailyHours),
    dutyFrom: asTime(g("duty_from", "dutyFrom"), base.dutyFrom),
    dutyTo: asTime(g("duty_to", "dutyTo"), base.dutyTo),
    annualLeaveDays: asNum(g("annual_leave_days", "annualLeaveDays"), base.annualLeaveDays),
    sickLeaveDays: asNum(g("sick_leave_days", "sickLeaveDays"), base.sickLeaveDays),
    probationMonths: asNum(g("probation_months", "probationMonths"), base.probationMonths),
    gratuityRule: String(g("gratuity_rule", "gratuityRule") ?? base.gratuityRule),
    payrollCompliance: String(g("payroll_compliance", "payrollCompliance") ?? base.payrollCompliance),
    currency: String(g("currency", "currency") ?? base.currency ?? ""),
  };
}

/** Rules for one country: an editable table row wins, then the built-in default, then the neutral fallback. */
export function resolveCountryRules(countryCode: string | null | undefined, tableRows: Record<string, HrCountryRules> = {}, currency?: string | null): HrCountryRules {
  const code = (countryCode || "").toUpperCase();
  return tableRows[code] ?? DEFAULT_RULES[code] ?? fallbackRules(code, currency);
}
