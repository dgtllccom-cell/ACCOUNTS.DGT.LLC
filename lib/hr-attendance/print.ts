/**
 * A4 print documents for Attendance & Leave and Performance & Appraisal — opened in the shared print preview
 * (components/ui/pdf-preview-modal.tsx, which adds lib/reports/slim-print-css.ts). Every label goes through the central
 * dictionary (lib/i18n/ui.ts) in the document's own language; RTL for UR / AR / FA / PS. Data (names, codes, dates,
 * numbers) is never translated.
 *
 *  - buildMonthlyAttendanceSheet → A4 landscape, one row per employee, one column per day (P / L / A / LV / O / H) + totals;
 *  - buildLeaveSlip              → A4 portrait leave application / approval slip with the balance before and after;
 *  - buildAppraisalPrint         → A4 portrait appraisal form (goals, scores, comments, signatures).
 */
import { t } from "@/lib/i18n/ui";
import { isRtlLang, SLIM_PRINT_FONT, SLIM_PRINT_RTL_FONT } from "@/lib/reports/slim-print-css";
import { dayCode, dayName, eachDate, onApprovedLeave, workWeek, isWorkingDay, expectedDuty, type DayCode, type DutyEmployee, type LeaveRequestLike } from "@/lib/hr-attendance/rules";
import type { HrCountryRules } from "@/lib/hr-attendance/country-rules-adapter";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const n2 = (v: unknown) => (v == null || v === "" ? "—" : String(Math.round(Number(v) * 100) / 100));

function shell(lang: string, title: string, orientation: "portrait" | "landscape", body: string, extraCss = ""): string {
  const rtl = isRtlLang(lang);
  return `<!doctype html><html lang="${esc(lang)}" dir="${rtl ? "rtl" : "ltr"}"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
@page { size: A4 ${orientation}; margin: 8mm 8mm 11mm 8mm; }
* { box-sizing: border-box; }
body { margin: 0; font-family: ${rtl ? SLIM_PRINT_RTL_FONT : SLIM_PRINT_FONT}; color: #0f172a; font-size: 9pt; }
.doc { width: 100%; }
.hd { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.5pt solid #1e3a8a; padding-bottom: 4pt; margin-bottom: 6pt; gap: 8pt; }
.hd h1 { margin: 0; font-size: 13pt; color: #1e3a8a; }
.hd .sub { font-size: 8.5pt; color: #334155; margin-top: 2pt; }
.hd .meta { font-size: 8pt; color: #475569; text-align: end; }
table { width: 100%; border-collapse: collapse; }
th, td { border: 0.5pt solid #7c8a9c; padding: 2pt 3pt; text-align: start; vertical-align: top; }
th { background: #eff6ff; font-weight: 700; }
.num { text-align: end; font-variant-numeric: tabular-nums; }
.c { text-align: center; }
.kv th { width: 22%; }
.sec { margin: 7pt 0 3pt; font-size: 9.5pt; font-weight: 800; color: #1e3a8a; }
.sign { display: flex; gap: 14pt; margin-top: 22pt; }
.sign div { flex: 1; border-top: 0.6pt solid #334155; padding-top: 3pt; font-size: 8pt; text-align: center; color: #334155; }
.legend { font-size: 7.5pt; color: #334155; margin-top: 4pt; }
.badge { display: inline-block; padding: 0 5pt; border: 0.5pt solid #64748b; border-radius: 6pt; font-weight: 700; }
.box { border: 0.5pt solid #7c8a9c; min-height: 34pt; padding: 3pt; white-space: pre-wrap; }
${extraCss}
</style></head><body><div class="doc">${body}</div></body></html>`;
}

