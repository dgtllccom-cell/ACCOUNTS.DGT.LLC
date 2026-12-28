/**
 * HR per-country rule defaults + resolution (pure: no DB, no window — safe in tests, server and client).
 *
 * The table `hr_country_rules` (migration 20261302) holds the saved rules per country. When a country has no
 * saved row, the screens fall back to the starting values below. They are clearly labelled
 * "default — verify against current local law": a company starting point, NOT legal advice. An admin edits and
 * saves them on HR Country Rules (/dashboard/general-office/hr-country-rules).
 *
 * Field names follow the table (snake_case). The camelCase read contract of A's helper (lib/hr/country-rules.ts,
 * HrCountryRules) maps 1:1 — see toHrCountryRulesShape().
 */

export type GratuityBand = { from_years: number; to_years: number | null; days_per_year: number };
export type GratuityScaleStep = { up_to_years: number; factor: number };

export type GratuityRule = {
  /** salary the days are paid on */
  basis?: "basic" | "gross";
  /** daily wage = monthly salary / month_days */
  month_days?: number;
  /** below this much service nothing is due */
  min_service_years?: number;
  /** true = partial years count pro-rata; false = completed years only */
  pro_rata?: boolean;
  /** total cannot exceed this many months of salary (null / 0 = no cap) */
  cap_months?: number | null;
  bands: GratuityBand[];
  /** applied only when the leaving reason is resignation: first step with service <= up_to_years wins */
  resignation_scale?: GratuityScaleStep[];
  /** flat factor per leaving reason (e.g. {"termination_misconduct": 0}); multiplied after the resignation scale */
  reason_factors?: Record<string, number>;
};

export type HrCountryRuleRecord = {
  country_id: string | null;
  country_code: string | null;
  work_week_days: number;
  daily_hours: number;
  duty_from: string | null;
  duty_to: string | null;
  annual_leave_days: number;
  sick_leave_days: number;
  probation_months: number;
  gratuity_rule: GratuityRule;
  payroll_compliance: string[];
  currency: string | null;
  kyc_document_types: string[];
  notes: string | null;
  /** "saved" = a row exists in hr_country_rules; "default" = starting value from code; "generic" = no country default either */
  source: "saved" | "default" | "generic";
};

/** Leaving reasons offered by the gratuity calculator (keys are stable; labels are translated on screen). */
export const LEAVING_REASONS = ["resignation", "termination", "end_of_contract", "retirement", "death"] as const;
export type LeavingReason = (typeof LEAVING_REASONS)[number];

/** KYC document codes — the same codes as hr_employee_kyc_requirements.code. */
export const KYC_DOC_CODES = ["passport", "national_id", "visa_permit", "labour_card", "employment_contract", "bank_document", "education_cert", "photo", "other"] as const;

type DefaultSet = Omit<HrCountryRuleRecord, "country_id" | "country_code" | "source">;

/**
 * Starting values (default — verify against current local law).
 * AE: UAE Federal Decree-Law 33/2021 as commonly applied — 21 days' basic wage per year for the first 5 years, 30 days per
 *     year after; at least 1 year of service; total capped at 2 years' wage; partial years pro-rata; no resignation cut.
 * PK: configurable company practice — 30 days' last wage per completed year (where gratuity applies instead of a fund).
 */
export const HR_COUNTRY_DEFAULTS: Record<string, DefaultSet> = {
  AE: {
    work_week_days: 6,
    daily_hours: 8,
    duty_from: "09:00",
    duty_to: "18:00",
    annual_leave_days: 30,
    sick_leave_days: 90,
    probation_months: 6,
    gratuity_rule: {
      basis: "basic",
      month_days: 30,
      min_service_years: 1,
      pro_rata: true,
      cap_months: 24,
      bands: [
        { from_years: 0, to_years: 5, days_per_year: 21 },
        { from_years: 5, to_years: null, days_per_year: 30 },
      ],
      resignation_scale: [],
      reason_factors: {},
    },
    payroll_compliance: ["WPS", "GPSSA"],
    currency: "AED",
    kyc_document_types: ["passport", "visa_permit", "national_id", "labour_card"],
    notes: null,
  },
  PK: {
    work_week_days: 6,
    daily_hours: 8,
    duty_from: "09:00",
    duty_to: "17:00",
    annual_leave_days: 14,
    sick_leave_days: 8,
    probation_months: 3,
    gratuity_rule: {
      basis: "basic",
      month_days: 30,
      min_service_years: 1,
      pro_rata: false,
      cap_months: null,
      bands: [{ from_years: 0, to_years: null, days_per_year: 30 }],
      resignation_scale: [],
      reason_factors: {},
    },
    payroll_compliance: ["EOBI", "PESSI", "FBR"],
    currency: "PKR",
    kyc_document_types: ["national_id", "passport"],
    notes: null,
  },
};

/** Any other country: passport only, no gratuity bands until an admin configures them. */
export const HR_GENERIC_DEFAULT: DefaultSet = {
  work_week_days: 6,
  daily_hours: 8,
  duty_from: "09:00",
  duty_to: "17:00",
  annual_leave_days: 0,
  sick_leave_days: 0,
  probation_months: 0,
  gratuity_rule: { basis: "basic", month_days: 30, min_service_years: 1, pro_rata: true, cap_months: null, bands: [] },
  payroll_compliance: [],
  currency: null,
  kyc_document_types: ["passport"],
  notes: null,
};

