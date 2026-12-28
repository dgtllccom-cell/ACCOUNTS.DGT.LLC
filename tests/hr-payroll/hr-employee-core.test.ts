import { describe, expect, it } from "vitest";
import {
  defaultHrCountryRules,
  dutyHours,
  normalizeCountryCode,
  parseWorkWeekDays,
  resolveHrCountryRules,
} from "@/lib/hr/country-rules-defaults";
import { pickCountryRulesRow } from "@/lib/hr/country-rules";
import { normalizeEmployeeCore } from "@/lib/hr/employee-core";
import {
  EMPTY_EMPLOYEE_FORM,
  formFromRow,
  mapEmployeeRow,
  placementLock,
  summarizeEmployees,
  toEmployeePayload,
  validateEmployeeForm,
  type EmployeeFormValues,
} from "@/lib/hr/employee-form-model";
import { buildDirectoryPrintInput, buildProfilePrintInput, directoryCsv } from "@/features/general-office/lib/employee-prints";
import { buildUniversalPrintHtml } from "@/lib/reports/universal-print-engine";

describe("HR country rules — defaults (one place, never UAE-only)", () => {
  it("UAE and Pakistan get their own defaults, marked for verification", () => {
    const ae = defaultHrCountryRules("AE");
    expect(ae.currency).toBe("AED");
    expect(ae.annualLeaveDays).toBe(30);
    expect(ae.payrollCompliance).toContain("WPS");
    expect(ae.source).toBe("default-country");
    expect(ae.needsVerification).toBe(true);
    expect(ae.note).toMatch(/verify against local law/);

    const pk = defaultHrCountryRules("PAK");
    expect(pk.countryCode).toBe("PK");
    expect(pk.currency).toBe("PKR");
    expect(pk.workWeekDays).toHaveLength(6);
    expect(pk.payrollCompliance).not.toContain("WPS");
  });

  it("any other country gets the generic default with its own ISO currency (no UAE rules leak in)", () => {
    const de = defaultHrCountryRules("DE");
    expect(de.source).toBe("default-generic");
    expect(de.currency).toBe("EUR");
    expect(de.payrollCompliance).toEqual([]);
    expect(de.gratuityRule.type).toBe("none");
    expect(defaultHrCountryRules("").currency).toBe("USD");
    expect(defaultHrCountryRules("UAE").countryCode).toBe("AE");
    expect(normalizeCountryCode("uk")).toBe("GB");
  });

  it("defaults are copies — mutating one result never changes the next", () => {
    const a = defaultHrCountryRules("AE");
    a.workWeekDays.push("SUN");
    a.payrollCompliance.push("X");
    expect(defaultHrCountryRules("AE").workWeekDays).not.toContain("SUN");
    expect(defaultHrCountryRules("AE").payrollCompliance).not.toContain("X");
  });

  it("a hr_country_rules row overrides the defaults; empty columns keep them", () => {
    const r = resolveHrCountryRules("SA", "SAR", {
      country_code: "SA",
      work_week_days: "SUN-THU",
      daily_hours: "8",
      duty_from: "8:00",
      annual_leave_days: 21,
      sick_leave_days: null,
      payroll_compliance: '["GOSI","Mudad"]',
      gratuity_rule: { tiers: [{ fromYear: 0, toYear: 5, daysPerYear: 15 }, { fromYear: 5, daysPerYear: 30 }] },
    });
    expect(r.source).toBe("table");
    expect(r.needsVerification).toBe(false);
    expect(r.workWeekDays).toEqual(["SUN", "MON", "TUE", "WED", "THU"]);
    expect(r.dutyFrom).toBe("08:00");
    expect(r.dutyTo).toBe("17:00"); // generic default kept
    expect(r.annualLeaveDays).toBe(21);
    expect(r.sickLeaveDays).toBe(10); // default kept
    expect(r.payrollCompliance).toEqual(["GOSI", "Mudad"]);
    expect(r.gratuityRule.type).toBe("tiered");
    expect(r.currency).toBe("SAR");
  });

  it("reads the rules-table row shape (work_week_days count, time columns, bands, array compliance)", () => {
    const r = resolveHrCountryRules("AE", "AED", {
      country_id: "x", work_week_days: 6, duty_from: "09:00:00", duty_to: "18:00:00", annual_leave_days: 30, sick_leave_days: 90,
      probation_months: 6, payroll_compliance: ["WPS", "GPSSA"], currency: "AED", notes: "seed",
      gratuity_rule: { bands: [{ from_years: 0, to_years: 5, days_per_year: 21 }, { from_years: 5, to_years: null, days_per_year: 30 }], basis: "basic", cap_months: 24, min_service_years: 1, pro_rata: true },
    });
    expect(r.workWeekDays).toEqual(["MON", "TUE", "WED", "THU", "FRI", "SAT"]);
    expect([r.dutyFrom, r.dutyTo]).toEqual(["09:00", "18:00"]);
    expect(r.payrollCompliance).toEqual(["WPS", "GPSSA"]);
    expect(r.gratuityRule).toMatchObject({ type: "tiered", capYearsWage: 2, minServiceYears: 1, tiers: [{ fromYear: 0, toYear: 5, daysPerYear: 21 }, { fromYear: 5, daysPerYear: 30 }] });
    expect(r.note).toBe("seed");
  });

  it("parses working days in the forms the table may hold", () => {
    expect(parseWorkWeekDays(5)).toEqual(["MON", "TUE", "WED", "THU", "FRI"]);
    expect(parseWorkWeekDays("Mon-Sat")).toHaveLength(6);
    expect(parseWorkWeekDays(["fri", "MON", "mon"])).toEqual(["MON", "FRI"]);
    expect(parseWorkWeekDays("MON,TUE")).toEqual(["MON", "TUE"]);
    expect(parseWorkWeekDays("")).toBeUndefined();
    expect(dutyHours("09:00", "18:00")).toBe(9);
    expect(dutyHours("22:00", "06:00")).toBe(8);
  });

  it("picks the country's row by id first, then by ISO code, ignoring deleted / inactive rows", () => {
    const rows = [
      { country_id: "a", country_code: "AE", is_active: false },
      { country_id: "b", country_code: "AE", annual_leave_days: 30 },
      { country_id: "c", country_code: "PK", deleted_at: "2026-01-01" },
    ];
    expect(pickCountryRulesRow(rows, "b", "AE")?.country_id).toBe("b");
    expect(pickCountryRulesRow(rows, "zzz", "AE")?.country_id).toBe("b");
    expect(pickCountryRulesRow(rows, "c", "PK")).toBeNull();
  });
});