function header(lang: string, title: string, sub: string, printedLabel = true) {
  const printed = new Date().toISOString().slice(0, 16).replace("T", " ");
  return `<div class="hd"><div><h1>${esc(title)}</h1><div class="sub">${esc(sub)}</div></div>${printedLabel ? `<div class="meta">${esc(t(lang, "hrm.al_printed_on", "Printed on"))}: <span dir="ltr">${esc(printed)}</span></div>` : ""}</div>`;
}

// ── monthly attendance sheet (A4 landscape) ────────────────────────────────

export type SheetEmployee = DutyEmployee & { id: string; employee_code: string; name: string; city_branch_name?: string | null; country_code?: string | null };
export type SheetAttendance = { employee_id: string; attendance_date: string; status?: string | null; late_minutes?: number | null };

export function monthlySheetRows(args: { month: string; employees: SheetEmployee[]; attendance: SheetAttendance[]; leave: LeaveRequestLike[]; rulesFor: (e: SheetEmployee) => HrCountryRules; holidays?: ReadonlySet<string> }) {
  const [y, m] = args.month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dates = eachDate(`${args.month}-01`, `${args.month}-${String(last).padStart(2, "0")}`);
  const byKey = new Map<string, SheetAttendance>();
  for (const a of args.attendance) byKey.set(`${a.employee_id}|${String(a.attendance_date).slice(0, 10)}`, a);
  const rows = args.employees.map((e) => {
    const rules = args.rulesFor(e);
    const week = workWeek(e, rules);
    const codes: DayCode[] = dates.map((d) => {
      const rec = byKey.get(`${e.id}|${d}`) ?? null;
      return dayCode(rec, { working: isWorkingDay(d, week), onLeave: onApprovedLeave(e.id, d, args.leave), holiday: args.holidays?.has(d) ?? false });
    });
    const lateMin = dates.reduce((s, d) => s + Number(byKey.get(`${e.id}|${d}`)?.late_minutes ?? 0), 0);
    const count = (c: DayCode) => codes.filter((x) => x === c).length;
    return { e, duty: expectedDuty(e, rules), codes, P: count("P"), L: count("L"), A: count("A"), LV: count("LV"), lateMin };
  });
  return { dates, rows };
}

