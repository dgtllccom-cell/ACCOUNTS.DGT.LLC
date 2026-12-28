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
  const seen = new Set<string>();
  const out: PayrollComplianceItem[] = [];
  for (const raw of rules.payrollCompliance ?? []) {
    const key = normalizeComplianceKey(raw);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, fileFormat: COMPLIANCE_FILE_FORMATS[key] ?? null });
  }
  return out;
}

/** Developer D's `hr_country_rules` row (migration 20261302), as read by `to_jsonb(r)` — one live row per country. */
export interface HrCountryRulesRow {
  country_id?: string | null;
  work_week_days?: number | string | null;
  daily_hours?: number | string | null;
  /** Postgres `time` → "09:00:00" */
  duty_from?: string | null;
  duty_to?: string | null;
  annual_leave_days?: number | string | null;
  sick_leave_days?: number | string | null;
  probation_months?: number | string | null;
  /** jsonb */
  gratuity_rule?: unknown;
  /** text[] */
  payroll_compliance?: string[] | null;
  currency?: string | null;
  /** text[] — KYC, not used by payroll */
  kyc_document_types?: string[] | null;
  deleted_at?: string | null;
}

/**
 * jsonb gratuity_rule → a short label. A string as is; an object's rule/type/code/name; D's band shape
 * ({ bands: [{ from_years, to_years, days_per_year }], basis }) as "0–5y: 21d/yr; 5+y: 30d/yr · basic"; else compact JSON.
 */
export function gratuityRuleLabel(v: unknown): string | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  if (typeof v === "string") return v.trim() || undefined;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["rule", "type", "code", "name", "label"]) {
      if (typeof o[k] === "string" && (o[k] as string).trim()) return (o[k] as string).trim();
    }
    if (Array.isArray(o.bands) && o.bands.length) {
      const bands = (o.bands as Array<Record<string, unknown>>).map((b) => {
        const from = Number(b.from_years ?? 0);
        const to = b.to_years === null || b.to_years === undefined ? null : Number(b.to_years);
        return `${from}${to === null ? "+" : `–${to}`}y: ${Number(b.days_per_year ?? 0)}d/yr`;
      });
      return bands.join("; ") + (typeof o.basis === "string" && o.basis ? ` · ${o.basis}` : "");
    }
    const json = JSON.stringify(v);
    return json === "{}" || json === "[]" ? undefined : json;
  }
  return String(v);
}

/** D's table stores short codes ("WPS", "GPSSA", "EOBI", "PESSI", "FBR"); the payroll pages use these canonical keys. */
const COMPLIANCE_ALIASES: Record<string, string> = {
  wps: "wps_sif",
  wps_sif: "wps_sif",
  sif: "wps_sif",
  gpssa: "gpssa_pension",
  gpssa_pension: "gpssa_pension",
  eosb: "end_of_service",
  end_of_service: "end_of_service",
  gratuity: "end_of_service",
  eobi: "eobi",
  pessi: "pessi",
  sessi: "sessi",
  provincial_social_security: "provincial_social_security",
  fbr: "fbr_income_tax",
  income_tax: "income_tax_withholding",
  income_tax_withholding: "income_tax_withholding",
};

export function normalizeComplianceKey(code: string): string {
  const k = String(code || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  return COMPLIANCE_ALIASES[k] ?? k;
}

/** Maps a `hr_country_rules` row into the interface. A deleted row (deleted_at set) or no row → null (built-in values apply). */
export function rulesFromTableRow(row: HrCountryRulesRow | Record<string, unknown> | null | undefined): Partial<HrCountryRules> | null {
  if (!row) return null;
  const r = row as HrCountryRulesRow;
  if (r.deleted_at) return null;
  const num = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));
  const time = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 5) : undefined);
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  return {
    workWeekDays: num(r.work_week_days),
    dailyHours: num(r.daily_hours),
    dutyFrom: time(r.duty_from),
    dutyTo: time(r.duty_to),
    annualLeaveDays: num(r.annual_leave_days),
    sickLeaveDays: num(r.sick_leave_days),
    probationMonths: num(r.probation_months),
    gratuityRule: gratuityRuleLabel(r.gratuity_rule),
    payrollCompliance: Array.isArray(r.payroll_compliance) ? r.payroll_compliance.map(String).map((x) => x.trim()).filter(Boolean) : undefined,
    currency: str(r.currency)?.toUpperCase(),
  };
}
