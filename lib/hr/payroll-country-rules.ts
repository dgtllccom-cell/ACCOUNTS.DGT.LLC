/**
 * LOCAL ADAPTER for the HR country rules (developer B, 28-Dec-2026).
 *
 * Developer A owns `lib/hr/country-rules.ts` (getHrCountryRules) and developer D the `hr_country_rules` table. Neither was on
 * `main` when this was written, so this file implements the SAME interface with built-in, configurable starting values.
 * When A's helper lands, replace the body of `getPayrollCountryRules` with a call to `getHrCountryRules` — the payroll pages
 * only import from here. A row from the `hr_country_rules` table (when present) always wins over the built-in values
 * (see `mergeCountryRules`).
 *
 * The compliance entries are a configurable checklist for the payroll team, NOT legal advice: each country's admin confirms
 * them against the law of that country. Works for every country: a country without entries gets the neutral default.
 */

export interface HrCountryRules {
  countryCode: string;
  workWeekDays: number;
  dailyHours: number;
  dutyFrom: string;
  dutyTo: string;
  annualLeaveDays: number;
  sickLeaveDays: number;
  probationMonths: number;
  gratuityRule: string;
  payrollCompliance: string[];
  currency: string;
}

/** A compliance entry: `key` is translated through `pcomp.item_<key>`; `fileFormat` set = the ERP can generate a file for it. */
export interface PayrollComplianceItem {
  key: string;
  fileFormat: "wps_sif" | null;
}

/** Compliance keys that the ERP can turn into a file today. */
export const COMPLIANCE_FILE_FORMATS: Record<string, "wps_sif"> = { wps_sif: "wps_sif" };

const NEUTRAL: Omit<HrCountryRules, "countryCode" | "currency"> = {
  workWeekDays: 6,
  dailyHours: 8,
  dutyFrom: "09:00",
  dutyTo: "18:00",
  annualLeaveDays: 14,
  sickLeaveDays: 10,
  probationMonths: 3,
  gratuityRule: "none",
  payrollCompliance: [],
};

/** Built-in starting values (configurable). Keyed by ISO-3166 alpha-2. */
const BUILT_IN: Record<string, Partial<HrCountryRules>> = {
  AE: {
    workWeekDays: 5, dailyHours: 8, annualLeaveDays: 30, sickLeaveDays: 15, probationMonths: 6,
    gratuityRule: "uae_eosb", payrollCompliance: ["wps_sif", "gpssa_pension", "end_of_service"], currency: "AED",
  },
  PK: {
    workWeekDays: 6, dailyHours: 8, annualLeaveDays: 14, sickLeaveDays: 8, probationMonths: 3,
    gratuityRule: "pk_gratuity", payrollCompliance: ["eobi", "provincial_social_security", "income_tax_withholding"], currency: "PKR",
  },
};

export function mergeCountryRules(countryCode: string, currency: string | null | undefined, tableRow?: Partial<HrCountryRules> | null): HrCountryRules {
  const code = String(countryCode || "").toUpperCase();
  const built = BUILT_IN[code] ?? {};
  const fromTable = Object.fromEntries(Object.entries(tableRow ?? {}).filter(([, v]) => v !== null && v !== undefined)) as Partial<HrCountryRules>;
  return {
    ...NEUTRAL,
    ...built,
    ...fromTable,
    countryCode: code,
    currency: String(fromTable.currency || currency || built.currency || "USD").toUpperCase(),
    payrollCompliance: Array.isArray(fromTable.payrollCompliance) ? fromTable.payrollCompliance : built.payrollCompliance ?? [],
  };
}

export function getPayrollCountryRules(countryCode: string, currency?: string | null, tableRow?: Partial<HrCountryRules> | null): HrCountryRules {
  return mergeCountryRules(countryCode, currency, tableRow);
}

export function complianceItemsOf(rules: Pick<HrCountryRules, "payrollCompliance">): PayrollComplianceItem[] {
  return (rules.payrollCompliance ?? []).map((key) => ({ key, fileFormat: COMPLIANCE_FILE_FORMATS[key] ?? null }));
}

/** Reads a `hr_country_rules` row of unknown shape (developer D's table) into the interface; unknown keys are ignored. */
export function rulesFromTableRow(row: Record<string, unknown> | null | undefined): Partial<HrCountryRules> | null {
  if (!row) return null;
  const num = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  let compliance: string[] | undefined;
  const raw = row.payroll_compliance ?? row.payrollCompliance;
  if (Array.isArray(raw)) compliance = raw.map(String).filter(Boolean);
  else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) compliance = parsed.map(String);
    } catch {
      compliance = raw.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    }
  }
  return {
    workWeekDays: num(row.work_week_days ?? row.workWeekDays),
    dailyHours: num(row.daily_hours ?? row.dailyHours),
    dutyFrom: str(row.duty_from ?? row.dutyFrom),
    dutyTo: str(row.duty_to ?? row.dutyTo),
    annualLeaveDays: num(row.annual_leave_days ?? row.annualLeaveDays),
    sickLeaveDays: num(row.sick_leave_days ?? row.sickLeaveDays),
    probationMonths: num(row.probation_months ?? row.probationMonths),
    gratuityRule: str(row.gratuity_rule ?? row.gratuityRule),
    payrollCompliance: compliance,
    currency: str(row.currency ?? row.currency_code),
  };
}
