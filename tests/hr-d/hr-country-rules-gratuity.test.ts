import { describe, expect, it } from "vitest";
import { computeGratuity, serviceDaysBetween } from "@/lib/hr/gratuity-bands";
import { HR_COUNTRY_DEFAULTS, HR_GENERIC_DEFAULT, isUsableGratuityRule, kycDocLabelKey, resolveCountryRules, toHrCountryRulesShape } from "@/lib/hr/country-rule-defaults";
import { daysToExpiry, expiryCounts, expiryState } from "@/lib/hr/document-expiry";

const AE = HR_COUNTRY_DEFAULTS.AE.gratuity_rule;
const PK = HR_COUNTRY_DEFAULTS.PK.gratuity_rule;

describe("gratuity by rule bands", () => {
  it("UAE default: 21 days/yr first 5 years, 30 days/yr after, pro-rata", () => {
    // 7 years (2555 days) at 3,000 basic → daily 100 → 5×21 + 2×30 = 165 days → 16,500
    const r = computeGratuity({ joinDate: "2018-01-01", leavingDate: "2024-12-30", monthlySalary: 3000, reason: "end_of_contract", rule: AE });
    expect(r.serviceDays).toBe(2555);
    expect(r.serviceYears).toBe(7);
    expect(r.bands).toHaveLength(2);
    expect(r.bands[0]).toMatchObject({ yearsInBand: 5, daysPerYear: 21, days: 105, amount: 10500 });
    expect(r.bands[1]).toMatchObject({ yearsInBand: 2, daysPerYear: 30, days: 60, amount: 6000 });
    expect(r.totalDays).toBe(165);
    expect(r.total).toBe(16500);
    expect(r.capped).toBe(false);
  });

  it("UAE default: partial year is pro-rata inside the first band", () => {
    // 730 days = 2 years → 42 days at daily 100 = 4,200
    const r = computeGratuity({ joinDate: "2022-01-01", leavingDate: "2024-01-01", monthlySalary: 3000, reason: "resignation", rule: AE });
    expect(r.serviceYears).toBe(2);
    expect(r.total).toBe(4200);
    expect(r.factor).toBe(1); // no resignation cut in the default
  });

  it("below minimum service → not eligible, nothing due", () => {
    const r = computeGratuity({ joinDate: "2024-03-01", leavingDate: "2024-12-01", monthlySalary: 3000, reason: "termination", rule: AE });
    expect(r.eligible).toBe(false);
    expect(r.total).toBe(0);
    expect(r.bands.every((b) => b.days === 0)).toBe(true);
  });

  it("cap = 24 months of salary", () => {
    // 40 years: 5×21 + 35×30 = 1155 days × 100 = 115,500 > cap 72,000
    const r = computeGratuity({ joinDate: "1980-01-01", leavingDate: "2019-12-22", monthlySalary: 3000, reason: "retirement", rule: AE });
    expect(r.grossAmount).toBeGreaterThan(72000);
    expect(r.capAmount).toBe(72000);
    expect(r.capped).toBe(true);
    expect(r.total).toBe(72000);
  });

  it("Pakistan default: completed years only, 30 days per year, no cap", () => {
    // 3 years 200 days → 3 completed years × 30 days × (60,000 / 30) = 180,000
    const r = computeGratuity({ joinDate: "2020-01-01", leavingDate: "2023-07-20", monthlySalary: 60000, reason: "resignation", rule: PK });
    expect(r.countedYears).toBe(3);
    expect(r.totalDays).toBe(90);
    expect(r.total).toBe(180000);
    expect(r.capAmount).toBeNull();
  });

  it("resignation scale and reason factors apply", () => {
    const rule = { ...AE, resignation_scale: [{ up_to_years: 3, factor: 1 / 3 }, { up_to_years: 5, factor: 2 / 3 }, { up_to_years: 100, factor: 1 }], reason_factors: { termination: 0.5 } };
    const resign = computeGratuity({ joinDate: "2022-01-01", leavingDate: "2024-01-01", monthlySalary: 3000, reason: "resignation", rule });
    expect(resign.total).toBe(1400); // 4,200 × 1/3
    const term = computeGratuity({ joinDate: "2022-01-01", leavingDate: "2024-01-01", monthlySalary: 3000, reason: "termination", rule });
    expect(term.total).toBe(2100);
  });

  it("no bands (generic country) → zero, and bad dates are safe", () => {
    expect(computeGratuity({ joinDate: "2010-01-01", leavingDate: "2020-01-01", monthlySalary: 1000, reason: "end_of_contract", rule: HR_GENERIC_DEFAULT.gratuity_rule }).total).toBe(0);
    expect(serviceDaysBetween(null, "2020-01-01")).toBe(0);
    expect(serviceDaysBetween("2021-01-01", "2020-01-01")).toBe(0);
  });
});