export function buildMonthlyAttendanceSheet(args: { lang: string; month: string; scopeLabel: string; blank?: boolean } & Parameters<typeof monthlySheetRows>[0]): string {
  const { lang } = args;
  const tr = (k: string, f: string) => t(lang, `hrm.${k}`, f);
  const { dates, rows } = monthlySheetRows(args);
  const dayHead = dates.map((d) => `<th class="c d">${Number(d.slice(8, 10))}<br><span class="wd">${esc(lang === "en" ? dayName(d).slice(0, 2) : tr(`al_wd_${dayName(d).toLowerCase()}`, dayName(d)))}</span></th>`).join("");
  const body = rows.map((r, i) => `<tr>
    <td class="c">${i + 1}</td><td dir="ltr">${esc(r.e.employee_code)}</td><td>${esc(r.e.name)}</td><td>${esc(r.e.city_branch_name ?? "—")}</td>
    <td class="c" dir="ltr">${esc(r.duty.from)}–${esc(r.duty.to)}</td>
    ${r.codes.map((c) => `<td class="c d k-${c || "x"}">${args.blank ? "" : c}</td>`).join("")}
    <td class="num">${args.blank ? "" : r.P}</td><td class="num">${args.blank ? "" : r.L}</td><td class="num">${args.blank ? "" : r.A}</td><td class="num">${args.blank ? "" : r.LV}</td><td class="num">${args.blank ? "" : r.lateMin}</td>
  </tr>`).join("");
  const title = args.blank ? tr("al_sheet_template", "Monthly Attendance Sheet — Template") : tr("al_sheet_title", "Monthly Attendance Sheet");
  const html = `${header(lang, title, `${args.scopeLabel} · ${tr("al_month", "Month")}: ${args.month}`)}
  <table class="sheet"><thead><tr>
    <th class="c">#</th><th>${esc(tr("emp_code", "Employee ID"))}</th><th>${esc(tr("employee", "Employee"))}</th><th>${esc(tr("branch", "Branch"))}</th><th class="c">${esc(tr("al_duty_time", "Duty Time"))}</th>
    ${dayHead}
    <th class="c">P</th><th class="c">L</th><th class="c">A</th><th class="c">LV</th><th class="c">${esc(tr("al_late_min_short", "Late min"))}</th>
  </tr></thead><tbody>${body || `<tr><td colspan="${dates.length + 10}" class="c">${esc(tr("al_no_employees", "No employees in your scope."))}</td></tr>`}</tbody></table>
  <div class="legend">P = ${esc(tr("att_present", "Present"))} · L = ${esc(tr("att_late", "Late"))} · A = ${esc(tr("att_absent", "Absent"))} · LV = ${esc(tr("att_leave", "On leave"))} · O = ${esc(tr("al_weekly_off", "Weekly off"))} · H = ${esc(tr("al_holiday", "Holiday"))}</div>
  <div class="sign"><div>${esc(tr("al_prepared_by", "Prepared by"))}</div><div>${esc(tr("al_checked_by", "Checked by"))}</div><div>${esc(tr("al_approved_by", "Approved by"))}</div></div>`;
  return shell(lang, title, "landscape", html, `
.sheet th, .sheet td { font-size: 6.6pt; padding: 1.2pt 1.6pt; line-height: 1.15; }
.sheet th.d, .sheet td.d { width: 4.6mm; min-width: 4.6mm; padding: 1pt 0; }
.sheet .wd { font-weight: 400; color: #475569; font-size: 5.6pt; }
[dir="rtl"] .sheet th.d, [dir="rtl"] .sheet td.d { width: 5.4mm; min-width: 5.4mm; }
[dir="rtl"] .sheet .wd { font-size: 4.6pt; line-height: 1.05; display: inline-block; }
.k-A { background: #fee2e2; font-weight: 700; } .k-L { background: #fef3c7; } .k-LV { background: #dbeafe; } .k-O, .k-H { background: #f1f5f9; color: #64748b; }`);
}

// ── leave application / approval slip (A4 portrait) ────────────────────────

export type LeaveSlipInput = {
  lang: string;
  request: { id?: string; leave_type: string; from_date: string; to_date: string; days: number | string | null; reason?: string | null; status?: string | null; created_at?: string | null; approver_name?: string | null };
  employee: { employee_code: string; name: string; department?: string | null; designation?: string | null; city_branch_name?: string | null; country_name?: string | null };
  duty: { from: string; to: string };
  balance: { entitlement: number; used: number; remaining: number };
  statusLabel: string;
  leaveTypeLabel: string;
};

