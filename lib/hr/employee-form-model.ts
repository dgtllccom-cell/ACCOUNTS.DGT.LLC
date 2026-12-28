/**
 * Pure model for the simple per-country employee form and the Employees Directory (no React, no DB) — unit tested.
 *
 *  - validateEmployeeForm()      which required fields are missing / wrong (returns i18n keys under `hra.err_*`)
 *  - placementLock()             what the logged-in role may choose: Super Admin any country + branch,
 *                                Country Admin own country (branch free), branch users own branch (both locked)
 *  - summarizeEmployees()        the three directory cards: per country / branch, monthly salary per currency,
 *                                active vs inactive
 *  - mapEmployeeRow()            one API row (list_employees_with_relations shape) → directory row
 */
import { WEEK_DAYS, type WeekDay, parseWorkWeekDays } from "./country-rules-defaults";

export type ScopeLevel = "super" | "country" | "branch";

export type EmployeeFormValues = {
  personMasterId: string;
  category: string;
  designation: string;
  department: string;
  countryId: string;
  countryBranchId: string;
  cityBranchId: string;
  basicSalary: string;
  salaryCurrency: string;
  salaryExpenseAccountId: string;
  employeePayableAccountId: string;
  annualLeaveDays: string;
  sickLeaveDays: string;
  joiningDate: string;
  dutyStartTime: string;
  dutyEndTime: string;
  workingDays: WeekDay[];
  status: string;
};

export const EMPTY_EMPLOYEE_FORM: EmployeeFormValues = {
  personMasterId: "",
  category: "Employee",
  designation: "",
  department: "",
  countryId: "",
  countryBranchId: "",
  cityBranchId: "",
  basicSalary: "",
  salaryCurrency: "",
  salaryExpenseAccountId: "",
  employeePayableAccountId: "",
  annualLeaveDays: "",
  sickLeaveDays: "",
  joiningDate: "",
  dutyStartTime: "",
  dutyEndTime: "",
  workingDays: [],
  status: "Active",
};

export type FormErrorKey =
  | "err_person"
  | "err_country"
  | "err_branch"
  | "err_salary"
  | "err_currency"
  | "err_expense_account"
  | "err_employee_account"
  | "err_leave"
  | "err_start_date"
  | "err_duty_time"
  | "err_working_days";

const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Required: person, country, branch (main or city), salary > 0 + currency, both ledgers, leave 0–366, start date, duty time, ≥ 1 day. */
export function validateEmployeeForm(v: EmployeeFormValues): FormErrorKey[] {
  const errs: FormErrorKey[] = [];
  if (!v.personMasterId) errs.push("err_person");
  if (!v.countryId) errs.push("err_country");
  if (!v.countryBranchId && !v.cityBranchId) errs.push("err_branch");
  const sal = Number(v.basicSalary);
  if (!v.basicSalary || !Number.isFinite(sal) || sal <= 0) errs.push("err_salary");
  if (!/^[A-Z]{3}$/.test((v.salaryCurrency || "").toUpperCase())) errs.push("err_currency");
  if (!v.salaryExpenseAccountId) errs.push("err_expense_account");
  if (!v.employeePayableAccountId) errs.push("err_employee_account");
  if (v.salaryExpenseAccountId && v.salaryExpenseAccountId === v.employeePayableAccountId) errs.push("err_employee_account");
  for (const raw of [v.annualLeaveDays, v.sickLeaveDays]) {
    const n = Number(raw);
    if (raw === "" || !Number.isFinite(n) || n < 0 || n > 366) { errs.push("err_leave"); break; }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.joiningDate)) errs.push("err_start_date");
  if (!isTime(v.dutyStartTime) || !isTime(v.dutyEndTime) || v.dutyStartTime === v.dutyEndTime) errs.push("err_duty_time");
  if (!v.workingDays.length) errs.push("err_working_days");
  return Array.from(new Set(errs));
}