describe("document expiry chips", () => {
  const today = "2026-12-28";
  it("classifies expired / expiring / valid / none", () => {
    expect(expiryState("2026-12-27", today)).toBe("expired");
    expect(expiryState("2026-12-28", today)).toBe("expiring");
    expect(expiryState("2027-01-27", today)).toBe("expiring");
    expect(expiryState("2027-01-28", today)).toBe("valid");
    expect(expiryState(null, today)).toBe("none");
    expect(expiryState("not-a-date", today)).toBe("none");
  });
  it("days to expiry and card counts", () => {
    expect(daysToExpiry("2027-01-07", today)).toBe(10);
    expect(daysToExpiry("2026-12-18", today)).toBe(-10);
    expect(expiryCounts([{ expiry_date: "2026-01-01" }, { expiry_date: "2027-01-05" }, { expiry_date: "2028-01-01" }, { expiry_date: null, on_file: true }, { expiry_date: null }], today))
      .toEqual({ valid: 2, expiring: 1, expired: 1 });
  });
});

describe("country rules fallback", () => {
  it("no saved row → country default (AE / PK) or generic", () => {
    const ae = resolveCountryRules(null, "ae");
    expect(ae.source).toBe("default");
    expect(ae.currency).toBe("AED");
    expect(ae.kyc_document_types).toEqual(["passport", "visa_permit", "national_id", "labour_card"]);
    const pk = resolveCountryRules(null, "PK");
    expect(pk.kyc_document_types).toEqual(["national_id", "passport"]);
    const de = resolveCountryRules(null, "DE", { countryCurrency: "EUR" });
    expect(de.source).toBe("generic");
    expect(de.kyc_document_types).toEqual(["passport"]);
    expect(de.currency).toBe("EUR");
    expect(de.gratuity_rule.bands).toEqual([]);
  });
  it("saved row wins field by field; unusable gratuity rule falls back", () => {
    const r = resolveCountryRules({ country_id: "x", annual_leave_days: "22.0", duty_from: "08:30:00", gratuity_rule: { bands: [] }, payroll_compliance: "{WPS}", kyc_document_types: [] }, "AE");
    expect(r.source).toBe("saved");
    expect(r.annual_leave_days).toBe(22);
    expect(r.duty_from).toBe("08:30");
    expect(r.gratuity_rule.bands).toHaveLength(2); // empty saved bands → default AE bands
    expect(r.payroll_compliance).toEqual(["WPS"]);
    expect(r.kyc_document_types).toEqual(HR_COUNTRY_DEFAULTS.AE.kyc_document_types);
    const saved = resolveCountryRules({ gratuity_rule: JSON.stringify({ bands: [{ from_years: 0, to_years: null, days_per_year: 15 }] }) }, "PK");
    expect(saved.gratuity_rule.bands[0].days_per_year).toBe(15);
    expect(isUsableGratuityRule({ bands: [{ from_years: 0, to_years: null, days_per_year: 0 }] })).toBe(false);
  });
  it("camelCase shape matches A's HrCountryRules contract", () => {
    const s = toHrCountryRulesShape(resolveCountryRules(null, "PK"));
    expect(Object.keys(s).sort()).toEqual(["annualLeaveDays", "countryCode", "currency", "dailyHours", "dutyFrom", "dutyTo", "gratuityRule", "payrollCompliance", "probationMonths", "sickLeaveDays", "workWeekDays"]);
    expect(s.countryCode).toBe("PK");
  });
  it("per-country document labels", () => {
    expect(kycDocLabelKey("AE", "national_id").fallback).toBe("Emirates ID");
    expect(kycDocLabelKey("PK", "national_id").fallback).toBe("CNIC");
    expect(kycDocLabelKey("DE", "national_id").fallback).toBe("National ID");
  });
});
