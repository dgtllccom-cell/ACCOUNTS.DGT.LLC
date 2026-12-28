/**
 * Employee prints through the shared universal print engine (in-app print preview → Print / PDF):
 *   - Employees Directory  → A4 landscape register (full grid lines, slim fonts, fits A4 without changing scale)
 *   - Employee profile     → A4 portrait single document (field / value grid)
 *   - Blank registration template → A4 portrait (the simple form's fields, empty values for hand filling)
 * Labels come from the caller (already translated); data (names, codes, amounts, dates) stays as stored. RTL follows `lang`.
 */
import { buildUniversalPrintHtml, openUniversalPrintReport, type UniversalPrintInput } from "@/lib/reports/universal-print-engine";
import type { DirectoryRow, DirectorySummary } from "@/lib/hr/employee-form-model";

export type Tx = (key: string, fallback: string) => string;

/** Keep "09:00–18:00" / "30 / 90" in reading order inside RTL prints (Unicode LTR isolate). */
const ltr = (v: string) => `\u2066${v}\u2069`;

const money = (n: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0);

export function daysText(t: Tx, days: string[]): string {
  return days.length ? days.map((d) => t(`day_${d.toLowerCase()}`, d)).join(", ") : "—";
}

export function statusText(t: Tx, status: string): string {
  return t(`st_${status.toLowerCase().replace(/\s+/g, "_")}`, status);
}

function signatures(t: Tx) {
  return [
    { title: t("sig_prepared", "Prepared by"), subtitle: t("sig_hr", "HR") },
    { title: t("sig_checked", "Checked by"), subtitle: t("sig_accounts", "Accounts") },
    { title: t("sig_approved", "Approved by"), subtitle: t("sig_manager", "Manager") },
  ];
}

export function buildDirectoryPrintInput(t: Tx, lang: string, rows: DirectoryRow[], summary: DirectorySummary, scopeText: string): UniversalPrintInput {
  return {
    moduleType: "register",
    reportType: "register",
    orientation: "landscape",
    lang,
    title: t("dir_title", "Employees Directory"),
    subtitle: scopeText,
    scope: { scopeLevel: scopeText },
    kpis: [
      { label: t("card_total", "Employees"), value: summary.total, color: "blue" },
      { label: t("active", "Active"), value: summary.active, color: "emerald" },
      { label: t("inactive", "Inactive"), value: summary.inactive, color: "red" },
      ...summary.salaryByCurrency.map(([cur, amt]) => ({ label: `${t("monthly_salary", "Monthly salary")} ${cur}`, value: money(amt), color: "purple" as const })),
    ],
    columns: [
      { key: "no", label: "#", align: "center" },
      { key: "code", label: t("col_code", "Code") },
      { key: "name", label: t("col_name", "Employee") },
      { key: "designation", label: t("designation", "Designation") },
      { key: "country", label: t("country", "Country") },
      { key: "branch", label: t("col_branch", "Branch") },
      { key: "salary", label: t("monthly_salary", "Monthly salary"), align: "right" },
      { key: "currency", label: t("currency", "Currency"), align: "center" },
      { key: "leave", label: t("col_leave", "Leave (A / S)"), align: "center" },
      { key: "duty", label: t("col_duty", "Duty"), align: "center" },
      { key: "days", label: t("working_days", "Working days") },
      { key: "start", label: t("start_date", "Working start date"), format: "date" },
      { key: "status", label: t("status", "Status"), align: "center" },
    ],
    rows: rows.map((r, i) => ({
      no: i + 1,
      code: r.code || "—",
      name: r.name || "—",
      designation: r.designation || "—",
      country: r.countryName || "—",
      branch: r.branchName || "—",
      salary: money(r.salary),
      currency: r.currency || "—",
      leave: ltr(`${r.annualLeaveDays ?? "—"} / ${r.sickLeaveDays ?? "—"}`),
      duty: r.dutyFrom && r.dutyTo ? ltr(`${r.dutyFrom}–${r.dutyTo}`) : "—",
      days: daysText(t, r.workingDays),
      start: r.joiningDate || "—",
      status: statusText(t, r.status),
    })),
    showSignatures: false,
  };
}