/** The API payload for POST /api/erp/hr-payroll/employees (existing route) + the three per-country core fields. */
export function toEmployeePayload(v: EmployeeFormValues) {
  const sal = Number(v.basicSalary) || 0;
  return {
    personMasterId: v.personMasterId,
    category: v.category || "Employee",
    designation: v.designation.trim() || null,
    department: v.department.trim() || null,
    countryId: v.countryId || null,
    countryBranchId: v.countryBranchId || null,
    cityBranchId: v.cityBranchId || null,
    joiningDate: v.joiningDate || null,
    salaryStartDate: v.joiningDate || null,
    dutyStartTime: v.dutyStartTime || null,
    dutyEndTime: v.dutyEndTime || null,
    weeklyOffDay: WEEK_DAYS.filter((d) => !v.workingDays.includes(d)).join(",") || null,
    status: v.status || "Active",
    salaryType: "Monthly",
    basicSalary: sal,
    monthlySalary: sal,
    netSalary: sal,
    salaryCurrency: (v.salaryCurrency || "").toUpperCase(),
    salaryExpenseAccountId: v.salaryExpenseAccountId || null,
    employeePayableAccountId: v.employeePayableAccountId || null,
    workingDays: WEEK_DAYS.filter((d) => v.workingDays.includes(d)),
    annualLeaveDays: v.annualLeaveDays === "" ? null : Number(v.annualLeaveDays),
    sickLeaveDays: v.sickLeaveDays === "" ? null : Number(v.sickLeaveDays),
  };
}

export type ScopeInfo = {
  isSuperAdmin: boolean;
  mode: "super_admin" | "country" | "main_branch" | "city_branch" | "unknown";
  lockedCountryId: string | null;
  lockedCountryBranchId: string | null;
  lockedCityBranchId: string | null;
};

export function scopeLevelOf(s: Pick<ScopeInfo, "isSuperAdmin" | "mode">): ScopeLevel {
  if (s.isSuperAdmin || s.mode === "super_admin") return "super";
  if (s.mode === "country") return "country";
  return "branch";
}

/** What the placement fields allow for this role, with the values to pre-fill / lock. */
export function placementLock(s: ScopeInfo) {
  const level = scopeLevelOf(s);
  return {
    level,
    countryLocked: level !== "super" && Boolean(s.lockedCountryId),
    branchLocked: level === "branch" && Boolean(s.lockedCountryBranchId || s.lockedCityBranchId),
    countryId: level === "super" ? "" : s.lockedCountryId ?? "",
    countryBranchId: level === "branch" ? s.lockedCountryBranchId ?? "" : "",
    cityBranchId: level === "branch" ? s.lockedCityBranchId ?? "" : "",
  };
}

// ── directory rows ────────────────────────────────────────────────────────────────────────────────────

export type DirectoryRow = {
  id: string;
  code: string;
  serials: string[];
  name: string;
  fatherName: string;
  mobile: string;
  email: string;
  category: string;
  designation: string;
  department: string;
  personMasterId: string;
  countryId: string;
  countryBranchId: string;
  cityBranchId: string;
  countryName: string;
  countryCode: string;
  branchName: string;
  branchCode: string;
  branchPath: string;
  salary: number;
  currency: string;
  joiningDate: string;
  dutyFrom: string;
  dutyTo: string;
  workingDays: WeekDay[];
  annualLeaveDays: number | null;
  sickLeaveDays: number | null;
  expenseLedgerId: string;
  employeeLedgerId: string;
  status: string;
  isActive: boolean;
  createdAt: string;
  createdByCode: string;
  createdByName: string;
};