describe("employee core fields (migration 20261299)", () => {
  it("normalises working days and leave, rejecting out-of-range values", () => {
    expect(normalizeEmployeeCore({ workingDays: ["FRI", "MON"], annualLeaveDays: "30", sickLeaveDays: 400 })).toEqual({
      workingDays: "MON,FRI",
      annualLeaveDays: 30,
      sickLeaveDays: null,
    });
    expect(normalizeEmployeeCore({})).toEqual({ workingDays: null, annualLeaveDays: null, sickLeaveDays: null });
  });
});

const valid = (): EmployeeFormValues => ({
  ...EMPTY_EMPLOYEE_FORM,
  personMasterId: "p1",
  countryId: "c1",
  countryBranchId: "b1",
  basicSalary: "5000",
  salaryCurrency: "AED",
  salaryExpenseAccountId: "l-exp",
  employeePayableAccountId: "l-emp",
  annualLeaveDays: "30",
  sickLeaveDays: "15",
  joiningDate: "2026-12-28",
  dutyStartTime: "09:00",
  dutyEndTime: "18:00",
  workingDays: ["MON", "TUE", "WED", "THU", "FRI"],
});

describe("simple employee form — validation + payload", () => {
  it("a complete form is valid", () => {
    expect(validateEmployeeForm(valid())).toEqual([]);
  });

  it("flags every missing required field", () => {
    const errs = validateEmployeeForm({ ...EMPTY_EMPLOYEE_FORM });
    expect(errs).toEqual(expect.arrayContaining([
      "err_person", "err_country", "err_branch", "err_salary", "err_currency",
      "err_expense_account", "err_employee_account", "err_leave", "err_start_date", "err_duty_time", "err_working_days",
    ]));
  });

  it("rejects the same ledger for expense and employee, bad times and negative salary", () => {
    expect(validateEmployeeForm({ ...valid(), employeePayableAccountId: "l-exp" })).toContain("err_employee_account");
    expect(validateEmployeeForm({ ...valid(), dutyEndTime: "09:00" })).toContain("err_duty_time");
    expect(validateEmployeeForm({ ...valid(), basicSalary: "-1" })).toContain("err_salary");
    expect(validateEmployeeForm({ ...valid(), annualLeaveDays: "400" })).toContain("err_leave");
    expect(validateEmployeeForm({ ...valid(), countryBranchId: "", cityBranchId: "cb1" })).toEqual([]);
  });

  it("builds the existing API payload with both accounts, duty and the per-country fields", () => {
    const p = toEmployeePayload(valid());
    expect(p.salaryExpenseAccountId).toBe("l-exp");
    expect(p.employeePayableAccountId).toBe("l-emp");
    expect(p.basicSalary).toBe(5000);
    expect(p.monthlySalary).toBe(5000);
    expect(p.salaryCurrency).toBe("AED");
    expect(p.workingDays).toEqual(["MON", "TUE", "WED", "THU", "FRI"]);
    expect(p.weeklyOffDay).toBe("SAT,SUN");
    expect(p.annualLeaveDays).toBe(30);
  });
});

