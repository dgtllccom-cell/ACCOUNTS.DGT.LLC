/**
 * Attendance & Leave — pure calculations (no DB, no React), shared by the page, the API routes, the prints and the tests.
 *
 *  - expected duty time: the employee's own duty time (set on his form) wins, else his country's rule;
 *  - late minutes: check-in after the expected duty start (no grace unless the shift gives one);
 *  - working days: the country's work week, minus the employee's own weekly off day;
 *  - leave balance: entitlement (employee's own leave days, else the country default, else the leave type) − approved days.
 */
import { normDay, WEEK_DAYS, type HrCountryRules } from "@/lib/hr-attendance/country-rules-adapter";

export type DutyEmployee = {
  duty_from?: string | null;
  duty_to?: string | null;
  duty_start_time?: string | null;
  duty_end_time?: string | null;
  working_days?: string | string[] | null;
  weekly_off_day?: string | null;
  leave_days?: number | string | null;
};

export function toMinutes(t: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h > 23 || mi > 59) return null;
  return h * 60 + mi;
}

export const hhmm = (t: string | null | undefined): string => {
  const v = toMinutes(t);
  return v == null ? "" : `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};

/** The duty time this employee is expected to keep: his own (A's duty_from/duty_to, or the older duty_start_time/duty_end_time), else his country's. */
export function expectedDuty(emp: DutyEmployee | null | undefined, rules: Pick<HrCountryRules, "dutyFrom" | "dutyTo">): { from: string; to: string; source: "employee" | "country" } {
  const from = hhmm(emp?.duty_from) || hhmm(emp?.duty_start_time);
  const to = hhmm(emp?.duty_to) || hhmm(emp?.duty_end_time);
  if (from && to) return { from, to, source: "employee" };
  return { from: from || rules.dutyFrom, to: to || rules.dutyTo, source: from || to ? "employee" : "country" };
}

/** Minutes the employee arrived after the duty start (0 when on time or early; null without a check-in). */
export function lateMinutes(checkIn: string | null | undefined, dutyFrom: string, graceMinutes = 0): number | null {
  const ci = toMinutes(checkIn);
  const df = toMinutes(dutyFrom);
  if (ci == null || df == null) return null;
  const late = ci - df;
  return late > graceMinutes ? late : 0;
}

/** Minutes the employee left before the duty end (0 when he stayed; null without a check-out). */
export function earlyLeaveMinutes(checkOut: string | null | undefined, dutyTo: string): number | null {
  const co = toMinutes(checkOut);
  const dt = toMinutes(dutyTo);
  if (co == null || dt == null) return null;
  return co < dt ? dt - co : 0;
}

/** Hours between check-in and check-out (overnight-safe), 2 decimals. */
export function workHours(checkIn: string | null | undefined, checkOut: string | null | undefined): number | null {
  const a = toMinutes(checkIn);
  const b = toMinutes(checkOut);
  if (a == null || b == null) return null;
  const d = b >= a ? b - a : b + 1440 - a;
  return Math.round((d / 60) * 100) / 100;
}

export function dutyHours(from: string, to: string): number {
  return workHours(from, to) ?? 0;
}

/** Status from the times, when the user did not choose one: present / late. */
export function statusFromTimes(checkIn: string | null | undefined, dutyFrom: string, graceMinutes = 0): "Present" | "Late" | "Absent" {
  const late = lateMinutes(checkIn, dutyFrom, graceMinutes);
  if (late == null) return "Absent";
  return late > 0 ? "Late" : "Present";
}

/** The employee's working week: his own working days if set on his form, else his country's, minus his weekly off day. */
export function workWeek(emp: DutyEmployee | null | undefined, rules: Pick<HrCountryRules, "workWeekDays">): string[] {
  let days: string[] = rules.workWeekDays;
  const own = emp?.working_days;
  if (Array.isArray(own) && own.length) days = own.map((d) => normDay(String(d))).filter(Boolean) as string[];
  else if (typeof own === "string" && own.trim()) {
    const parsed = own.split(/[,\s|;]+/).map((d) => normDay(d)).filter(Boolean) as string[];
    if (parsed.length) days = parsed;
  }
  const off = emp?.weekly_off_day ? normDay(emp.weekly_off_day) : null;
  return off ? days.filter((d) => d !== off) : days;
}

const parseDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
};
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);

export function dayName(iso: string): string {
  return WEEK_DAYS[parseDate(iso).getUTCDay()];
}

export function isWorkingDay(iso: string, week: string[], holidays: ReadonlySet<string> = new Set()): boolean {
  return week.includes(dayName(iso)) && !holidays.has(iso.slice(0, 10));
}

/** Every date from..to inclusive (max 400 days, guards bad input). */
export function eachDate(from: string, to: string): string[] {
  const out: string[] = [];
  const a = parseDate(from);
  const b = parseDate(to);
  for (let d = a, i = 0; d <= b && i < 400; d = new Date(d.getTime() + 86400000), i++) out.push(isoDate(d));
  return out;
}

/** Leave days charged for a request: the working days in the range by the employee's working week (holidays excluded). */
export function leaveDaysCharged(from: string, to: string, week: string[], holidays: ReadonlySet<string> = new Set()): number {
  if (!from || !to || to < from) return 0;
  return eachDate(from, to).filter((d) => isWorkingDay(d, week, holidays)).length;
}

export type LeaveKind = "annual" | "sick" | "other";
export function leaveKind(leaveType: string | null | undefined): LeaveKind {
  const v = String(leaveType ?? "").toLowerCase();
  if (v.includes("annual") || v === "al" || v.includes("vacation")) return "annual";
  if (v.includes("sick") || v === "sl" || v.includes("medical")) return "sick";
  return "other";
}

/**
 * Days the employee is entitled to per year for this leave type:
 *  annual → the employee's own leave days (on his form) → country annual leave days → the leave type's days;
 *  sick   → country sick leave days → leave type;
 *  other  → the leave type's own annual days (0 = unlimited / unpaid, shown as no balance).
 */
export function leaveEntitlement(leaveType: string, emp: DutyEmployee | null | undefined, rules: Pick<HrCountryRules, "annualLeaveDays" | "sickLeaveDays">, leaveTypeDays?: number | null): number {
  const kind = leaveKind(leaveType);
  const own = emp?.leave_days == null || emp.leave_days === "" ? null : Number(emp.leave_days);
  if (kind === "annual") return own != null && !Number.isNaN(own) && own > 0 ? own : rules.annualLeaveDays || Number(leaveTypeDays ?? 0);
  if (kind === "sick") return rules.sickLeaveDays || Number(leaveTypeDays ?? 0);
  return Number(leaveTypeDays ?? 0);
}

export type LeaveRequestLike = { employee_id: string; leave_type: string; from_date: string; to_date?: string | null; days: number | string | null; status: string | null };

export const isApproved = (st: string | null | undefined) => ["approved", "applied"].includes(String(st ?? "").toLowerCase());
export const isPending = (st: string | null | undefined) => ["pending", "submitted", ""].includes(String(st ?? "").toLowerCase());

const sameType = (a: string, b: string) => {
  const ka = leaveKind(a);
  return ka !== "other" ? ka === leaveKind(b) : a.trim().toLowerCase() === b.trim().toLowerCase();
};

/** Balance for one employee + leave type + year: entitlement − approved days (pending shown separately). */
export function leaveBalance(args: { employeeId: string; leaveType: string; year: number; entitlement: number; requests: LeaveRequestLike[]; excludeRequestId?: string }) {
  const inYear = args.requests.filter((r) =>
    r.employee_id === args.employeeId && sameType(r.leave_type, args.leaveType) && String(r.from_date).slice(0, 4) === String(args.year)
    && (!args.excludeRequestId || (r as { id?: string }).id !== args.excludeRequestId));
  const used = inYear.filter((r) => isApproved(r.status)).reduce((s, r) => s + Number(r.days || 0), 0);
  const pending = inYear.filter((r) => isPending(r.status)).reduce((s, r) => s + Number(r.days || 0), 0);
  return { entitlement: args.entitlement, used, pending, remaining: Math.round((args.entitlement - used) * 100) / 100 };
}

/** Attendance code for the monthly sheet. */
export type DayCode = "P" | "L" | "A" | "LV" | "O" | "H" | "";
export function dayCode(rec: { status?: string | null; late_minutes?: number | null } | null | undefined, opts: { working: boolean; onLeave: boolean; holiday?: boolean }): DayCode {
  if (rec) {
    const v = String(rec.status ?? "").toLowerCase();
    if (v.includes("absent")) return "A";
    if (v.includes("leave")) return "LV";
    if (v.includes("late") || Number(rec.late_minutes ?? 0) > 0) return "L";
    if (v) return "P";
  }
  if (opts.onLeave) return "LV";
  if (opts.holiday) return "H";
  if (!opts.working) return "O";
  return "";
}

/** Is the date inside any approved leave of the employee? */
export function onApprovedLeave(employeeId: string, iso: string, requests: LeaveRequestLike[]): boolean {
  return requests.some((r) => r.employee_id === employeeId && isApproved(r.status) && String(r.from_date).slice(0, 10) <= iso && String(r.to_date ?? r.from_date).slice(0, 10) >= iso);
}
