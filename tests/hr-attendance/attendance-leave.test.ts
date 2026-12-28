import { describe, expect, it } from "vitest";
import { DEFAULT_RULES, resolveCountryRules, rulesFromRow } from "@/lib/hr-attendance/country-rules-adapter";
import {
  dayCode, earlyLeaveMinutes, expectedDuty, lateMinutes, leaveBalance, leaveDaysCharged, leaveEntitlement, onApprovedLeave, statusFromTimes, workHours, workWeek,
} from "@/lib/hr-attendance/rules";
import { recordInSessionScope } from "@/lib/api/scope-middleware";
import { canManageAttendance } from "@/lib/hr-attendance/server";
import { buildLeaveSlip, buildMonthlyAttendanceSheet, monthlySheetRows } from "@/lib/hr-attendance/print";
import type { ErpSession } from "@/lib/auth/session";

const AE = DEFAULT_RULES.AE;
const PK = DEFAULT_RULES.PK;

describe("expected duty time — employee's own first, else his country's", () => {
  it("uses the duty time set on the employee form", () => {
    expect(expectedDuty({ duty_from: "08:30", duty_to: "17:30" }, AE)).toEqual({ from: "08:30", to: "17:30", source: "employee" });
  });
  it("reads the older duty_start_time / duty_end_time columns too", () => {
    expect(expectedDuty({ duty_start_time: "10:00:00", duty_end_time: "19:00:00" }, PK)).toEqual({ from: "10:00", to: "19:00", source: "employee" });
  });
  it("falls back to the country rule when the employee has none", () => {
    expect(expectedDuty({}, AE)).toEqual({ from: "09:00", to: "18:00", source: "country" });
    expect(expectedDuty(null, PK)).toEqual({ from: "09:00", to: "17:00", source: "country" });
  });
});

describe("late minutes against the duty time", () => {
  it("counts minutes after the duty start", () => {
    expect(lateMinutes("09:20", "09:00")).toBe(20);
    expect(lateMinutes("08:55", "09:00")).toBe(0);
    expect(lateMinutes("09:00:00", "09:00")).toBe(0);
  });
  it("respects a grace period and missing check-in", () => {
    expect(lateMinutes("09:10", "09:00", 15)).toBe(0);
    expect(lateMinutes("09:16", "09:00", 15)).toBe(16);
    expect(lateMinutes(null, "09:00")).toBeNull();
  });
  it("the same check-in is late for one employee and on time for another (own duty time)", () => {
    const own = expectedDuty({ duty_from: "10:00", duty_to: "19:00" }, AE);
    const country = expectedDuty({}, AE);
    expect(lateMinutes("09:45", own.from)).toBe(0);
    expect(lateMinutes("09:45", country.from)).toBe(45);
  });
  it("status, early leave and hours", () => {
    expect(statusFromTimes("09:05", "09:00")).toBe("Late");
    expect(statusFromTimes("08:59", "09:00")).toBe("Present");
    expect(statusFromTimes("", "09:00")).toBe("Absent");
    expect(earlyLeaveMinutes("17:30", "18:00")).toBe(30);
    expect(workHours("09:00", "17:30")).toBe(8.5);
    expect(workHours("22:00", "06:00")).toBe(8);
  });
});

describe("country work week and leave days charged", () => {
  it("UAE (Mon–Fri) skips Sat + Sun; Pakistan (Mon–Sat) only Sun", () => {
    // 2026-12-26 Sat … 2027-01-01 Fri
    expect(leaveDaysCharged("2026-12-26", "2027-01-01", workWeek({}, AE))).toBe(5);
    expect(leaveDaysCharged("2026-12-26", "2027-01-01", workWeek({}, PK))).toBe(6);
  });
  it("employee's weekly off day and holidays are not charged", () => {
    const week = workWeek({ weekly_off_day: "Friday" }, AE);
    expect(week).toEqual(["Mon", "Tue", "Wed", "Thu"]);
    expect(leaveDaysCharged("2026-12-28", "2027-01-01", workWeek({}, AE), new Set(["2027-01-01"]))).toBe(4);
  });
  it("employee's own working days override the country's", () => {
    expect(workWeek({ working_days: "Sun,Mon,Tue,Wed,Thu" }, AE)).toEqual(["Sun", "Mon", "Tue", "Wed", "Thu"]);
  });
  it("bad range charges nothing", () => {
    expect(leaveDaysCharged("2026-12-30", "2026-12-28", AE.workWeekDays)).toBe(0);
  });
});