/** Per-country display name of a KYC document code (the code stays the same everywhere). Keys are i18n keys under hrd.*. */
export function kycDocLabelKey(countryCode: string | null | undefined, code: string): { key: string; fallback: string } {
  const cc = String(countryCode || "").toUpperCase();
  if (cc === "AE") {
    if (code === "national_id") return { key: "doc_emirates_id", fallback: "Emirates ID" };
    if (code === "visa_permit") return { key: "doc_uae_visa", fallback: "UAE Residence Visa" };
    if (code === "labour_card") return { key: "doc_labour_card", fallback: "Labour Card" };
  }
  if (cc === "PK" && code === "national_id") return { key: "doc_cnic", fallback: "CNIC" };
  const generic: Record<string, string> = {
    passport: "Passport", national_id: "National ID", visa_permit: "Visa / Residence Permit", labour_card: "Labour / Work Permit",
    employment_contract: "Employment Contract", bank_document: "Bank Account Proof", education_cert: "Education Certificate", photo: "Photograph", other: "Other Document",
  };
  return { key: `doc_${code}`, fallback: generic[code] ?? code };
}

function num(v: unknown, d: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

function parseJson<T>(v: unknown, d: T): T {
  if (v == null) return d;
  if (typeof v === "string") {
    try { return JSON.parse(v) as T; } catch { return d; }
  }
  return v as T;
}

function hhmm(v: unknown): string | null {
  if (!v) return null;
  const s = String(v);
  return /^\d{2}:\d{2}/.test(s) ? s.slice(0, 5) : null;
}

function arr(v: unknown): string[] | null {
  if (Array.isArray(v)) return v.map((x) => String(x)).filter(Boolean);
  if (typeof v === "string" && v.startsWith("{")) return v.slice(1, -1).split(",").map((x) => x.replace(/^"|"$/g, "").trim()).filter(Boolean);
  return null;
}

/** A gratuity rule is usable when it has at least one band with days > 0. */
export function isUsableGratuityRule(rule: unknown): rule is GratuityRule {
  const r = parseJson<GratuityRule | null>(rule, null);
  return Boolean(r && Array.isArray(r.bands) && r.bands.some((b) => num(b?.days_per_year, 0) > 0));
}

/**
 * Resolve the rules for one country: the saved row wins field by field; missing fields come from the country default,
 * then from the generic default. `row` is a raw hr_country_rules row (or null), `countryCode` its ISO-2 code.
 */
export function resolveCountryRules(
  row: Record<string, unknown> | null | undefined,
  countryCode: string | null | undefined,
  opts: { countryId?: string | null; countryCurrency?: string | null } = {},
): HrCountryRuleRecord {
  const cc = countryCode ? String(countryCode).toUpperCase() : null;
  const base = (cc && HR_COUNTRY_DEFAULTS[cc]) || HR_GENERIC_DEFAULT;
  const source: HrCountryRuleRecord["source"] = row ? "saved" : cc && HR_COUNTRY_DEFAULTS[cc] ? "default" : "generic";
  const r = row ?? {};
  const savedRule = parseJson<GratuityRule | null>(r.gratuity_rule, null);
  return {
    country_id: (r.country_id as string) ?? opts.countryId ?? null,
    country_code: cc,
    work_week_days: num(r.work_week_days, base.work_week_days),
    daily_hours: num(r.daily_hours, base.daily_hours),
    duty_from: hhmm(r.duty_from) ?? base.duty_from,
    duty_to: hhmm(r.duty_to) ?? base.duty_to,
    annual_leave_days: num(r.annual_leave_days, base.annual_leave_days),
    sick_leave_days: num(r.sick_leave_days, base.sick_leave_days),
    probation_months: num(r.probation_months, base.probation_months),
    gratuity_rule: isUsableGratuityRule(savedRule) ? { ...base.gratuity_rule, ...savedRule } : base.gratuity_rule,
    payroll_compliance: arr(r.payroll_compliance) ?? base.payroll_compliance,
    currency: (r.currency as string) || base.currency || opts.countryCurrency || null,
    kyc_document_types: (arr(r.kyc_document_types)?.length ? arr(r.kyc_document_types) : null) ?? base.kyc_document_types,
    notes: (r.notes as string) ?? null,
    source,
  };
}

/** camelCase view matching A's HrCountryRules interface (lib/hr/country-rules.ts). */
export function toHrCountryRulesShape(r: HrCountryRuleRecord) {
  return {
    countryCode: r.country_code ?? "",
    workWeekDays: r.work_week_days,
    dailyHours: r.daily_hours,
    dutyFrom: r.duty_from ?? "",
    dutyTo: r.duty_to ?? "",
    annualLeaveDays: r.annual_leave_days,
    sickLeaveDays: r.sick_leave_days,
    probationMonths: r.probation_months,
    gratuityRule: r.gratuity_rule,
    payrollCompliance: r.payroll_compliance,
    currency: r.currency ?? "",
  };
}
