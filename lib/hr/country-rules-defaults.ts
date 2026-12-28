/**
 * Per-country HR rules — the shared CONTRACT (types + safe defaults), client-safe (no DB import).
 *
 * The company works across all 236 countries, so no HR rule (working week, duty time, leave, probation,
 * gratuity, payroll compliance) may be hard-coded to one country. The source of truth is the per-country
 * table `hr_country_rules` (owned by the HR rules page / migration of developer D). This module only defines
 * the shape every HR screen reads and the fallback used while a country has no row yet.
 *
 * Server code reads the table through `getHrCountryRules()` in `lib/hr/country-rules.ts`; client screens call
 * `GET /api/erp/hr/country-rules/resolve?countryId=…` (which wraps it). ALL defaults live in this one file.
 *
 * The UAE and Pakistan defaults are summaries of the usual statutory minimums and are marked
 * "default — verify against local law": they are starting values, not legal advice, and HR must confirm or
 * override them in the rules table. Every other country gets a neutral generic default.
 */
import { lookupCountryIso } from "@/lib/geo/country-iso";

export type WeekDay = "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
export const WEEK_DAYS: readonly WeekDay[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"] as const;

/** Gratuity / end-of-service rule, stored as json in the rules table. */
export type GratuityRule = {
  /** "none" when the country has no statutory end-of-service gratuity configured yet. */
  type: "tiered" | "none";
  /** salary the days are calculated on */
  basis?: "basic" | "gross";
  /** minimum completed years before any gratuity is due */
  minServiceYears?: number;
  /** days of salary per completed year, by service band (toYear open-ended when omitted) */
  tiers?: Array<{ fromYear: number; toYear?: number; daysPerYear: number }>;
  /** total gratuity cap expressed in years of wage (e.g. 2) */
  capYearsWage?: number;
  /** free-text reference to the law the rule comes from */
  reference?: string;
};

export type HrRulesSource = "table" | "default-country" | "default-generic";

export interface HrCountryRules {
  /** ISO 3166 alpha-2, upper case ("AE", "PK" …); "" when unknown */
  countryCode: string;
  workWeekDays: WeekDay[];
  dailyHours: number;
  /** HH:MM, 24h */
  dutyFrom: string;
  dutyTo: string;
  annualLeaveDays: number;
  sickLeaveDays: number;
  probationMonths: number;
  gratuityRule: GratuityRule;
  /** statutory payroll filings / schemes, e.g. ["WPS", "SIF"] or ["EOBI", "Social Security"] */
  payrollCompliance: string[];
  /** official salary currency (ISO 4217) */
  currency: string;
  /** where these values came from */
  source: HrRulesSource;
  /** true for every default (UAE / Pakistan / generic): HR must confirm against local law */
  needsVerification: boolean;
  /** short human note on the source (English, shown as data, not chrome) */
  note: string;
}

const VERIFY_NOTE = "default — verify against local law";

type RuleCore = Omit<HrCountryRules, "countryCode" | "currency" | "source" | "needsVerification" | "note">;

/** Country-specific defaults. Keep this list short: real values belong in the hr_country_rules table. */
const COUNTRY_DEFAULTS: Record<string, RuleCore & { currency: string }> = {
  // United Arab Emirates — Federal Decree-Law 33/2021 summary (default — verify against local law)
  AE: {
    workWeekDays: ["MON", "TUE", "WED", "THU", "FRI"],
    dailyHours: 8,
    dutyFrom: "09:00",
    dutyTo: "18:00",
    annualLeaveDays: 30,
    sickLeaveDays: 90,
    probationMonths: 6,
    gratuityRule: {
      type: "tiered",
      basis: "basic",
      minServiceYears: 1,
      tiers: [
        { fromYear: 0, toYear: 5, daysPerYear: 21 },
        { fromYear: 5, daysPerYear: 30 },
      ],
      capYearsWage: 2,
      reference: "UAE Labour Law (Decree-Law 33/2021) — default, verify",
    },
    payrollCompliance: ["WPS", "SIF"],
    currency: "AED",
  },
  // Pakistan — Shops & Establishments / Standing Orders summary (default — verify against local / provincial law)
  PK: {
    workWeekDays: ["MON", "TUE", "WED", "THU", "FRI", "SAT"],
    dailyHours: 8,
    dutyFrom: "09:00",
    dutyTo: "17:00",
    annualLeaveDays: 14,
    sickLeaveDays: 8,
    probationMonths: 3,
    gratuityRule: {
      type: "tiered",
      basis: "basic",
      minServiceYears: 1,
      tiers: [{ fromYear: 0, daysPerYear: 30 }],
      reference: "Pakistan Standing Orders — default, verify (provincial law applies)",
    },
    payrollCompliance: ["EOBI", "Provincial Social Security", "Income Tax withholding"],
    currency: "PKR",
  },
};

/** Neutral default for every other country until HR adds its row. */
const GENERIC_DEFAULT: RuleCore = {
  workWeekDays: ["MON", "TUE", "WED", "THU", "FRI"],
  dailyHours: 8,
  dutyFrom: "09:00",
  dutyTo: "17:00",
  annualLeaveDays: 21,
  sickLeaveDays: 10,
  probationMonths: 3,
  gratuityRule: { type: "none" },
  payrollCompliance: [],
};

export function normalizeCountryCode(code: string | null | undefined): string {
  const raw = String(code ?? "").trim().toUpperCase();
  if (!raw) return "";
  if (raw.length === 2) return raw === "UK" ? "GB" : raw;
  return lookupCountryIso(raw)?.iso2 ?? raw;
}

/** Default rules for a country code (no DB). `currency` overrides the ISO currency (e.g. the country row's currency_code). */
export function defaultHrCountryRules(code: string | null | undefined, currency?: string | null): HrCountryRules {
  const cc = normalizeCountryCode(code);
  const specific = cc ? COUNTRY_DEFAULTS[cc] : undefined;
  if (specific) {
    const { currency: cur, ...core } = specific;
    return { ...cloneCore(core), countryCode: cc, currency: (currency || cur).toUpperCase(), source: "default-country", needsVerification: true, note: VERIFY_NOTE };
  }
  const isoCur = cc ? lookupCountryIso(cc)?.currency : undefined;
  return {
    ...cloneCore(GENERIC_DEFAULT),
    countryCode: cc,
    currency: String(currency || isoCur || "USD").toUpperCase(),
    source: "default-generic",
    needsVerification: true,
    note: VERIFY_NOTE,
  };
}

function cloneCore(core: RuleCore): RuleCore {
  return {
    ...core,
    workWeekDays: [...core.workWeekDays],
    payrollCompliance: [...core.payrollCompliance],
    gratuityRule: JSON.parse(JSON.stringify(core.gratuityRule)) as GratuityRule,
  };
}

// ── row → rules (tolerant of snake_case / camelCase column names) ────────────────────────────────────────

type AnyRow = Record<string, unknown>;

const pick = (row: AnyRow, ...keys: string[]): unknown => {
  for (const k of keys) {
    const v = row[k];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
};

const num = (v: unknown): number | undefined => {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

const time = (v: unknown): string | undefined => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(v ?? "").trim());
  if (!m) return undefined;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return undefined;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
};

/** Accepts ["MON",…], "MON,TUE", "Mon-Fri" or a number (5 → MON–FRI, 6 → MON–SAT). */
export function parseWorkWeekDays(v: unknown): WeekDay[] | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v === "number") {
    const n = Math.max(1, Math.min(7, Math.round(v)));
    return WEEK_DAYS.slice(0, n) as WeekDay[];
  }
  let parts: string[] = [];
  if (Array.isArray(v)) parts = v.map(String);
  else {
    const s = String(v).trim();
    if (/^\d$/.test(s)) return parseWorkWeekDays(Number(s));
    const range = /^([a-z]{3})[a-z]*\s*[-–]\s*([a-z]{3})[a-z]*$/i.exec(s);
    if (range) {
      const a = WEEK_DAYS.indexOf(range[1].toUpperCase() as WeekDay);
      const b = WEEK_DAYS.indexOf(range[2].toUpperCase() as WeekDay);
      if (a >= 0 && b >= 0) {
        const out: WeekDay[] = [];
        for (let i = a; ; i = (i + 1) % 7) { out.push(WEEK_DAYS[i]); if (i === b) break; }
        return out;
      }
    }
    try { const j = JSON.parse(s); if (Array.isArray(j)) parts = j.map(String); } catch { parts = s.split(/[,\s;|]+/); }
  }
  const days = parts
    .map((p) => p.trim().slice(0, 3).toUpperCase() as WeekDay)
    .filter((d) => WEEK_DAYS.includes(d));
  const uniq = WEEK_DAYS.filter((d) => days.includes(d));
  return uniq.length ? uniq : undefined;
}