export function buildLeaveSlip(x: LeaveSlipInput): string {
  const { lang } = x;
  const tr = (k: string, f: string) => t(lang, `hrm.${k}`, f);
  const days = Number(x.request.days || 0);
  const approved = /approved|applied/i.test(String(x.request.status ?? ""));
  const usedBefore = approved ? x.balance.used - days : x.balance.used;
  const after = approved ? x.balance.remaining : x.balance.remaining - days;
  const title = tr("al_slip_title", "Leave Application / Approval Slip");
  const html = `${header(lang, title, `${x.employee.name} · ${x.employee.employee_code}`)}
  <div class="sec">${esc(tr("al_slip_employee", "Employee"))}</div>
  <table class="kv"><tbody>
    <tr><th>${esc(tr("employee", "Employee"))}</th><td>${esc(x.employee.name)}</td><th>${esc(tr("emp_code", "Employee ID"))}</th><td dir="ltr">${esc(x.employee.employee_code)}</td></tr>
    <tr><th>${esc(tr("department", "Department"))}</th><td>${esc(x.employee.department ?? "—")}</td><th>${esc(tr("al_designation", "Designation"))}</th><td>${esc(x.employee.designation ?? "—")}</td></tr>
    <tr><th>${esc(tr("al_country", "Country"))}</th><td>${esc(x.employee.country_name ?? "—")}</td><th>${esc(tr("branch", "Branch"))}</th><td>${esc(x.employee.city_branch_name ?? "—")}</td></tr>
    <tr><th>${esc(tr("al_duty_time", "Duty Time"))}</th><td dir="ltr">${esc(x.duty.from)} – ${esc(x.duty.to)}</td><th>${esc(tr("al_applied_on", "Applied on"))}</th><td dir="ltr">${esc(String(x.request.created_at ?? "").slice(0, 10) || "—")}</td></tr>
  </tbody></table>
  <div class="sec">${esc(tr("al_slip_leave", "Leave requested"))}</div>
  <table class="kv"><tbody>
    <tr><th>${esc(tr("al_leave_type", "Leave Type"))}</th><td>${esc(x.leaveTypeLabel)}</td><th>${esc(tr("status_label", "Status"))}</th><td><span class="badge">${esc(x.statusLabel)}</span></td></tr>
    <tr><th>${esc(tr("al_from", "From"))}</th><td dir="ltr">${esc(x.request.from_date.slice(0, 10))}</td><th>${esc(tr("al_to", "To"))}</th><td dir="ltr">${esc(String(x.request.to_date).slice(0, 10))}</td></tr>
    <tr><th>${esc(tr("al_days", "Days"))}</th><td>${n2(days)} <small>(${esc(tr("al_working_days_note", "working days by the country / employee work week"))})</small></td><th>${esc(tr("al_approved_by", "Approved by"))}</th><td>${esc(x.request.approver_name ?? "—")}</td></tr>
  </tbody></table>
  <div class="sec">${esc(tr("reason", "Reason"))}</div>
  <div class="box">${esc(x.request.reason ?? "")}</div>
  <div class="sec">${esc(tr("al_balance", "Leave balance"))}</div>
  <table><thead><tr><th>${esc(tr("al_entitlement", "Entitlement"))}</th><th>${esc(tr("al_used_before", "Used before"))}</th><th>${esc(tr("al_this_request", "This request"))}</th><th>${esc(tr("al_remaining_after", "Remaining after"))}</th></tr></thead>
  <tbody><tr><td class="num">${n2(x.balance.entitlement)}</td><td class="num">${n2(usedBefore)}</td><td class="num">${n2(days)}</td><td class="num">${n2(after)}</td></tr></tbody></table>
  <div class="sign"><div>${esc(tr("al_sign_employee", "Employee signature"))}</div><div>${esc(tr("al_sign_manager", "Manager / Branch Admin"))}</div><div>${esc(tr("al_sign_hr", "HR / Country Admin"))}</div></div>`;
  return shell(lang, title, "portrait", html);
}

// ── appraisal form (A4 portrait) ────────────────────────────────────────────

export type AppraisalPrintInput = {
  lang: string;
  appraisal: { appraisal_no: string; period_label: string; period_start?: string | null; period_end?: string | null; status: string; overall_rating?: number | string | null; rating_band?: string | null; manager_comments?: string | null; strengths?: string | null; improvement_plan?: string | null; improvement_due?: string | null; employee_comments?: string | null };
  employee: { name?: string | null; employee_code?: string | null; designation?: string | null; department?: string | null; city_branch_name?: string | null; reviewer_name?: string | null };
  goals: Array<{ title: string; kpi_type?: string | null; target?: number | string | null; actual?: number | string | null; unit?: string | null; weight?: number | string | null; score?: number | string | null; comments?: string | null }>;
  statusLabel: string;
  bandLabel: string;
  kpiLabel: (k: string) => string;
};

