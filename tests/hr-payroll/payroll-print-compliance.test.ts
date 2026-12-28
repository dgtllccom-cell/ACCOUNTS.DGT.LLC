import { describe, expect, it } from "vitest";
import { renderPayrollRegisterHtml, renderSalarySlipsHtml, payrollRegisterCsv } from "@/lib/hr/payroll-print";
import { complianceItemsOf, getPayrollCountryRules, rulesFromTableRow } from "@/lib/hr/payroll-country-rules";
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
    const fromTable = getPayrollCountryRules("PK", "PKR", rulesFromTableRow({ payroll_compliance: "eobi, pessi", annual_leave_days: 20 }));
    expect(fromTable.payrollCompliance).toEqual(["eobi", "pessi"]);
    expect(fromTable.annualLeaveDays).toBe(20);
  });
});