function parseList(v: unknown): string[] | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (Array.isArray(v)) return v.map(String).map((s) => s.trim()).filter(Boolean);
  const s = String(v).trim();
  try { const j = JSON.parse(s); if (Array.isArray(j)) return j.map(String).filter(Boolean); } catch { /* plain text */ }
  return s.split(/[,;|]+/).map((x) => x.trim()).filter(Boolean);
}

type RawBand = { fromYear?: number; toYear?: number | null; daysPerYear?: number; from_years?: number; to_years?: number | null; days_per_year?: number };

/**
 * Accepts the contract shape ({ tiers: [{ fromYear, toYear, daysPerYear }], capYearsWage, minServiceYears }) and the
 * rules-table shape ({ bands: [{ from_years, to_years, days_per_year }], cap_months, min_service_years, basis }).
 * Extra keys (pro_rata, resignation_scale …) are kept as-is for the gratuity calculator.
 */
function parseGratuity(v: unknown): GratuityRule | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  let obj: unknown = v;
  if (typeof v === "string") { try { obj = JSON.parse(v); } catch { return undefined; } }
  if (!obj || typeof obj !== "object") return undefined;
  const g = obj as Record<string, unknown>;
  const rawBands = (Array.isArray(g.tiers) ? g.tiers : Array.isArray(g.bands) ? g.bands : []) as RawBand[];
  const tiers = rawBands
    .map((b) => ({
      fromYear: Number(b.fromYear ?? b.from_years ?? 0) || 0,
      toYear: b.toYear ?? b.to_years ?? undefined,
      daysPerYear: Number(b.daysPerYear ?? b.days_per_year ?? 0) || 0,
    }))
    .map((b) => (b.toYear === null || b.toYear === undefined ? { fromYear: b.fromYear, daysPerYear: b.daysPerYear } : { ...b, toYear: Number(b.toYear) }));
  const capMonths = g.cap_months === null || g.cap_months === undefined ? undefined : Number(g.cap_months);
  const out: GratuityRule & Record<string, unknown> = {
    ...g,
    type: g.type === "none" || !tiers.length ? "none" : "tiered",
    basis: g.basis === "gross" ? "gross" : "basic",
    tiers,
    minServiceYears: Number(g.minServiceYears ?? g.min_service_years ?? 0) || undefined,
    capYearsWage: g.capYearsWage !== undefined ? Number(g.capYearsWage) : capMonths !== undefined && Number.isFinite(capMonths) ? capMonths / 12 : undefined,
  };
  return out;
}