describe("leave entitlement and balance", () => {
  it("annual: employee's own leave days → country default → leave type", () => {
    expect(leaveEntitlement("Annual", { leave_days: 25 }, AE, 10)).toBe(25);
    expect(leaveEntitlement("Annual", {}, AE, 10)).toBe(30);
    expect(leaveEntitlement("Annual Leave", {}, PK, 10)).toBe(14);
    expect(leaveEntitlement("Sick", {}, AE, 5)).toBe(15);
    expect(leaveEntitlement("Casual", { leave_days: 25 }, AE, 6)).toBe(6);
  });
  it("balance = entitlement − approved days in the year (pending separate)", () => {
    const requests = [
      { employee_id: "e1", leave_type: "Annual", from_date: "2026-03-01", to_date: "2026-03-05", days: 5, status: "Approved" },
      { employee_id: "e1", leave_type: "annual", from_date: "2026-07-01", to_date: "2026-07-02", days: 2, status: "Pending" },
      { employee_id: "e1", leave_type: "Annual", from_date: "2026-08-01", to_date: "2026-08-03", days: 3, status: "Rejected" },
      { employee_id: "e1", leave_type: "Annual", from_date: "2025-12-01", to_date: "2025-12-02", days: 2, status: "Approved" },
      { employee_id: "e1", leave_type: "Sick", from_date: "2026-05-01", to_date: "2026-05-01", days: 1, status: "Approved" },
      { employee_id: "e2", leave_type: "Annual", from_date: "2026-03-01", to_date: "2026-03-10", days: 8, status: "Approved" },
    ];
    expect(leaveBalance({ employeeId: "e1", leaveType: "Annual", year: 2026, entitlement: 30, requests })).toEqual({ entitlement: 30, used: 5, pending: 2, remaining: 25 });
    expect(leaveBalance({ employeeId: "e1", leaveType: "Sick", year: 2026, entitlement: 15, requests }).remaining).toBe(14);
    expect(onApprovedLeave("e1", "2026-03-03", requests)).toBe(true);
    expect(onApprovedLeave("e1", "2026-07-01", requests)).toBe(false);
  });
});

describe("country rules adapter", () => {
  it("maps an editable hr_country_rules row (snake or camel case) over the default", () => {
    const r = rulesFromRow({ country_code: "ae", work_week_days: "Mon,Tue,Wed,Thu", duty_from: "07:30:00", annual_leave_days: "28" });
    expect(r.countryCode).toBe("AE");
    expect(r.workWeekDays).toEqual(["Mon", "Tue", "Wed", "Thu"]);
    expect(r.dutyFrom).toBe("07:30");
    expect(r.dutyTo).toBe("18:00");
    expect(r.annualLeaveDays).toBe(28);
    expect(rulesFromRow({ countryCode: "SA", workWeekDays: ["Sunday", "Monday"] }).workWeekDays).toEqual(["Sun", "Mon"]);
  });
  it("table row wins, then built-in default, then neutral fallback for any of the 236 countries", () => {
    const table = { AE: { ...AE, dutyFrom: "08:00" } };
    expect(resolveCountryRules("ae", table).dutyFrom).toBe("08:00");
    expect(resolveCountryRules("PK").annualLeaveDays).toBe(14);
    const any = resolveCountryRules("KE", {}, "KES");
    expect(any.countryCode).toBe("KE");
    expect(any.currency).toBe("KES");
    expect(any.workWeekDays.length).toBeGreaterThan(0);
  });
});

