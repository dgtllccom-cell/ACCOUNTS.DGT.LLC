/**
 * End-of-service gratuity by rule bands (pure — display / print only, never posts to a ledger).
 *
 *   daily wage   = monthly salary / month_days
 *   band days    = years served inside the band × days_per_year   (completed years only when pro_rata = false)
 *   band amount  = band days × daily wage
 *   gross        = Σ band amounts
 *   factor       = resignation scale (reason = resignation) × reason_factors[reason]
 *   total        = min(gross × factor, cap_months × monthly salary)   — 0 when service < min_service_years
 */
import type { GratuityRule, LeavingReason } from "./country-rule-defaults";

export type GratuityBandLine = {
  fromYears: number;
  toYears: number | null;
  daysPerYear: number;
  yearsInBand: number;
  days: number;
  amount: number;
};

export type GratuityResult = {
  serviceDays: number;
  serviceYears: number;
  countedYears: number;
  eligible: boolean;
  dailyWage: number;
  bands: GratuityBandLine[];
  totalDays: number;
  grossAmount: number;
  factor: number;
  capAmount: number | null;
  capped: boolean;
  total: number;
};

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const r4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

function toUtcDay(d: string | Date): number {
  const x = typeof d === "string" ? new Date(`${d.slice(0, 10)}T00:00:00Z`) : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  return Math.floor(x.getTime() / 86_400_000);
}

/** Whole days between two dates (leaving date exclusive); never negative; NaN dates → 0. */
export function serviceDaysBetween(joinDate: string | Date | null | undefined, leavingDate: string | Date | null | undefined): number {
  if (!joinDate || !leavingDate) return 0;
  const a = toUtcDay(joinDate), b = toUtcDay(leavingDate);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, b - a);
}

export function computeGratuity(input: {
  joinDate: string | Date | null | undefined;
  leavingDate: string | Date | null | undefined;
  monthlySalary: number;
  reason: LeavingReason | string;
  rule: GratuityRule;
}): GratuityResult {
  const rule = input.rule;
  const salary = Math.max(0, Number(input.monthlySalary) || 0);
  const monthDays = Number(rule.month_days) > 0 ? Number(rule.month_days) : 30;
  const dailyWage = salary / monthDays;
  const serviceDays = serviceDaysBetween(input.joinDate, input.leavingDate);
  const serviceYears = serviceDays / 365;
  const countedYears = rule.pro_rata === false ? Math.floor(serviceYears + 1e-9) : serviceYears;
  const minYears = Number(rule.min_service_years) || 0;
  const eligible = serviceYears + 1e-9 >= minYears && serviceDays > 0;

  const bands = [...(rule.bands ?? [])]
    .map((b) => ({ from: Number(b.from_years) || 0, to: b.to_years == null || b.to_years === ("" as unknown) ? null : Number(b.to_years), dpy: Number(b.days_per_year) || 0 }))
    .sort((a, b) => a.from - b.from)
    .map((b) => {
      const upper = b.to == null ? countedYears : Math.min(countedYears, b.to);
      const yearsInBand = eligible ? Math.max(0, upper - b.from) : 0;
      const days = yearsInBand * b.dpy;
      return { fromYears: b.from, toYears: b.to, daysPerYear: b.dpy, yearsInBand: r4(yearsInBand), days: r2(days), amount: r2(days * dailyWage) };
    });

  const grossAmount = r2(bands.reduce((s, b) => s + b.amount, 0));
  let factor = 1;
  if (String(input.reason) === "resignation" && rule.resignation_scale?.length) {
    const step = [...rule.resignation_scale].sort((a, b) => a.up_to_years - b.up_to_years).find((s) => serviceYears <= s.up_to_years + 1e-9);
    if (step) factor *= Number(step.factor);
  }
  const rf = rule.reason_factors?.[String(input.reason)];
  if (rf != null && Number.isFinite(Number(rf))) factor *= Number(rf);
  factor = Math.max(0, factor);

  const capAmount = rule.cap_months && Number(rule.cap_months) > 0 ? r2(Number(rule.cap_months) * salary) : null;
  const afterFactor = r2(grossAmount * factor);
  const capped = capAmount != null && afterFactor > capAmount;
  const total = eligible ? (capped ? (capAmount as number) : afterFactor) : 0;

  return {
    serviceDays,
    serviceYears: r4(serviceYears),
    countedYears: r4(countedYears),
    eligible,
    dailyWage: r2(dailyWage),
    bands,
    totalDays: r2(bands.reduce((s, b) => s + b.days, 0)),
    grossAmount,
    factor: r4(factor),
    capAmount,
    capped,
    total: r2(total),
  };
}