/**
 * Merge a hr_country_rules row over the defaults for its country. Unknown / empty columns keep the default,
 * so a partly filled row never leaves a screen without a value. Pure — unit tested.
 */
export function resolveHrCountryRules(code: string | null | undefined, currency: string | null | undefined, row: AnyRow | null | undefined): HrCountryRules {
  const base = defaultHrCountryRules(code, currency);
  if (!row) return base;
  const rowCode = normalizeCountryCode(String(pick(row, "country_code", "countryCode", "iso2") ?? ""));
  return {
    countryCode: rowCode || base.countryCode,
    workWeekDays: parseWorkWeekDays(pick(row, "work_week_days", "workWeekDays", "working_days", "work_days")) ?? base.workWeekDays,
    dailyHours: num(pick(row, "daily_hours", "dailyHours", "hours_per_day")) ?? base.dailyHours,
    dutyFrom: time(pick(row, "duty_from", "dutyFrom", "duty_start_time", "work_start")) ?? base.dutyFrom,
    dutyTo: time(pick(row, "duty_to", "dutyTo", "duty_end_time", "work_end")) ?? base.dutyTo,
    annualLeaveDays: num(pick(row, "annual_leave_days", "annualLeaveDays")) ?? base.annualLeaveDays,
    sickLeaveDays: num(pick(row, "sick_leave_days", "sickLeaveDays")) ?? base.sickLeaveDays,
    probationMonths: num(pick(row, "probation_months", "probationMonths")) ?? base.probationMonths,
    gratuityRule: parseGratuity(pick(row, "gratuity_rule", "gratuityRule")) ?? base.gratuityRule,
    payrollCompliance: parseList(pick(row, "payroll_compliance", "payrollCompliance")) ?? base.payrollCompliance,
    currency: String(pick(row, "currency", "salary_currency", "currency_code") ?? base.currency).toUpperCase(),
    source: "table",
    needsVerification: false,
    note: String(pick(row, "notes", "note", "legal_reference", "reference") ?? ""),
  };
}

/** Whole hours between two HH:MM times (overnight shifts wrap past midnight). */
export function dutyHours(from: string, to: string): number {
  const f = time(from);
  const t = time(to);
  if (!f || !t) return 0;
  const [fh, fm] = f.split(":").map(Number);
  const [th, tm] = t.split(":").map(Number);
  let mins = th * 60 + tm - (fh * 60 + fm);
  if (mins <= 0) mins += 24 * 60;
  return Math.round((mins / 60) * 100) / 100;
}

/** Serialize working days for the employees.working_days text column ("MON,TUE,…"). */
export const workingDaysToText = (days: WeekDay[]): string => WEEK_DAYS.filter((d) => days.includes(d)).join(",");