describe("role scoping of the placement", () => {
  const base = { lockedCountryId: "c1", lockedCountryBranchId: "b1", lockedCityBranchId: "cb1" };
  it("Super Admin chooses any country and branch", () => {
    const l = placementLock({ ...base, isSuperAdmin: true, mode: "super_admin" });
    expect(l).toMatchObject({ level: "super", countryLocked: false, branchLocked: false, countryId: "" });
  });
  it("Country Admin is locked to the own country, branch free", () => {
    const l = placementLock({ ...base, isSuperAdmin: false, mode: "country" });
    expect(l).toMatchObject({ level: "country", countryLocked: true, branchLocked: false, countryId: "c1", countryBranchId: "" });
  });
  it("branch users are locked to the own country and branch", () => {
    const l = placementLock({ ...base, isSuperAdmin: false, mode: "city_branch" });
    expect(l).toMatchObject({ level: "branch", countryLocked: true, branchLocked: true, countryId: "c1", countryBranchId: "b1", cityBranchId: "cb1" });
  });
});

const apiRow = (o: Record<string, unknown>) => ({
  id: "e1", employee_code: "EMP-0001", status: "Active", basic_salary: 5000, salary_currency: "aed",
  country_id: "c1", country: { id: "c1", name: "United Arab Emirates", iso2: "AE" },
  country_branch: { id: "b1", name: "Dubai Main", code: "DXB" }, country_branch_id: "b1",
  person: { id: "p1", customer_name: "Ali Khan", mobile: "+971500000000" }, person_master_id: "p1",
  working_days: "MON,TUE,WED,THU,FRI", annual_leave_days: "30", sick_leave_days: 15,
  duty_start_time: "09:00:00", duty_end_time: "18:00", joining_date: "2026-12-01",
  salary_expense_account_id: "l1", employee_payable_account_id: "l2",
  ...o,
});

describe("Employees Directory — rows, cards and prints", () => {
  const rows = [
    mapEmployeeRow(apiRow({})),
    mapEmployeeRow(apiRow({ id: "e2", employee_code: "EMP-0002", basic_salary: 120000, salary_currency: "PKR", country: { id: "c2", name: "Pakistan" }, country_id: "c2", country_branch: { id: "b2", name: "Karachi" }, employee_payable_account_id: null })),
    mapEmployeeRow(apiRow({ id: "e3", employee_code: "EMP-0003", status: "Inactive" })),
  ];

  it("maps the API row", () => {
    const r = rows[0];
    expect(r).toMatchObject({ name: "Ali Khan", currency: "AED", dutyFrom: "09:00", annualLeaveDays: 30, branchName: "Dubai Main", branchCode: "DXB" });
    expect(r.workingDays).toHaveLength(5);
    expect(formFromRow(r)).toMatchObject({ personMasterId: "p1", countryBranchId: "b1", basicSalary: "5000", salaryExpenseAccountId: "l1" });
  });

  it("cards: per country for Super Admin, per branch below; salary per currency never mixed; active vs inactive", () => {
    const sup = summarizeEmployees(rows, "super");
    expect(sup.groups).toEqual([["United Arab Emirates", 2], ["Pakistan", 1]]);
    expect(sup.salaryByCurrency).toEqual([["AED", 5000], ["PKR", 120000]]);
    expect(sup).toMatchObject({ total: 3, active: 2, inactive: 1, missingAccounts: 1 });
    expect(summarizeEmployees(rows, "country").groups[0]).toEqual(["Dubai Main", 2]);
  });

  it("prints: directory landscape and profile portrait, RTL in Urdu, with full grid table", () => {
    const t = (_k: string, fb: string) => fb;
    const list = buildDirectoryPrintInput(t, "ur", rows, summarizeEmployees(rows, "super"), "Super Admin");
    expect(list.orientation).toBe("landscape");
    const html = buildUniversalPrintHtml(list);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("EMP-0002");
    const prof = buildProfilePrintInput(t, "en", rows[0], { expense: "SAL-1 — Salary Expense", employee: "EMP-1 — Ali" });
    expect(prof.orientation).toBe("portrait");
    expect(buildUniversalPrintHtml(prof)).toContain("SAL-1");
    expect(directoryCsv(t, rows).startsWith("\uFEFF")).toBe(true);
  });
});