type AnyRow = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const numOrNull = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export function personName(p: AnyRow | null | undefined, fallback = ""): string {
  if (!p) return fallback;
  const full = [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
  return str(p.customer_name || full || p.company_name || fallback);
}

export function mapEmployeeRow(e: AnyRow): DirectoryRow {
  const branch = e.city_branch || e.country_branch || null;
  const status = str(e.status || (e.is_active === false ? "Inactive" : "Active"));
  return {
    id: str(e.id),
    code: str(e.employee_code),
    serials: [e.super_admin_serial, e.country_serial, e.branch_serial, e.entry_serial].map(str).filter(Boolean),
    name: personName(e.person, str(e.full_name || e.employee_code)),
    fatherName: str(e.person?.father_name),
    mobile: str(e.person?.mobile || e.person?.whatsapp),
    email: str(e.person?.email),
    category: str(e.category),
    designation: str(e.designation),
    department: str(e.department),
    personMasterId: str(e.person_master_id || e.person?.id),
    countryId: str(e.country_id || e.country?.id),
    countryBranchId: str(e.country_branch_id || e.country_branch?.id),
    cityBranchId: str(e.city_branch_id || e.city_branch?.id),
    countryName: str(e.country?.name),
    countryCode: str(e.country?.iso2 || e.country?.code),
    branchName: str(branch?.name),
    branchCode: str(branch?.code || branch?.name),
    branchPath: [e.country?.name, e.country_branch?.name, e.city_branch?.name].filter(Boolean).join(" › "),
    salary: Number(e.basic_salary || e.monthly_salary || 0) || 0,
    currency: str(e.salary_currency).toUpperCase(),
    joiningDate: str(e.joining_date).slice(0, 10),
    dutyFrom: str(e.duty_start_time).slice(0, 5),
    dutyTo: str(e.duty_end_time).slice(0, 5),
    workingDays: parseWorkWeekDays(e.working_days) ?? [],
    annualLeaveDays: numOrNull(e.annual_leave_days),
    sickLeaveDays: numOrNull(e.sick_leave_days),
    expenseLedgerId: str(e.salary_expense_account_id),
    employeeLedgerId: str(e.employee_payable_account_id),
    status,
    isActive: status === "Active",
    createdAt: str(e.created_at),
    createdByCode: str(e.created_by_code),
    createdByName: str(e.created_by_name),
  };
}

/** Prefill the form from a directory row (edit). */
export function formFromRow(r: DirectoryRow): EmployeeFormValues {
  return {
    personMasterId: r.personMasterId,
    category: r.category || "Employee",
    designation: r.designation,
    department: r.department,
    countryId: r.countryId,
    countryBranchId: r.countryBranchId,
    cityBranchId: r.cityBranchId,
    basicSalary: r.salary ? String(r.salary) : "",
    salaryCurrency: r.currency,
    salaryExpenseAccountId: r.expenseLedgerId,
    employeePayableAccountId: r.employeeLedgerId,
    annualLeaveDays: r.annualLeaveDays === null ? "" : String(r.annualLeaveDays),
    sickLeaveDays: r.sickLeaveDays === null ? "" : String(r.sickLeaveDays),
    joiningDate: r.joiningDate,
    dutyStartTime: r.dutyFrom,
    dutyEndTime: r.dutyTo,
    workingDays: [...r.workingDays],
    status: r.status || "Active",
  };
}

export type DirectorySummary = {
  total: number;
  active: number;
  inactive: number;
  onLeave: number;
  /** count per country (Super Admin) or per branch (Country Admin / branch) — sorted desc */
  groups: Array<[string, number]>;
  /** monthly basic salary total per currency (never mixed / converted) */
  salaryByCurrency: Array<[string, number]>;
  missingAccounts: number;
};

export function summarizeEmployees(rows: DirectoryRow[], level: ScopeLevel): DirectorySummary {
  const groups = new Map<string, number>();
  const money = new Map<string, number>();
  let active = 0;
  let onLeave = 0;
  let missingAccounts = 0;
  for (const r of rows) {
    const key = (level === "super" ? r.countryName : r.branchName) || "—";
    groups.set(key, (groups.get(key) || 0) + 1);
    if (r.isActive) {
      active += 1;
      const cur = r.currency || "—";
      money.set(cur, (money.get(cur) || 0) + r.salary);
    }
    if (r.status === "On Leave") onLeave += 1;
    if (!r.expenseLedgerId || !r.employeeLedgerId) missingAccounts += 1;
  }
  return {
    total: rows.length,
    active,
    inactive: rows.length - active,
    onLeave,
    groups: Array.from(groups.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    salaryByCurrency: Array.from(money.entries()).sort((a, b) => a[0].localeCompare(b[0])),
    missingAccounts,
  };
}