export function buildAppraisalPrint(x: AppraisalPrintInput): string {
  const { lang } = x;
  const tr = (k: string, f: string) => t(lang, `perf.${k}`, f);
  const a = x.appraisal;
  const title = tr("print_title", "Employee Performance Appraisal");
  const rating = a.overall_rating != null && a.overall_rating !== "" ? Number(a.overall_rating).toFixed(2) : "—";
  const goals = x.goals.map((g, i) => `<tr><td class="c">${i + 1}</td><td>${esc(g.title)}</td><td>${esc(x.kpiLabel(String(g.kpi_type ?? "manual")))}</td><td class="num">${esc(g.target ?? "—")}</td><td class="num">${esc(g.actual ?? "—")}${g.unit ? ` ${esc(g.unit)}` : ""}</td><td class="num">${esc(g.weight ?? 0)}</td><td class="num">${esc(g.score ?? "—")}</td><td>${esc(g.comments ?? "")}</td></tr>`).join("");
  const html = `${header(lang, title, `${a.appraisal_no} · ${a.period_label}`)}
  <table class="kv"><tbody>
    <tr><th>${esc(tr("employee", "Employee"))}</th><td>${esc(x.employee.name ?? "—")} <span dir="ltr">(${esc(x.employee.employee_code ?? "")})</span></td><th>${esc(tr("no", "Appraisal No."))}</th><td dir="ltr">${esc(a.appraisal_no)}</td></tr>
    <tr><th>${esc(tr("department", "Department"))}</th><td>${esc([x.employee.designation, x.employee.department].filter(Boolean).join(" · ") || "—")}</td><th>${esc(tr("branch", "Branch"))}</th><td>${esc(x.employee.city_branch_name ?? "—")}</td></tr>
    <tr><th>${esc(tr("period", "Period"))}</th><td dir="ltr">${esc(a.period_label)}${a.period_start ? ` (${esc(String(a.period_start).slice(0, 10))} – ${esc(String(a.period_end ?? "").slice(0, 10))})` : ""}</td><th>${esc(tr("reviewer", "Reviewer"))}</th><td>${esc(x.employee.reviewer_name ?? "—")}</td></tr>
    <tr><th>${esc(tr("rating", "Rating"))}</th><td><b>${esc(rating)}</b> · ${esc(x.bandLabel)}</td><th>${esc(tr("status", "Status"))}</th><td><span class="badge">${esc(x.statusLabel)}</span></td></tr>
  </tbody></table>
  <div class="sec">${esc(tr("goals_title", "Goals & KPIs"))}</div>
  <table><thead><tr><th class="c">#</th><th>${esc(tr("goal", "Goal / KPI"))}</th><th>${esc(tr("kpi_type", "Measure"))}</th><th class="num">${esc(tr("target", "Target"))}</th><th class="num">${esc(tr("actual", "Actual"))}</th><th class="num">${esc(tr("weight", "Weight %"))}</th><th class="num">${esc(tr("score", "Score (1–5)"))}</th><th>${esc(tr("comments", "Comments"))}</th></tr></thead>
  <tbody>${goals || `<tr><td colspan="8" class="c">${esc(tr("no_goals", "No goals yet — add the goals agreed for this period."))}</td></tr>`}</tbody></table>
  <div class="sec">${esc(tr("manager_comments", "Manager review comments"))}</div><div class="box">${esc(a.manager_comments ?? "")}</div>
  <div class="sec">${esc(tr("strengths", "Strengths"))}</div><div class="box">${esc(a.strengths ?? "")}</div>
  <div class="sec">${esc(tr("improvement_plan", "Improvement plan"))}${a.improvement_due ? ` — <span dir="ltr">${esc(String(a.improvement_due).slice(0, 10))}</span>` : ""}</div><div class="box">${esc(a.improvement_plan ?? "")}</div>
  <div class="sec">${esc(tr("employee_comments", "Employee comments"))}</div><div class="box">${esc(a.employee_comments ?? "")}</div>
  <div class="sign"><div>${esc(tr("sign_employee", "Employee"))}</div><div>${esc(tr("reviewer", "Reviewer"))}</div><div>${esc(tr("sign_hr", "HR"))}</div></div>`;
  return shell(lang, title, "portrait", html);
}