describe("role scope — Super Admin all, Country Admin his country, Branch his branch", () => {
  const base = { userId: "u", roles: [], assignments: [], countryIds: [], countryBranchIds: [], cityBranchIds: [], isSuperAdmin: false, isGlobalScope: false } as unknown as ErpSession;
  const superAdmin = { ...base, isSuperAdmin: true, isGlobalScope: true, roles: ["super_admin"] } as unknown as ErpSession;
  const countryAdmin = { ...base, roles: ["country_admin"], countryIds: ["PK"] } as unknown as ErpSession;
  const branchAdmin = { ...base, roles: ["city_branch_admin"], countryIds: ["PK"], cityBranchIds: ["KHI"] } as unknown as ErpSession;
  const karachi = { country_id: "PK", city_branch_id: "KHI" };
  const lahore = { country_id: "PK", city_branch_id: "LHE" };
  const dubai = { country_id: "AE", city_branch_id: "DXB" };
  it("super admin sees every country", () => {
    expect([karachi, lahore, dubai].every((r) => recordInSessionScope(superAdmin, r))).toBe(true);
  });
  it("country admin sees only his country", () => {
    expect(recordInSessionScope(countryAdmin, karachi)).toBe(true);
    expect(recordInSessionScope(countryAdmin, lahore)).toBe(true);
    expect(recordInSessionScope(countryAdmin, dubai)).toBe(false);
  });
  it("branch admin sees only his branch", () => {
    expect(recordInSessionScope(branchAdmin, karachi)).toBe(true);
    expect(recordInSessionScope(branchAdmin, lahore)).toBe(false);
    expect(recordInSessionScope(branchAdmin, dubai)).toBe(false);
  });
  it("only super admin and admins may record attendance / approve leave", () => {
    expect(canManageAttendance(superAdmin)).toBe(true);
    expect(canManageAttendance(countryAdmin)).toBe(true);
    expect(canManageAttendance(branchAdmin)).toBe(true);
    expect(canManageAttendance({ isSuperAdmin: false, roles: ["country_user"] } as never)).toBe(false);
  });
});

describe("A4 prints", () => {
  const employees = [{ id: "e1", employee_code: "EMP-1", name: "Ali", city_branch_name: "Karachi", country_code: "PK" }];
  const attendance = [
    { employee_id: "e1", attendance_date: "2026-12-01", status: "Present", late_minutes: 0 },
    { employee_id: "e1", attendance_date: "2026-12-02", status: "Present", late_minutes: 12 },
    { employee_id: "e1", attendance_date: "2026-12-03", status: "Absent" },
  ];
  const leave = [{ employee_id: "e1", leave_type: "Annual", from_date: "2026-12-07", to_date: "2026-12-08", days: 2, status: "Approved" }];
  it("monthly sheet codes days by record, leave and the country work week", () => {
    const { dates, rows } = monthlySheetRows({ month: "2026-12", employees, attendance, leave, rulesFor: () => PK });
    expect(dates).toHaveLength(31);
    const r = rows[0];
    expect(r.codes.slice(0, 3)).toEqual(["P", "L", "A"]);
    expect(r.codes[5]).toBe("O"); // 2026-12-06 is a Sunday — off in Pakistan
    expect(r.codes[6]).toBe("LV");
    expect([r.P, r.L, r.A, r.LV, r.lateMin]).toEqual([1, 1, 1, 2, 12]);
    expect(dayCode(null, { working: true, onLeave: false })).toBe("");
  });
  it("monthly sheet is A4 landscape and RTL in Urdu", () => {
    const html = buildMonthlyAttendanceSheet({ lang: "ur", month: "2026-12", scopeLabel: "PK", employees, attendance, leave, rulesFor: () => PK });
    expect(html).toContain("size: A4 landscape");
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("EMP-1");
  });
  it("leave slip is A4 portrait with the balance after approval", () => {
    const html = buildLeaveSlip({
      lang: "en", request: { leave_type: "Annual", from_date: "2026-12-07", to_date: "2026-12-08", days: 2, status: "Approved" },
      employee: { employee_code: "EMP-1", name: "Ali" }, duty: { from: "09:00", to: "17:00" }, balance: { entitlement: 14, used: 2, remaining: 12 },
      statusLabel: "Approved", leaveTypeLabel: "Annual",
    });
    expect(html).toContain("size: A4 portrait");
    expect(html).toContain('dir="ltr"');
    expect(html).toMatch(/<td class="num">14<\/td><td class="num">0<\/td><td class="num">2<\/td><td class="num">12<\/td>/);
  });
});
