import { describe, expect, it } from "vitest";
import { renderPayrollRegisterHtml, renderSalarySlipsHtml, payrollRegisterCsv } from "@/lib/hr/payroll-print";
import { complianceItemsOf, getPayrollCountryRules, gratuityRuleLabel, rulesFromTableRow } from "@/lib/hr/payroll-country-rules";
import { isMissingRelation, payrollErrorResponse, payrollResultError } from "@/lib/hr/payroll-api-errors";
import { PayrollPostingBlocked } from "@/lib/hr/payroll-tick-model";
import type { PayrollTickRow } from "@/lib/hr/payroll-tick-model";

const row = (o: Partial<PayrollTickRow> = {}): PayrollTickRow => ({
  employeeId: "1", employeeCode: "EMP-09", employeeName: "Ali Khan", designation: "Clerk", department: "Accounts",
  countryId: "c", countryName: "UAE", countryCode: "AE", countryBranchId: "b", cityBranchId: null, branchName: "Dubai", branchCode: "DXB",
  period: "2026-12", amount: 2400, basic: 2000, allowances: 400, currency: "AED", exchangeRate: 1,
  expenseLedgerId: "x", expenseLedgerCode: "UAE-SAL", expenseLedgerName: "Salary expense", employeeLedgerId: "y", employeeLedgerCode: "EMP-09-AC", employeeLedgerName: "Ali account",
  status: "posted", blockReason: null, postingId: "p", roznamchaEntryId: "r", voucherNo: "SAL-202612-EMP-09-S1", roznamchaSerial: "SA-1",
  postedAt: null, postedByName: null, joiningDate: "2025-01-01", dutyFrom: "09:00", dutyTo: "18:00", ...o,
});

describe("payroll prints", () => {
  it("salary slip: A4 portrait, one page per employee, DR/CR lines, translated + RTL", () => {
    const en = renderSalarySlipsHtml([row(), row({ employeeId: "2", employeeCode: "EMP-10" })], { lang: "en" });
    expect(en).toContain("size: A4 portrait");
    expect(en.match(/class="slip"/g)).toHaveLength(2);
    expect(en).toContain("UAE-SAL");
    expect(en).toContain("EMP-09-AC");
    const ur = renderSalarySlipsHtml([row()], { lang: "ur" });
    expect(ur).toContain('dir="rtl"');
    expect(ur).toContain("تنخواہ سلپ");
  });
  it("register: A4 landscape, totals per currency, no mixing", () => {
    const html = renderPayrollRegisterHtml([row(), row({ employeeId: "2", currency: "PKR", amount: 50000, status: "pending", voucherNo: null })], "2026-12", { lang: "ar" });
    expect(html).toContain("size: A4 landscape");
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("2,400.00 AED");
    expect(html).toContain("50,000.00 PKR");
  });
  it("CSV has the selected-language headings", () => {
    expect(payrollRegisterCsv([row()], "fa")).toContain("کد کارمند");
  });
});