export function buildProfilePrintInput(t: Tx, lang: string, r: DirectoryRow, accounts: { expense: string; employee: string }): UniversalPrintInput {
  const line = (section: string, field: string, value: string) => ({ section, field, value: value || "—" });
  const secP = t("sec_person", "Employee");
  const secPl = t("sec_placement", "Placement");
  const secPay = t("sec_pay", "Pay");
  const secL = t("sec_leave", "Leave");
  const secD = t("sec_duty", "Duty");
  return {
    moduleType: "hr_payroll",
    reportType: "single_document",
    orientation: "portrait",
    lang,
    title: t("profile_title", "Employee Profile"),
    documentNo: r.code,
    partyDetails: {
      type: "employee",
      name: r.name,
      code: r.code,
      phone: r.mobile || undefined,
      email: r.email || undefined,
      departmentOrBranch: [r.department, r.branchName].filter(Boolean).join(" · ") || undefined,
      designationOrContact: r.designation || undefined,
    },
    columns: [
      { key: "section", label: t("col_section", "Section"), width: "22%" },
      { key: "field", label: t("col_field", "Field"), width: "33%" },
      { key: "value", label: t("col_value", "Value") },
    ],
    rows: [
      line(secP, t("col_code", "Code"), r.code),
      line(secP, t("col_name", "Employee"), r.name),
      line(secP, t("father_name", "Father name"), r.fatherName),
      line(secP, t("category", "Category"), r.category ? t(`cat_${r.category.toLowerCase().replace(/\s+/g, "_")}`, r.category) : ""),
      line(secP, t("designation", "Designation"), r.designation),
      line(secP, t("department", "Department"), r.department),
      line(secP, t("mobile", "Mobile"), r.mobile),
      line(secP, t("status", "Status"), statusText(t, r.status)),
      line(secPl, t("country", "Country"), r.countryName),
      line(secPl, t("col_branch", "Branch"), r.branchPath || r.branchName),
      line(secPay, t("monthly_salary", "Monthly salary"), r.salary ? ltr(`${r.currency} ${money(r.salary)}`) : ""),
      line(secPay, t("expense_account", "Salary expense account (DR)"), accounts.expense),
      line(secPay, t("employee_account", "Employee account (CR)"), accounts.employee),
      line(secL, t("annual_leave", "Annual leave (days / year)"), r.annualLeaveDays === null ? "" : String(r.annualLeaveDays)),
      line(secL, t("sick_leave", "Sick leave (days / year)"), r.sickLeaveDays === null ? "" : String(r.sickLeaveDays)),
      line(secD, t("start_date", "Working start date"), r.joiningDate),
      line(secD, t("col_duty", "Duty"), r.dutyFrom && r.dutyTo ? ltr(`${r.dutyFrom} – ${r.dutyTo}`) : ""),
      line(secD, t("working_days", "Working days"), daysText(t, r.workingDays)),
    ],
    showSignatures: true,
    signatureBlocks: signatures(t),
  };
}

export function buildTemplatePrintInput(t: Tx, lang: string): UniversalPrintInput {
  const fields: Array<[string, string]> = [
    [t("sec_person", "Employee"), t("person", "Person (Person Master)")],
    [t("sec_person", "Employee"), t("category", "Category")],
    [t("sec_person", "Employee"), t("designation", "Designation")],
    [t("sec_person", "Employee"), t("department", "Department")],
    [t("sec_placement", "Placement"), t("country", "Country")],
    [t("sec_placement", "Placement"), t("main_branch", "Main branch")],
    [t("sec_placement", "Placement"), t("city_branch", "City branch")],
    [t("sec_pay", "Pay"), t("monthly_salary", "Monthly salary")],
    [t("sec_pay", "Pay"), t("currency", "Currency")],
    [t("sec_pay", "Pay"), t("expense_account", "Salary expense account (DR)")],
    [t("sec_pay", "Pay"), t("employee_account", "Employee account (CR)")],
    [t("sec_leave", "Leave"), t("annual_leave", "Annual leave (days / year)")],
    [t("sec_leave", "Leave"), t("sick_leave", "Sick leave (days / year)")],
    [t("sec_duty", "Duty"), t("start_date", "Working start date")],
    [t("sec_duty", "Duty"), `${t("duty_from", "Duty from")} – ${t("duty_to", "Duty to")}`],
    [t("sec_duty", "Duty"), t("working_days", "Working days")],
  ];
  return {
    moduleType: "hr_payroll",
    reportType: "single_document",
    orientation: "portrait",
    lang,
    title: t("template_title", "Employee Registration Form"),
    columns: [
      { key: "section", label: t("col_section", "Section"), width: "22%" },
      { key: "field", label: t("col_field", "Field"), width: "38%" },
      { key: "value", label: t("col_value", "Value") },
    ],
    rows: fields.map(([section, field]) => ({ section, field, value: " " })),
    showSignatures: true,
    signatureBlocks: signatures(t),
  };
}

export const openEmployeePrint = (input: UniversalPrintInput) => openUniversalPrintReport(input);
export const employeePrintHtml = (input: UniversalPrintInput) => buildUniversalPrintHtml(input);

/** CSV export in the selected language (labels translated, data as stored). UTF-8 BOM for Excel. */
export function directoryCsv(t: Tx, rows: DirectoryRow[]): string {
  const head = [t("col_code", "Code"), t("col_name", "Employee"), t("designation", "Designation"), t("department", "Department"), t("country", "Country"), t("col_branch", "Branch"),
    t("monthly_salary", "Monthly salary"), t("currency", "Currency"), t("annual_leave", "Annual leave (days / year)"), t("sick_leave", "Sick leave (days / year)"),
    t("duty_from", "Duty from"), t("duty_to", "Duty to"), t("working_days", "Working days"), t("start_date", "Working start date"), t("status", "Status")];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = rows.map((r) => [r.code, r.name, r.designation, r.department, r.countryName, r.branchName, r.salary, r.currency, r.annualLeaveDays ?? "", r.sickLeaveDays ?? "",
    r.dutyFrom, r.dutyTo, daysText(t, r.workingDays), r.joiningDate, statusText(t, r.status)].map(esc).join(","));
  return "\uFEFF" + [head.map(esc).join(","), ...lines].join("\n");
}