export type AppraisalRegisterRow = { appraisal_no: string; employee_name: string; employee_code: string; city_branch_name?: string | null; country_name?: string | null; period_label: string; reviewer_name?: string | null; goal_count?: number; overall_rating?: number | string | null; rating_band?: string | null; status: string };

/** A4 register of appraisals (portrait; 9 columns fit). */
export function buildAppraisalRegisterPrint(args: { lang: string; scopeLabel: string; rows: AppraisalRegisterRow[]; statusLabel: (s: string) => string; bandLabel: (b: string | null) => string }): string {
  const { lang } = args;
  const tr = (k: string, f: string) => t(lang, `perf.${k}`, f);
  const title = tr("register_title", "Performance Appraisal Register");
  const body = args.rows.map((r, i) => `<tr><td class="c">${i + 1}</td><td dir="ltr">${esc(r.appraisal_no)}</td><td>${esc(r.employee_name)}<br><small dir="ltr">${esc(r.employee_code)}</small></td><td>${esc(r.city_branch_name ?? "—")}<br><small>${esc(r.country_name ?? "")}</small></td><td dir="ltr">${esc(r.period_label)}</td><td>${esc(r.reviewer_name ?? "—")}</td><td class="num">${esc(r.goal_count ?? 0)}</td><td class="num">${r.overall_rating != null ? Number(r.overall_rating).toFixed(2) : "—"}</td><td>${esc(args.bandLabel(r.rating_band ?? null))}</td><td>${esc(args.statusLabel(r.status))}</td></tr>`).join("");
  const html = `${header(lang, title, args.scopeLabel)}
  <table><thead><tr><th class="c">#</th><th>${esc(tr("no", "Appraisal No."))}</th><th>${esc(tr("employee", "Employee"))}</th><th>${esc(tr("branch", "Branch"))}</th><th>${esc(tr("period", "Period"))}</th><th>${esc(tr("reviewer", "Reviewer"))}</th><th class="num">${esc(tr("goals", "Goals"))}</th><th class="num">${esc(tr("score_short", "Score"))}</th><th>${esc(tr("band", "Band"))}</th><th>${esc(tr("status", "Status"))}</th></tr></thead>
  <tbody>${body || `<tr><td colspan="10" class="c">${esc(tr("empty", "No appraisals yet."))}</td></tr>`}</tbody></table>`;
  return shell(lang, title, "landscape", html);
}

/** Generic A4 register (attendance register, leave register, balances) — labels already translated by the caller. */
export function buildRegisterPrint(args: { lang: string; title: string; scopeLabel: string; orientation?: "portrait" | "landscape"; columns: Array<{ label: string; num?: boolean; ltr?: boolean }>; rows: Array<Array<string | number | null | undefined>>; emptyLabel: string }): string {
  const head = args.columns.map((c) => `<th${c.num ? ' class="num"' : ""}>${esc(c.label)}</th>`).join("");
  const body = args.rows.map((r, i) => `<tr><td class="c">${i + 1}</td>${r.map((v, j) => `<td${args.columns[j]?.num ? ' class="num"' : ""}${args.columns[j]?.ltr ? ' dir="ltr"' : ""}>${esc(v ?? "—")}</td>`).join("")}</tr>`).join("");
  const html = `${header(args.lang, args.title, args.scopeLabel)}<table><thead><tr><th class="c">#</th>${head}</tr></thead><tbody>${body || `<tr><td colspan="${args.columns.length + 1}" class="c">${esc(args.emptyLabel)}</td></tr>`}</tbody></table>`;
  return shell(args.lang, args.title, args.orientation ?? (args.columns.length > 8 ? "landscape" : "portrait"), html);
}