describe("country-neutral compliance rules", () => {
  it("UAE has the WPS SIF file format; Pakistan has configurable entries and no file format", () => {
    const ae = complianceItemsOf(getPayrollCountryRules("ae", "AED"));
    expect(ae.find((i) => i.key === "wps_sif")?.fileFormat).toBe("wps_sif");
    const pk = complianceItemsOf(getPayrollCountryRules("PK", "PKR"));
    expect(pk.map((i) => i.key)).toEqual(["eobi", "provincial_social_security", "income_tax_withholding"]);
    expect(pk.every((i) => i.fileFormat === null)).toBe(true);
  });
  it("any other country gets the neutral default in its own currency; a table row wins", () => {
    const de = getPayrollCountryRules("DE", "EUR");
    expect(de.currency).toBe("EUR");
    expect(de.payrollCompliance).toEqual([]);
    const fromTable = getPayrollCountryRules("PK", "PKR", rulesFromTableRow({ payroll_compliance: ["eobi", "pessi"], annual_leave_days: 20 }));
    expect(fromTable.payrollCompliance).toEqual(["eobi", "pessi"]);
    expect(fromTable.annualLeaveDays).toBe(20);
  });
  it("maps developer D's hr_country_rules row (migration 20261302) exactly", () => {
    const r = rulesFromTableRow({
      country_id: "c-pk", work_week_days: 6, daily_hours: "8.0", duty_from: "09:00:00", duty_to: "17:30:00",
      annual_leave_days: 14, sick_leave_days: 8, probation_months: 3, gratuity_rule: { type: "pk_gratuity", days_per_year: 30 },
      payroll_compliance: ["eobi", " pessi "], currency: "pkr", kyc_document_types: ["cnic"], deleted_at: null,
    });
    expect(r).toEqual({ workWeekDays: 6, dailyHours: 8, dutyFrom: "09:00", dutyTo: "17:30", annualLeaveDays: 14, sickLeaveDays: 8, probationMonths: 3, gratuityRule: "pk_gratuity", payrollCompliance: ["eobi", "pessi"], currency: "PKR" });
    expect(rulesFromTableRow({ country_id: "x", deleted_at: "2026-12-01" })).toBeNull();
    expect(getPayrollCountryRules("AE", "AED", rulesFromTableRow({ payroll_compliance: [] })).payrollCompliance).toEqual([]);
    expect(gratuityRuleLabel({ days: 21 })).toBe('{"days":21}');
    expect(gratuityRuleLabel({ bands: [{ from_years: 0, to_years: 5, days_per_year: 21 }, { from_years: 5, to_years: null, days_per_year: 30 }], basis: "basic" })).toBe("0–5y: 21d/yr; 5+y: 30d/yr · basic");
  });
  it("D's short codes (WPS, GPSSA, EOBI, PESSI, FBR) map to the payroll keys; UAE WPS keeps the SIF file format", () => {
    const ae = complianceItemsOf(getPayrollCountryRules("AE", "AED", rulesFromTableRow({ payroll_compliance: ["WPS", "GPSSA"] })));
    expect(ae).toEqual([{ key: "wps_sif", fileFormat: "wps_sif" }, { key: "gpssa_pension", fileFormat: null }]);
    const pk = complianceItemsOf(getPayrollCountryRules("PK", "PKR", rulesFromTableRow({ payroll_compliance: ["EOBI", "PESSI", "FBR", "eobi"] })));
    expect(pk.map((i) => i.key)).toEqual(["eobi", "pessi", "fbr_income_tax"]);
    expect(gratuityRuleLabel(null)).toBeUndefined();
  });
});

describe("payroll API errors degrade gracefully, translated", () => {
  it("missing migration → 503, conflicts → 409, blocked → 400, translated", async () => {
    const missing = Object.assign(new Error('relation "public.hr_payroll_postings" does not exist'), { code: "42P01" });
    expect(isMissingRelation(missing)).toBe(true);
    const r503 = payrollErrorResponse(missing, "ur")!;
    expect(r503.status).toBe(503);
    expect((await r503.json()).error.message).toContain("ڈیٹا بیس");
    expect(payrollErrorResponse(new PayrollPostingBlocked("posted_elsewhere", "x"), "en")!.status).toBe(409);
    expect(payrollErrorResponse(new PayrollPostingBlocked("already_reversed", "x"), "en")!.status).toBe(409);
    expect(payrollErrorResponse(new PayrollPostingBlocked("not_ready", "x"), "ar")!.status).toBe(503);
    const blocked = payrollErrorResponse(new PayrollPostingBlocked("missing_expense", "x"), "fa")!;
    expect(blocked.status).toBe(400);
    expect((await blocked.json()).error.message).not.toBe("x");
    expect(payrollErrorResponse(new Error("other"), "en")).toBeNull();
    expect(payrollResultError(missing, "en").status).toBe(503);
  });
});
