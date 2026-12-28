/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/**
 * Attendance & Leave Management (HRM). Works for every country, not one office:
 *  - each employee's expected duty time is his own (set on his employee form), else his country's rule
 *    (editable hr_country_rules row → built-in default — lib/hr-attendance/country-rules-adapter.ts);
 *  - late minutes = check-in after that duty start; working days follow the country / employee work week;
 *  - leave balance = entitlement (employee's own leave days → country default → leave type) − approved days.
 * Role scope: Super Admin all countries, Country Admin his country, Branch his branch — enforced by the API; the
 * one role + country dropdown only narrows what the API returned. Registers show REAL records only.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarCheck, CalendarDays, Check, Ban, Clock, FileText, Loader2, Pencil, Plus, Printer, RefreshCw, Sheet, Trash2, Users, X, Fingerprint, Download,
} from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { t as tGlobal } from "@/lib/i18n/ui";
import { apiDelete, apiGet, apiPatch, apiPost } from "@/lib/api/client";
import { printStore } from "@/lib/store/print-store";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { ScopeFilter, useScopeFilter, roleLabel } from "@/components/layout/top-bar-tools";
import {
  DEMO_CARD_COLORS, DemoBar, DemoBigFigure, DemoCard, DemoCards, DemoChip, DemoListBar, DemoTablePanel, DemoTile, DemoTileRow, DemoTopBar,
  demoInput, demoListBtn, demoNewBtn,
} from "@/components/design/demo-kit";
import { rgTd, rgTh, rgNum } from "@/components/design/register-cells";
import { ErpDateRangeField } from "@/components/ui/erp-date-range-field";
import { BiometricDevicesPanel } from "@/features/hrm/components/biometric-devices-panel";
import { columnsFor, PhaseForm, setupEndpoint, type SetupTab } from "@/features/hrm/components/hr-leave-attendance-setup";
import { resolveCountryRules, type HrCountryRules } from "@/lib/hr-attendance/country-rules-adapter";
import {
  expectedDuty, hhmm, isApproved, isPending, isWorkingDay, lateMinutes, leaveBalance, leaveDaysCharged, leaveEntitlement,
  onApprovedLeave, workHours, workWeek,
} from "@/lib/hr-attendance/rules";
import { buildLeaveSlip, buildMonthlyAttendanceSheet, buildRegisterPrint } from "@/lib/hr-attendance/print";

type Row = Record<string, any>;
export type AttendanceView = "attendance" | "leave" | "balances" | "devices" | SetupTab;
type Ctx = { employees: Row[]; leaveTypes: Row[]; holidays: Row[]; rules: Record<string, HrCountryRules>; canWrite: boolean; level: "super_admin" | "country" | "branch"; year: number };

const today = () => new Date().toISOString().slice(0, 10);
const N = (v: unknown) => (v == null || v === "" ? "—" : String(Math.round(Number(v) * 100) / 100));
const MAIN_VIEWS = ["attendance", "leave", "balances"] as const;
const SETUP_VIEWS = ["leave_types", "shifts", "holidays", "corrections", "devices"] as const;
const DEFAULT_LEAVE_TYPES = ["Annual", "Sick", "Casual", "Unpaid"];

type AttStatus = "present" | "late" | "absent" | "leave" | "weekly_off" | "not_recorded" | "other";
const STATUS_TONE: Record<AttStatus, string> = {
  present: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  late: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  absent: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
  leave: "bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
  weekly_off: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
  not_recorded: "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400",
  other: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
};
const LEAVE_TONE: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300",
  approved: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  rejected: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
  cancelled: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

function normStatus(raw: string | null | undefined, late: number | null): AttStatus {
  const v = (raw ?? "").toLowerCase();
  if (!v) return "not_recorded";
  if (v.includes("absent")) return "absent";
  if (v.includes("leave")) return "leave";
  if (v.includes("late") || (late ?? 0) > 0) return "late";
  if (v.includes("present") || v.includes("wfh") || v.includes("work from home") || v.includes("half")) return "present";
  return "other";
}
const leaveStatusKey = (st: string | null | undefined) => {
  const v = String(st ?? "").toLowerCase();
  if (isApproved(v)) return "approved";
  if (v.includes("reject")) return "rejected";
  if (v.includes("cancel")) return "cancelled";
  return "pending";
};

export function HrLeaveAttendanceView({ lang, initialView }: { lang?: string; initialView?: AttendanceView }) {
  const s = useErpScreen("hrm", lang);
  const [view, setView] = useState<AttendanceView>(initialView ?? "attendance");
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [attendance, setAttendance] = useState<Row[]>([]);
  const [leave, setLeave] = useState<Row[]>([]);
  const [setupRows, setSetupRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [entry, setEntry] = useState<Row | null>(null);
  const [leaveForm, setLeaveForm] = useState<Row | null>(null);
  const [setupEdit, setSetupEdit] = useState<{ row: Row | null } | null>(null);

  const year = Number((to || today()).slice(0, 4));
  const isSetup = (SETUP_VIEWS as readonly string[]).includes(view);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const c = await apiGet<Ctx>(`/api/erp/hr/attendance-leave?year=${year}`);
      setCtx(c);
      const [a, l] = await Promise.all([
        apiGet<{ attendance: Row[] }>(`/api/erp/general-office/attendance?from=${from}&to=${to}`),
        // the whole year (balances) + anything overlapping the chosen range
        apiGet<{ leave: Row[] }>(`/api/erp/general-office/leave?from=${from < `${year}-01-01` ? from : `${year}-01-01`}&to=${to > `${year}-12-31` ? to : `${year}-12-31`}`),
      ]);
      setAttendance(a.attendance ?? []);
      setLeave(l.leave ?? []);
      if (view !== "devices" && (SETUP_VIEWS as readonly string[]).includes(view)) {
        const ep = setupEndpoint(view as SetupTab);
        const r = await apiGet<{ rows: Row[] }>(view === "holidays" ? `${ep}?year=${year}` : ep);
        setSetupRows(r.rows ?? []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [from, to, year, view]);
  useEffect(() => { void load(); }, [load]);

  // ── scope: one role + country (Super Admin) / branch (Country Admin) dropdown over the employees the API returned
  const sf = useScopeFilter<Row>(ctx?.employees ?? [], (e) => e.country_name, (e) => e.city_branch_name);
  const empById = useMemo(() => new Map((ctx?.employees ?? []).map((e) => [e.id, e])), [ctx]);
  const scopedIds = useMemo(() => new Set(sf.filtered.map((e) => e.id)), [sf.filtered]);
  const rulesFor = useCallback((e: Row | undefined | null): HrCountryRules => {
    const code = String(e?.country_code ?? "").toUpperCase();
    return ctx?.rules?.[code] ?? resolveCountryRules(code);
  }, [ctx]);
  const holidaySet = useCallback((e: Row | undefined | null) => {
    const set = new Set<string>();
    for (const h of ctx?.holidays ?? []) if (!h.country_id || h.country_id === e?.country_id) set.add(String(h.holiday_date).slice(0, 10));
    return set;
  }, [ctx]);
  const scopeText = useMemo(() => {
    const base = sf.value || (sf.level === "super_admin" ? tGlobal(s.lang, "tb.scope_all_countries", "All Countries (Global)") : sf.scope.branchDisplayName || sf.scope.countryName || "");
    return `${roleLabel(s.lang, sf.scope)} · ${base}`;
  }, [sf.value, sf.level, sf.scope, s.lang]);

  const statusLabel = useCallback((st: AttStatus) => ({
    present: s.t("att_present", "Present"), late: s.t("att_late", "Late"), absent: s.t("att_absent", "Absent"), leave: s.t("att_leave", "On leave"),
    weekly_off: s.t("al_weekly_off", "Weekly off"), not_recorded: s.t("att_not_recorded", "Not recorded"), other: s.t("att_other", "Other"),
  })[st], [s]);
  const leaveStatusLabel = useCallback((st: string | null | undefined) => s.t(`al_ls_${leaveStatusKey(st)}`, leaveStatusKey(st)), [s]);
  const leaveTypeLabel = useCallback((lt: string) => {
    const k = String(lt || "").toLowerCase();
    return ["annual", "sick", "casual", "unpaid"].includes(k) ? s.t(`al_lt_${k}`, lt) : lt;
  }, [s]);
  const sourceLabel = (src: string | null | undefined) =>
    src === "device" ? s.t("src_device", "Face-ID / device") : src === "import" ? s.t("src_import", "Device log import") : src === "correction" ? s.t("src_correction", "HR correction") : src ? s.t("src_manual", "Manual") : "—";

  // ── attendance register (real records; a single day also lists every employee without a record)
  const register = useMemo(() => {
    const out: Row[] = [];
    const byKey = new Map<string, Row>();
    for (const a of attendance) byKey.set(`${a.employee_id}|${String(a.attendance_date).slice(0, 10)}`, a);
    const singleDay = from === to;
    const dates = singleDay ? [from] : [];
    const push = (e: Row, date: string, a: Row | null) => {
      const rules = rulesFor(e);
      const duty = expectedDuty(e, rules);
      const late = a ? (a.late_minutes != null ? Number(a.late_minutes) : lateMinutes(a.check_in, duty.from)) : null;
      let status: AttStatus = a ? normStatus(a.status, late) : "not_recorded";
      if (!a && onApprovedLeave(e.id, date, leave as any)) status = "leave";
      else if (!a && !isWorkingDay(date, workWeek(e, rules), holidaySet(e))) status = "weekly_off";
      out.push({
        key: `${e.id}|${date}`, id: a?.id ?? null, employee: e, date, duty, dutySource: duty.source,
        checkIn: hhmm(a?.check_in) || "—", checkOut: hhmm(a?.check_out) || "—",
        hours: a?.work_hours != null ? Number(a.work_hours) : workHours(a?.check_in, a?.check_out),
        late, status, source: a?.source ?? (a ? "manual" : null), raw: a,
      });
    };
    if (singleDay) {
      for (const e of sf.filtered) for (const d of dates) push(e, d, byKey.get(`${e.id}|${d}`) ?? null);
    } else {
      for (const a of attendance) {
        const e = empById.get(a.employee_id);
        if (e && scopedIds.has(e.id)) push(e, String(a.attendance_date).slice(0, 10), a);
      }
    }
    return out;
  }, [attendance, leave, from, to, sf.filtered, empById, scopedIds, rulesFor, holidaySet]);

  const q = search.trim().toLowerCase();
  const matchEmp = (e: Row | undefined) => !q || [e?.name, e?.employee_code, e?.department, e?.city_branch_name].some((x) => String(x ?? "").toLowerCase().includes(q));
  const registerShown = useMemo(() => register.filter((r) => matchEmp(r.employee) && (statusFilter === "all" || r.status === statusFilter)), [register, q, statusFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── leave requests overlapping the range, and balances for the year
  const leaveInRange = useMemo(() => leave.filter((l) => scopedIds.has(l.employee_id) && String(l.from_date).slice(0, 10) <= to && String(l.to_date ?? l.from_date).slice(0, 10) >= from), [leave, scopedIds, from, to]);
  const leaveShown = useMemo(() => leaveInRange.filter((l) => matchEmp(empById.get(l.employee_id)) && (statusFilter === "all" || leaveStatusKey(l.status) === statusFilter)), [leaveInRange, q, statusFilter, empById]); // eslint-disable-line react-hooks/exhaustive-deps

  const leaveTypesFor = useCallback((e: Row) => {
    const fromTable = (ctx?.leaveTypes ?? []).filter((lt) => !lt.country_id || lt.country_id === e.country_id);
    const list = fromTable.length ? fromTable.map((lt) => ({ name: String(lt.name), days: Number(lt.annual_entitlement_days ?? 0) })) : DEFAULT_LEAVE_TYPES.map((n) => ({ name: n, days: 0 }));
    return list;
  }, [ctx]);
  const balanceFor = useCallback((e: Row, type: string, excludeRequestId?: string) => {
    const lt = leaveTypesFor(e).find((x) => x.name.toLowerCase() === type.toLowerCase());
    const ent = leaveEntitlement(type, e, rulesFor(e), lt?.days ?? 0);
    return leaveBalance({ employeeId: e.id, leaveType: type, year, entitlement: ent, requests: leave as any, excludeRequestId });
  }, [leaveTypesFor, rulesFor, leave, year]);

  const balances = useMemo(() => {
    const out: Row[] = [];
    for (const e of sf.filtered) {
      if (!matchEmp(e)) continue;
      for (const lt of leaveTypesFor(e)) {
        const b = balanceFor(e, lt.name);
        if (b.entitlement <= 0 && b.used <= 0 && b.pending <= 0) continue;
        out.push({ key: `${e.id}|${lt.name}`, employee: e, type: lt.name, ...b });
      }
    }
    return out;
  }, [sf.filtered, leaveTypesFor, balanceFor, q]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── cards: this page's own figures (the "to" day + the year)
  const cards = useMemo(() => {
    const day = to;
    const dayRows = register.filter((r) => r.date === day);
    const recByEmp = new Map<string, Row>();
    for (const a of attendance) if (String(a.attendance_date).slice(0, 10) === day) recByEmp.set(a.employee_id, a);
    let present = 0, late = 0, absent = 0;
    for (const e of sf.filtered) {
      const a = recByEmp.get(e.id);
      if (!a) continue;
      const st = normStatus(a.status, a.late_minutes != null ? Number(a.late_minutes) : lateMinutes(a.check_in, expectedDuty(e, rulesFor(e)).from));
      if (st === "late") late++; else if (st === "absent") absent++; else if (st === "present") present++;
    }
    const scopedLeave = leave.filter((l) => scopedIds.has(l.employee_id));
    const onLeaveToday = sf.filtered.filter((e) => onApprovedLeave(e.id, day, scopedLeave as any)).length;
    const pending = scopedLeave.filter((l) => isPending(l.status)).length;
    const approvedDays = scopedLeave.filter((l) => isApproved(l.status) && String(l.from_date).slice(0, 4) === String(year)).reduce((x, l) => x + Number(l.days || 0), 0);
    let ent = 0, used = 0;
    for (const e of sf.filtered) { const b = balanceFor(e, "Annual"); ent += b.entitlement; used += b.used; }
    return { day, present, late, absent, notRecorded: Math.max(0, sf.filtered.length - recByEmp.size), dayRows: dayRows.length, onLeaveToday, pending, approvedDays, ent, used, employees: sf.filtered.length };
  }, [register, attendance, leave, sf.filtered, scopedIds, to, year, rulesFor, balanceFor]);

  // ── actions
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); setNotice(ok); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  const decideLeave = (l: Row, status: "Approved" | "Rejected") => run(async () => {
    await apiPatch(`/api/erp/general-office/leave/${l.id}`, { status });
    // keep the stored balance table (payroll reads it) in step — best effort, HR write roles only
    try { await apiPost("/api/erp/hr/leave-balances", { action: "recompute", year: Number(String(l.from_date).slice(0, 4)) }); } catch { /* not an HR writer: the live balance above is still correct */ }
  }, status === "Approved" ? s.t("al_done_approved", "Leave approved.") : s.t("al_done_rejected", "Leave rejected."));
  const deleteLeave = (l: Row) => {
    if (!window.confirm(s.t("confirm_delete", "Delete this record?"))) return;
    void run(() => apiDelete(`/api/erp/general-office/leave/${l.id}`), s.t("al_done_deleted", "Deleted."));
  };
  const syncBalances = (action: "initialize" | "recompute") => run(() => apiPost("/api/erp/hr/leave-balances", { action, year }), s.t("al_done_synced", "Stored balances updated."));

  // ── prints (shared print preview; language can be switched there)
  const openDoc = (title: string, build: (lang: string) => string) =>
    printStore.openPrint(build(s.lang), title, { lang: s.lang, rebuild: ({ lang: l }) => build(l), templateKey: "hr-attendance" });
  const month = from.slice(0, 7);
  const printMonthly = async (blank = false) => {
    try {
      const [y, m] = month.split("-").map(Number);
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const monthRows = blank ? [] : (await apiGet<{ attendance: Row[] }>(`/api/erp/general-office/attendance?from=${month}-01&to=${month}-${String(last).padStart(2, "0")}`)).attendance ?? [];
      const title = blank ? s.t("al_sheet_template", "Monthly Attendance Sheet — Template") : s.t("al_sheet_title", "Monthly Attendance Sheet");
      openDoc(title, (l) => buildMonthlyAttendanceSheet({
        lang: l, month, scopeLabel: scopeText, blank,
        employees: sf.filtered.filter(matchEmp) as any, attendance: monthRows as any, leave: blank ? [] : leave as any,
        rulesFor: (e) => rulesFor(e as any), holidays: new Set((ctx?.holidays ?? []).map((h) => String(h.holiday_date).slice(0, 10))),
      }));
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const printSlip = (l: Row) => {
    const e = empById.get(l.employee_id);
    if (!e) return;
    const b = balanceFor(e, l.leave_type);
    openDoc(s.t("al_slip_title", "Leave Application / Approval Slip"), (lg) => buildLeaveSlip({
      lang: lg, request: l as any, employee: e as any, duty: expectedDuty(e, rulesFor(e)), balance: b,
      statusLabel: tGlobal(lg, `hrm.al_ls_${leaveStatusKey(l.status)}`, leaveStatusKey(l.status)),
      leaveTypeLabel: ["annual", "sick", "casual", "unpaid"].includes(String(l.leave_type).toLowerCase()) ? tGlobal(lg, `hrm.al_lt_${String(l.leave_type).toLowerCase()}`, l.leave_type) : l.leave_type,
    }));
  };
  const printRegister = () => {
    const tr = (lg: string, k: string, f: string) => tGlobal(lg, `hrm.${k}`, f);
    if (view === "leave") return openDoc(s.t("al_leave_register", "Leave Register"), (lg) => buildRegisterPrint({
      lang: lg, title: tr(lg, "al_leave_register", "Leave Register"), scopeLabel: `${scopeText} · ${from} – ${to}`, emptyLabel: tr(lg, "empty", "No records found."),
      columns: [{ label: tr(lg, "emp_code", "Employee ID"), ltr: true }, { label: tr(lg, "employee", "Employee") }, { label: tr(lg, "branch", "Branch") }, { label: tr(lg, "al_leave_type", "Leave Type") }, { label: tr(lg, "al_from", "From"), ltr: true }, { label: tr(lg, "al_to", "To"), ltr: true }, { label: tr(lg, "al_days", "Days"), num: true }, { label: tr(lg, "al_remaining", "Remaining"), num: true }, { label: tr(lg, "status_label", "Status") }],
      rows: leaveShown.map((l) => { const e = empById.get(l.employee_id); return [e?.employee_code, e?.name, e?.city_branch_name, l.leave_type, String(l.from_date).slice(0, 10), String(l.to_date).slice(0, 10), N(l.days), e ? N(balanceFor(e, l.leave_type).remaining) : "—", tGlobal(lg, `hrm.al_ls_${leaveStatusKey(l.status)}`, leaveStatusKey(l.status))]; }),
    }));
    if (view === "balances") return openDoc(s.t("al_balance_register", "Leave Balances"), (lg) => buildRegisterPrint({
      lang: lg, title: tr(lg, "al_balance_register", "Leave Balances"), scopeLabel: `${scopeText} · ${year}`, emptyLabel: tr(lg, "empty", "No records found."),
      columns: [{ label: tr(lg, "emp_code", "Employee ID"), ltr: true }, { label: tr(lg, "employee", "Employee") }, { label: tr(lg, "branch", "Branch") }, { label: tr(lg, "al_country", "Country") }, { label: tr(lg, "al_leave_type", "Leave Type") }, { label: tr(lg, "al_entitlement", "Entitlement"), num: true }, { label: tr(lg, "al_used", "Used"), num: true }, { label: tr(lg, "al_pending", "Pending"), num: true }, { label: tr(lg, "al_remaining", "Remaining"), num: true }],
      rows: balances.map((b) => [b.employee.employee_code, b.employee.name, b.employee.city_branch_name, b.employee.country_name, b.type, N(b.entitlement), N(b.used), N(b.pending), N(b.remaining)]),
    }));
    return openDoc(s.t("att_register_title", "Daily Attendance Register"), (lg) => buildRegisterPrint({
      lang: lg, title: tr(lg, "att_register_title", "Daily Attendance Register"), scopeLabel: `${scopeText} · ${from === to ? from : `${from} – ${to}`}`, emptyLabel: tr(lg, "empty", "No records found."),
      columns: [{ label: tr(lg, "emp_code", "Employee ID"), ltr: true }, { label: tr(lg, "employee", "Employee") }, { label: tr(lg, "branch", "Branch") }, { label: tr(lg, "al_date", "Date"), ltr: true }, { label: tr(lg, "al_duty_time", "Duty Time"), ltr: true }, { label: tr(lg, "check_in", "Check In"), ltr: true }, { label: tr(lg, "check_out", "Check Out"), ltr: true }, { label: tr(lg, "hours", "Hours"), num: true }, { label: tr(lg, "late_min", "Late (min)"), num: true }, { label: tr(lg, "status_label", "Status") }],
      rows: registerShown.map((r) => [r.employee.employee_code, r.employee.name, r.employee.city_branch_name, r.date, `${r.duty.from}–${r.duty.to}`, r.checkIn, r.checkOut, r.hours == null ? "—" : N(r.hours), r.late == null ? "—" : r.late, tGlobal(lg, r.status === "weekly_off" ? "hrm.al_weekly_off" : `hrm.att_${r.status}`, r.status)]),
    }));
  };
  const exportCsv = () => {
    const head = [s.t("emp_code", "Employee ID"), s.t("employee", "Employee"), s.t("branch", "Branch"), s.t("al_country", "Country"), s.t("al_date", "Date"), s.t("al_duty_time", "Duty Time"), s.t("check_in", "Check In"), s.t("check_out", "Check Out"), s.t("hours", "Hours"), s.t("late_min", "Late (min)"), s.t("status_label", "Status")];
    const rows = registerShown.map((r) => [r.employee.employee_code, r.employee.name, r.employee.city_branch_name ?? "", r.employee.country_name ?? "", r.date, `${r.duty.from}-${r.duty.to}`, r.checkIn, r.checkOut, r.hours ?? "", r.late ?? "", statusLabel(r.status)]);
    const csv = [head, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `attendance-${from}-${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  useErpPageMenu([
    { key: "print", label: s.t("al_print_register", "Print register"), icon: <Printer className="h-3.5 w-3.5" />, onSelect: printRegister, hidden: isSetup },
    { key: "sheet", label: s.t("al_print_sheet", "Monthly attendance sheet (A4)"), icon: <CalendarDays className="h-3.5 w-3.5" />, onSelect: () => void printMonthly(false) },
    { key: "template", label: s.t("al_print_template", "Blank sheet template"), icon: <FileText className="h-3.5 w-3.5" />, onSelect: () => void printMonthly(true) },
    { key: "csv", label: s.t("al_export_csv", "Export CSV"), icon: <Download className="h-3.5 w-3.5" />, onSelect: exportCsv, hidden: view !== "attendance" },
    { key: "sync_init", label: s.t("bal_initialize", "Initialize Year"), icon: <Sheet className="h-3.5 w-3.5" />, onSelect: () => void syncBalances("initialize"), hidden: !ctx?.canWrite, separatorBefore: true },
    { key: "sync_re", label: s.t("bal_recompute", "Recompute"), icon: <RefreshCw className="h-3.5 w-3.5" />, onSelect: () => void syncBalances("recompute"), hidden: !ctx?.canWrite },
  ], { hideDefaults: ["print", "pdf"] });

  const statusOptions = view === "leave"
    ? (["pending", "approved", "rejected"] as const).map((k) => ({ value: k, label: s.t(`al_ls_${k}`, k) }))
    : (["present", "late", "absent", "leave", "weekly_off", "not_recorded"] as const).map((k) => ({ value: k, label: statusLabel(k) }));

  const level = ctx?.level ?? "super_admin";
  const showBranch = level !== "branch";
  const colCount = (showBranch ? 1 : 0) + 9 + (ctx?.canWrite ? 1 : 0);

  return (
    <div dir={s.dir} className="space-y-3 text-xs" data-testid="al-view">
      <DemoTopBar testId="al-top" icon={<CalendarCheck />} title={s.t("al_title", "Attendance & Leave Management")}>
        <ScopeFilter scope={sf.scope} choices={sf.choices} value={sf.value} onChange={sf.setValue} />
        <ErpDateRangeField from={from} to={to} lang={s.lang} onChange={(a, b) => { setFrom(a || today()); setTo(b || a || today()); }} className="w-full sm:w-auto" />
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={s.t("search_emp", "Search employee, code, department…")} aria-label={s.t("search_emp", "Search employee, code, department…")} data-testid="al-search" className={`${demoInput} w-full sm:w-52`} />
        {ctx?.canWrite && view === "attendance" && (
          <button type="button" data-testid="al-new-entry" onClick={() => setEntry({ employeeId: "", attendanceDate: to, checkIn: "", checkOut: "", status: "", notes: "" })} className={demoNewBtn}><Plus className="h-4 w-4" />{s.t("al_manual_entry", "Manual entry")}</button>
        )}
        {ctx?.canWrite && view === "leave" && (
          <button type="button" data-testid="al-new-leave" onClick={() => setLeaveForm({ employeeId: "", leaveType: "Annual", fromDate: to, toDate: to, reason: "" })} className={demoNewBtn}><Plus className="h-4 w-4" />{s.t("al_new_leave", "New leave request")}</button>
        )}
        {ctx?.canWrite && isSetup && view !== "devices" && (
          <button type="button" onClick={() => setSetupEdit({ row: null })} className={demoNewBtn}><Plus className="h-4 w-4" />{s.t("add", "Add")}</button>
        )}
      </DemoTopBar>

      <DemoCards>
        <DemoCard testId="al-card-day" title={s.t("al_card_day", "Attendance")} sub={<span dir="ltr">{cards.day}</span>} icon={<Clock />} color={DEMO_CARD_COLORS[0]}>
          <DemoTileRow cols={3}>
            <DemoTile testId="al-kpi-present" color="#059669" label={s.t("kpi_present", "Present")} value={cards.present} />
            <DemoTile testId="al-kpi-late" color="#d97706" label={s.t("kpi_late", "Late")} value={cards.late} />
            <DemoTile testId="al-kpi-absent" color="#e11d48" label={s.t("kpi_absent", "Absent")} value={cards.absent} />
          </DemoTileRow>
          <p className="mt-1.5 text-[11px] font-semibold text-slate-500">{s.t("kpi_not_recorded", "Not recorded")}: <b className="tabular-nums text-slate-700 dark:text-slate-200">{cards.notRecorded}</b> · {s.t("kpi_employees", "Employees")}: <b className="tabular-nums text-slate-700 dark:text-slate-200">{cards.employees}</b></p>
        </DemoCard>
        <DemoCard testId="al-card-leave" title={s.t("al_card_leave", "On leave")} sub={s.t("al_card_leave_sub", "Today · pending requests · approved days this year")} icon={<Users />} color={DEMO_CARD_COLORS[1]}>
          <DemoTileRow cols={3}>
            <DemoTile testId="al-kpi-onleave" color="#2563eb" label={s.t("al_on_leave_today", "On leave")} value={cards.onLeaveToday} />
            <DemoTile testId="al-kpi-pending" color="#d97706" label={s.t("al_ls_pending", "Pending")} value={cards.pending} onClick={() => { setView("leave"); setStatusFilter("pending"); }} />
            <DemoTile testId="al-kpi-approved-days" color="#7c3aed" label={s.t("al_approved_days", "Approved days")} value={N(cards.approvedDays)} note={String(year)} />
          </DemoTileRow>
        </DemoCard>
        <DemoCard testId="al-card-balance" title={s.t("al_card_balance", "Leave balance used")} sub={s.t("al_card_balance_sub", "Annual leave · entitlement per employee / country")} icon={<CalendarDays />} color={DEMO_CARD_COLORS[2]}>
          <DemoBigFigure testId="al-kpi-used" value={<span dir="ltr">{N(cards.used)} / {N(cards.ent)}</span>} badge={`${cards.ent ? Math.round((cards.used / cards.ent) * 100) : 0}%`} />
          <DemoBar pct={cards.ent ? (cards.used / cards.ent) * 100 : 0} a="#0891b2" b="#e2e8f0" />
          <p className="text-[11px] font-semibold text-slate-500">{s.t("al_remaining", "Remaining")}: <b className="tabular-nums text-slate-700 dark:text-slate-200">{N(cards.ent - cards.used)}</b> {s.t("al_days_word", "days")}</p>
        </DemoCard>
      </DemoCards>

      {error && <p data-testid="al-error" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p>}
      {notice && <p data-testid="al-notice" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">{notice}</p>}

      <DemoTablePanel>
        <DemoListBar
          testId="al-list-bar"
          title={view === "attendance" ? s.t("att_register_title", "Daily Attendance Register") : view === "leave" ? s.t("al_leave_register", "Leave Register") : view === "balances" ? s.t("al_balance_register", "Leave Balances") : s.t(`tab_${view}`, view)}
          count={view === "attendance" ? registerShown.length : view === "leave" ? leaveShown.length : view === "balances" ? balances.length : view === "devices" ? undefined : setupRows.length}
        >
          {MAIN_VIEWS.map((v) => (
            <DemoChip key={v} testId={`al-tab-${v}`} on={view === v} onClick={() => { setView(v); setStatusFilter("all"); }}>
              {v === "attendance" ? s.t("tab_attendance", "Attendance Register") : v === "leave" ? s.t("al_tab_leave", "Leave Requests") : s.t("al_tab_balances", "Leave Balances")}
            </DemoChip>
          ))}
          {(view === "attendance" || view === "leave") && (
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label={s.t("status_label", "Status")} data-testid="al-status" className={`${demoListBtn} bg-white/10 [&>option]:text-slate-900`}>
              <option value="all">{s.t("all_status", "All Status")}</option>
              {statusOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          )}
          <select value={isSetup ? view : ""} onChange={(e) => e.target.value && setView(e.target.value as AttendanceView)} aria-label={s.t("al_setup", "Setup")} data-testid="al-setup" className={`${demoListBtn} bg-white/10 [&>option]:text-slate-900`}>
            <option value="">{s.t("al_setup", "Setup")} ▾</option>
            {SETUP_VIEWS.map((v) => <option key={v} value={v}>{s.t(`tab_${v}`, v)}</option>)}
          </select>
        </DemoListBar>

        {view === "devices" ? (
          <div className="p-3"><BiometricDevicesPanel lang={s.lang} employees={ctx?.employees?.length ? ctx.employees : undefined} /></div>
        ) : (
          <div className="overflow-x-auto">
            {loading ? (
              <div className="py-10 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-indigo-600" /></div>
            ) : view === "attendance" ? (
              <table data-testid="al-register" className="w-full min-w-[980px] border-collapse">
                <thead><tr>
                  <th className={rgTh}>{s.t("employee", "Employee")}</th>
                  {showBranch && <th className={rgTh}>{s.t("branch", "Branch")}</th>}
                  <th className={rgTh}>{s.t("al_date", "Date")}</th>
                  <th className={rgTh}>{s.t("al_expected_duty", "Expected duty")}</th>
                  <th className={rgTh}>{s.t("check_in", "Check In")}</th>
                  <th className={rgTh}>{s.t("check_out", "Check Out")}</th>
                  <th className={`${rgTh} ${rgNum}`}>{s.t("hours", "Hours")}</th>
                  <th className={`${rgTh} ${rgNum}`}>{s.t("late_min", "Late (min)")}</th>
                  <th className={rgTh}>{s.t("status_label", "Status")}</th>
                  <th className={rgTh}>{s.t("source", "Source")}</th>
                  {ctx?.canWrite && <th className={rgTh} data-print-hide>{s.t("actions", "Actions")}</th>}
                </tr></thead>
                <tbody>
                  {registerShown.length === 0 ? (
                    <tr><td colSpan={colCount} className={`${rgTd} py-8 text-center text-slate-400`}>{ctx?.employees?.length ? s.t("empty", "No records found.") : s.t("no_employees", "No employees in your scope yet.")}</td></tr>
                  ) : registerShown.map((r) => (
                    <tr key={r.key} data-testid="al-row" data-status={r.status} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className={rgTd}><b>{r.employee.name}</b><div className="font-mono text-[10.5px] text-slate-500" dir="ltr">{r.employee.employee_code}</div></td>
                      {showBranch && <td className={rgTd} title={level === "super_admin" ? `${r.employee.country_name ?? ""}` : undefined}>{r.employee.city_branch_name ?? "—"}{level === "super_admin" && <div className="text-[10.5px] text-slate-500">{r.employee.country_name ?? ""}</div>}</td>}
                      <td className={`${rgTd} tabular-nums`} dir="ltr">{r.date}</td>
                      <td className={rgTd}><span className="tabular-nums" dir="ltr">{r.duty.from}–{r.duty.to}</span><div className="text-[10.5px] text-slate-500">{r.dutySource === "employee" ? s.t("al_duty_own", "Employee's own") : `${s.t("al_duty_country", "Country rule")} ${r.employee.country_code || ""}`}</div></td>
                      <td className={`${rgTd} tabular-nums`} dir="ltr">{r.checkIn}</td>
                      <td className={`${rgTd} tabular-nums`} dir="ltr">{r.checkOut}</td>
                      <td className={`${rgTd} ${rgNum}`}>{r.hours == null ? "—" : N(r.hours)}</td>
                      <td className={`${rgTd} ${rgNum} ${r.late ? "font-bold text-amber-700 dark:text-amber-300" : ""}`}>{r.late == null ? "—" : r.late}</td>
                      <td className={rgTd}><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${STATUS_TONE[r.status as AttStatus]}`}>{statusLabel(r.status)}</span></td>
                      <td className={rgTd}>{r.source === "device" || r.source === "import" ? <span className="inline-flex items-center gap-1 text-purple-700 dark:text-purple-300"><Fingerprint className="h-3.5 w-3.5" />{sourceLabel(r.source)}</span> : sourceLabel(r.source)}</td>
                      {ctx?.canWrite && (
                        <td className={rgTd} data-print-hide>
                          <button type="button" aria-label={s.t("edit", "Edit")} title={s.t("edit", "Edit")} onClick={() => setEntry({ id: r.id, employeeId: r.employee.id, attendanceDate: r.date, checkIn: r.checkIn === "—" ? "" : r.checkIn, checkOut: r.checkOut === "—" ? "" : r.checkOut, status: r.raw?.status ?? "", notes: r.raw?.notes ?? "" })} className="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-50 dark:border-slate-700"><Pencil className="h-3.5 w-3.5" /></button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : view === "leave" ? (
              <table data-testid="al-leave" className="w-full min-w-[980px] border-collapse">
                <thead><tr>
                  <th className={rgTh}>{s.t("employee", "Employee")}</th>
                  {showBranch && <th className={rgTh}>{s.t("branch", "Branch")}</th>}
                  <th className={rgTh}>{s.t("al_leave_type", "Leave Type")}</th>
                  <th className={rgTh}>{s.t("al_from", "From")}</th>
                  <th className={rgTh}>{s.t("al_to", "To")}</th>
                  <th className={`${rgTh} ${rgNum}`}>{s.t("al_days", "Days")}</th>
                  <th className={`${rgTh} ${rgNum}`}>{s.t("al_remaining", "Remaining")}</th>
                  <th className={rgTh}>{s.t("reason", "Reason")}</th>
                  <th className={rgTh}>{s.t("status_label", "Status")}</th>
                  <th className={rgTh} data-print-hide>{s.t("actions", "Actions")}</th>
                </tr></thead>
                <tbody>
                  {leaveShown.length === 0 ? (
                    <tr><td colSpan={showBranch ? 10 : 9} className={`${rgTd} py-8 text-center text-slate-400`}>{s.t("empty", "No records found.")}</td></tr>
                  ) : leaveShown.map((l) => {
                    const e = empById.get(l.employee_id);
                    const b = e ? balanceFor(e, l.leave_type) : null;
                    const st = leaveStatusKey(l.status);
                    return (
                      <tr key={l.id} data-testid="al-leave-row" data-status={st}>
                        <td className={rgTd}><b>{e?.name ?? l.employee_name}</b><div className="font-mono text-[10.5px] text-slate-500" dir="ltr">{e?.employee_code ?? l.employee_code}</div></td>
                        {showBranch && <td className={rgTd}>{e?.city_branch_name ?? "—"}{level === "super_admin" && <div className="text-[10.5px] text-slate-500">{e?.country_name ?? ""}</div>}</td>}
                        <td className={rgTd}>{leaveTypeLabel(l.leave_type)}</td>
                        <td className={`${rgTd} tabular-nums`} dir="ltr">{String(l.from_date).slice(0, 10)}</td>
                        <td className={`${rgTd} tabular-nums`} dir="ltr">{String(l.to_date).slice(0, 10)}</td>
                        <td className={`${rgTd} ${rgNum}`}>{N(l.days)}</td>
                        <td className={`${rgTd} ${rgNum} ${b && b.entitlement > 0 && b.remaining < 0 ? "font-bold text-rose-600" : ""}`}>{b && b.entitlement > 0 ? N(b.remaining) : "—"}</td>
                        <td className={rgTd}>{l.reason ?? "—"}</td>
                        <td className={rgTd}><span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold ${LEAVE_TONE[st]}`}>{leaveStatusLabel(l.status)}</span></td>
                        <td className={rgTd} data-print-hide>
                          <div className="flex flex-wrap gap-1">
                            {ctx?.canWrite && st === "pending" && (
                              <>
                                <button type="button" data-testid="al-approve" disabled={busy} onClick={() => void decideLeave(l, "Approved")} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white disabled:opacity-50"><Check className="h-3 w-3" />{s.t("approve", "Approve")}</button>
                                <button type="button" data-testid="al-reject" disabled={busy} onClick={() => void decideLeave(l, "Rejected")} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2 py-1 text-[11px] font-bold text-rose-600 disabled:opacity-50 dark:border-rose-900"><Ban className="h-3 w-3" />{s.t("reject", "Reject")}</button>
                              </>
                            )}
                            <button type="button" data-testid="al-slip" onClick={() => printSlip(l)} title={s.t("al_print_slip", "Print slip")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"><Printer className="h-3 w-3" />{s.t("al_print_slip", "Print slip")}</button>
                            {ctx?.canWrite && st === "pending" && (
                              <button type="button" aria-label={s.t("delete", "Delete")} onClick={() => deleteLeave(l)} className="rounded-lg border border-slate-200 p-1 text-rose-500 hover:bg-rose-50 dark:border-slate-700"><Trash2 className="h-3.5 w-3.5" /></button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : view === "balances" ? (
              <table data-testid="al-balances" className="w-full min-w-[860px] border-collapse">
                <thead><tr>
                  <th className={rgTh}>{s.t("employee", "Employee")}</th>
                  {showBranch && <th className={rgTh}>{s.t("branch", "Branch")}</th>}
                  <th className={rgTh}>{s.t("al_leave_type", "Leave Type")}</th>
                  <th className={`${rgTh} ${rgNum}`}>{s.t("al_entitlement", "Entitlement")}</th>
                  <th className={`${rgTh} ${rgNum}`}>{s.t("al_used", "Used")}</th>
                  <th className={`${rgTh} ${rgNum}`}>{s.t("al_ls_pending", "Pending")}</th>
                  <th className={`${rgTh} ${rgNum}`}>{s.t("al_remaining", "Remaining")}</th>
                </tr></thead>
                <tbody>
                  {balances.length === 0 ? (
                    <tr><td colSpan={showBranch ? 7 : 6} className={`${rgTd} py-8 text-center text-slate-400`}>{s.t("empty", "No records found.")}</td></tr>
                  ) : balances.map((b) => (
                    <tr key={b.key} data-testid="al-balance-row">
                      <td className={rgTd}><b>{b.employee.name}</b><div className="font-mono text-[10.5px] text-slate-500" dir="ltr">{b.employee.employee_code}</div></td>
                      {showBranch && <td className={rgTd}>{b.employee.city_branch_name ?? "—"}{level === "super_admin" && <div className="text-[10.5px] text-slate-500">{b.employee.country_name ?? ""}</div>}</td>}
                      <td className={rgTd}>{leaveTypeLabel(b.type)}</td>
                      <td className={`${rgTd} ${rgNum}`}>{N(b.entitlement)}</td>
                      <td className={`${rgTd} ${rgNum}`}>{N(b.used)}</td>
                      <td className={`${rgTd} ${rgNum}`}>{N(b.pending)}</td>
                      <td className={`${rgTd} ${rgNum} font-bold ${b.remaining < 0 ? "text-rose-600" : "text-emerald-700 dark:text-emerald-300"}`}>{N(b.remaining)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full min-w-[760px] border-collapse">
                <thead><tr>
                  {columnsFor(view as SetupTab, s).map((c) => <th key={c.key} className={`${rgTh} ${c.align === "right" ? rgNum : ""}`}>{c.label}</th>)}
                  {ctx?.canWrite && <th className={rgTh} data-print-hide>{s.t("actions", "Actions")}</th>}
                </tr></thead>
                <tbody>
                  {setupRows.length === 0 ? (
                    <tr><td colSpan={12} className={`${rgTd} py-8 text-center text-slate-400`}>{s.t("empty", "No records found.")}</td></tr>
                  ) : setupRows.map((r) => (
                    <tr key={r.id}>
                      {columnsFor(view as SetupTab, s).map((c) => <td key={c.key} className={`${rgTd} ${c.align === "right" ? rgNum : ""}`}>{c.render ? c.render(r, s) : (r[c.key] ?? "—")}</td>)}
                      {ctx?.canWrite && (
                        <td className={rgTd} data-print-hide>
                          <div className="flex flex-wrap gap-1">
                            {view !== "corrections" && (
                              <>
                                <button type="button" aria-label={s.t("edit", "Edit")} onClick={() => setSetupEdit({ row: r })} className="rounded-lg border border-slate-200 p-1 text-slate-500 dark:border-slate-700"><Pencil className="h-3.5 w-3.5" /></button>
                                <button type="button" aria-label={s.t("delete", "Delete")} onClick={() => { if (window.confirm(s.t("confirm_delete", "Delete this record?"))) void run(() => apiDelete(`${setupEndpoint(view as SetupTab)}/${r.id}`), s.t("al_done_deleted", "Deleted.")); }} className="rounded-lg border border-slate-200 p-1 text-rose-500 dark:border-slate-700"><Trash2 className="h-3.5 w-3.5" /></button>
                              </>
                            )}
                            {view === "corrections" && r.status === "pending" && (
                              <>
                                <button type="button" aria-label={s.t("approve", "Approve")} disabled={busy} onClick={() => void run(() => apiPatch(`/api/erp/hr/attendance-corrections/${r.id}`, { action: "approve" }), s.t("al_done_approved_corr", "Correction approved."))} className="rounded-lg bg-emerald-600 px-2 py-1 text-white disabled:opacity-50"><Check className="h-3 w-3" /></button>
                                <button type="button" aria-label={s.t("reject", "Reject")} disabled={busy} onClick={() => void run(() => apiPatch(`/api/erp/hr/attendance-corrections/${r.id}`, { action: "reject" }), s.t("al_done_rejected_corr", "Correction rejected."))} className="rounded-lg border border-rose-200 px-2 py-1 text-rose-600 disabled:opacity-50"><Ban className="h-3 w-3" /></button>
                              </>
                            )}
                            {view === "corrections" && r.status === "approved" && (
                              <button type="button" disabled={busy} onClick={() => void run(() => apiPatch(`/api/erp/hr/attendance-corrections/${r.id}`, { action: "apply" }), s.t("al_done_applied", "Correction applied."))} className="rounded-lg bg-blue-600 px-2 py-1 text-[11px] font-bold text-white disabled:opacity-50">{s.t("apply", "Apply")}</button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </DemoTablePanel>

      {entry && ctx && (
        <AttendanceEntryModal s={s} initial={entry} employees={sf.filtered} rulesFor={rulesFor} statusLabel={statusLabel}
          onClose={() => setEntry(null)}
          onSave={async (p) => {
            if (p.id) await apiPatch(`/api/erp/general-office/attendance/${p.id}`, { checkIn: p.checkIn || null, checkOut: p.checkOut || null, status: p.status || undefined, notes: p.notes || null });
            else await apiPost(`/api/erp/general-office/attendance`, { employeeId: p.employeeId, attendanceDate: p.attendanceDate, checkIn: p.checkIn || null, checkOut: p.checkOut || null, status: p.status || undefined, notes: p.notes || null });
            setEntry(null); setNotice(s.t("al_done_saved", "Attendance saved.")); await load();
          }} />
      )}
      {leaveForm && ctx && (
        <LeaveRequestModal s={s} initial={leaveForm} employees={sf.filtered} leaveTypesFor={leaveTypesFor} balanceFor={balanceFor} rulesFor={rulesFor} holidaySet={holidaySet} leaveTypeLabel={leaveTypeLabel}
          onClose={() => setLeaveForm(null)}
          onSave={async (p) => {
            await apiPost(`/api/erp/general-office/leave`, { employeeId: p.employeeId, leaveType: p.leaveType, fromDate: p.fromDate, toDate: p.toDate, reason: p.reason || null });
            setLeaveForm(null); setNotice(s.t("al_done_requested", "Leave request saved.")); await load();
          }} />
      )}
      {setupEdit && isSetup && view !== "devices" && (
        <PhaseForm s={s} tab={view as SetupTab} initial={setupEdit.row} employees={ctx?.employees ?? []} onClose={() => setSetupEdit(null)}
          onSave={async (payload) => {
            const ep = setupEndpoint(view as SetupTab);
            if (setupEdit.row?.id) await apiPatch(`${ep}/${setupEdit.row.id}`, payload); else await apiPost(ep, payload);
            setSetupEdit(null); await load();
          }} />
      )}
    </div>
  );
}

// ── modals ──────────────────────────────────────────────────────────────────

const INP = "w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800";
type S = ReturnType<typeof useErpScreen>;

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="mb-1 block text-[11px] font-bold text-slate-500">{label}</label>{children}</div>;
}

function ModalShell({ s, title, onClose, children, footer, testId }: { s: S; title: string; onClose: () => void; children: React.ReactNode; footer: React.ReactNode; testId: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3" dir={s.dir} onClick={onClose}>
      <div data-testid={testId} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-100 pb-2 dark:border-slate-800">
          <h3 className="text-sm font-extrabold">{title}</h3>
          <button type="button" aria-label={s.t("close", "Close")} onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
        </div>
        {children}
        <div className="mt-4 flex gap-2">{footer}</div>
      </div>
    </div>
  );
}

function AttendanceEntryModal({ s, initial, employees, rulesFor, statusLabel, onClose, onSave }: {
  s: S; initial: Row; employees: Row[]; rulesFor: (e: Row | undefined | null) => HrCountryRules; statusLabel: (st: AttStatus) => string;
  onClose: () => void; onSave: (p: Row) => Promise<void>;
}) {
  const [f, setF] = useState<Row>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const emp = employees.find((e) => e.id === f.employeeId);
  const duty = emp ? expectedDuty(emp, rulesFor(emp)) : null;
  const late = duty ? lateMinutes(f.checkIn, duty.from) : null;
  const hours = workHours(f.checkIn, f.checkOut);
  const save = async () => {
    if (!f.employeeId) { setErr(s.t("al_err_employee", "Select an employee.")); return; }
    setSaving(true); setErr(null);
    try { await onSave(f); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setSaving(false); }
  };
  return (
    <ModalShell s={s} testId="al-entry-modal" title={f.id ? s.t("al_edit_entry", "Edit attendance") : s.t("al_manual_entry", "Manual entry")} onClose={onClose}
      footer={<>
        <button type="button" data-testid="al-entry-save" disabled={saving} onClick={() => void save()} className="flex-1 rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : s.t("save", "Save")}</button>
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">{s.t("cancel", "Cancel")}</button>
      </>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <L label={s.t("employee", "Employee")}>
            <select data-testid="al-entry-emp" disabled={!!f.id} value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })} className={INP}>
              <option value="">{s.t("select_employee", "Select employee…")}</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.employee_code}){e.city_branch_name ? ` · ${e.city_branch_name}` : ""}</option>)}
            </select>
          </L>
        </div>
        <L label={s.t("al_date", "Date")}><input type="date" disabled={!!f.id} value={f.attendanceDate} onChange={(e) => setF({ ...f, attendanceDate: e.target.value })} className={INP} /></L>
        <L label={s.t("status_label", "Status")}>
          <select data-testid="al-entry-status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={INP}>
            <option value="">{s.t("al_status_auto", "Automatic (from times)")}</option>
            <option value="Present">{statusLabel("present")}</option>
            <option value="Late">{statusLabel("late")}</option>
            <option value="Absent">{statusLabel("absent")}</option>
            <option value="Half Day">{s.t("al_half_day", "Half day")}</option>
            <option value="Leave">{statusLabel("leave")}</option>
            <option value="Work From Home">{s.t("al_wfh", "Work from home")}</option>
          </select>
        </L>
        <L label={s.t("check_in", "Check In")}><input type="time" data-testid="al-entry-in" value={f.checkIn} onChange={(e) => setF({ ...f, checkIn: e.target.value })} className={INP} /></L>
        <L label={s.t("check_out", "Check Out")}><input type="time" data-testid="al-entry-out" value={f.checkOut} onChange={(e) => setF({ ...f, checkOut: e.target.value })} className={INP} /></L>
        <div className="sm:col-span-2"><L label={s.t("al_notes", "Notes")}><textarea rows={2} value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} className={INP} /></L></div>
      </div>
      {duty && (
        <div data-testid="al-entry-calc" className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-[11px] dark:border-slate-700 dark:bg-slate-700">
          <div className="bg-white p-2 dark:bg-slate-900"><span className="block font-bold text-slate-500">{s.t("al_expected_duty", "Expected duty")}</span><b dir="ltr">{duty.from}–{duty.to}</b><span className="block text-slate-400">{duty.source === "employee" ? s.t("al_duty_own", "Employee's own") : s.t("al_duty_country", "Country rule")}</span></div>
          <div className="bg-white p-2 dark:bg-slate-900"><span className="block font-bold text-slate-500">{s.t("late_min", "Late (min)")}</span><b className={late ? "text-amber-700" : ""}>{late == null ? "—" : late}</b></div>
          <div className="bg-white p-2 dark:bg-slate-900"><span className="block font-bold text-slate-500">{s.t("hours", "Hours")}</span><b>{hours == null ? "—" : hours}</b></div>
        </div>
      )}
      {err && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{err}</p>}
    </ModalShell>
  );
}

function LeaveRequestModal({ s, initial, employees, leaveTypesFor, balanceFor, rulesFor, holidaySet, leaveTypeLabel, onClose, onSave }: {
  s: S; initial: Row; employees: Row[];
  leaveTypesFor: (e: Row) => Array<{ name: string; days: number }>;
  balanceFor: (e: Row, type: string) => { entitlement: number; used: number; pending: number; remaining: number };
  rulesFor: (e: Row | undefined | null) => HrCountryRules; holidaySet: (e: Row | undefined | null) => Set<string>; leaveTypeLabel: (t: string) => string;
  onClose: () => void; onSave: (p: Row) => Promise<void>;
}) {
  const [f, setF] = useState<Row>(initial);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const emp = employees.find((e) => e.id === f.employeeId);
  const types = emp ? leaveTypesFor(emp) : DEFAULT_LEAVE_TYPES.map((n) => ({ name: n, days: 0 }));
  const days = emp ? leaveDaysCharged(f.fromDate, f.toDate, workWeek(emp, rulesFor(emp)), holidaySet(emp)) : 0;
  const bal = emp ? balanceFor(emp, f.leaveType) : null;
  const save = async () => {
    if (!f.employeeId) { setErr(s.t("al_err_employee", "Select an employee.")); return; }
    if (!f.fromDate || !f.toDate || f.toDate < f.fromDate) { setErr(s.t("al_err_dates", "Check the leave dates.")); return; }
    if (days <= 0) { setErr(s.t("al_err_no_working", "The selected dates have no working days for this employee.")); return; }
    setSaving(true); setErr(null);
    try { await onSave(f); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setSaving(false); }
  };
  return (
    <ModalShell s={s} testId="al-leave-modal" title={s.t("al_new_leave", "New leave request")} onClose={onClose}
      footer={<>
        <button type="button" data-testid="al-leave-save" disabled={saving} onClick={() => void save()} className="flex-1 rounded-lg bg-indigo-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{saving ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : s.t("al_submit_request", "Submit request")}</button>
        <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-600 dark:border-slate-700 dark:text-slate-300">{s.t("cancel", "Cancel")}</button>
      </>}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <L label={s.t("employee", "Employee")}>
            <select data-testid="al-leave-emp" value={f.employeeId} onChange={(e) => setF({ ...f, employeeId: e.target.value })} className={INP}>
              <option value="">{s.t("select_employee", "Select employee…")}</option>
              {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.employee_code}){e.city_branch_name ? ` · ${e.city_branch_name}` : ""}</option>)}
            </select>
          </L>
        </div>
        <L label={s.t("al_leave_type", "Leave Type")}>
          <select data-testid="al-leave-type" value={f.leaveType} onChange={(e) => setF({ ...f, leaveType: e.target.value })} className={INP}>
            {types.map((x) => <option key={x.name} value={x.name}>{leaveTypeLabel(x.name)}</option>)}
          </select>
        </L>
        <L label={`${s.t("al_from", "From")} → ${s.t("al_to", "To")}`}>
          <ErpDateRangeField from={f.fromDate} to={f.toDate} lang={s.lang} onChange={(a, b) => setF({ ...f, fromDate: a, toDate: b || a })} className="w-full" />
        </L>
        <div className="sm:col-span-2"><L label={s.t("reason", "Reason")}><textarea data-testid="al-leave-reason" rows={2} value={f.reason ?? ""} onChange={(e) => setF({ ...f, reason: e.target.value })} className={INP} /></L></div>
      </div>
      {emp && (
        <div data-testid="al-leave-calc" className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-[11px] sm:grid-cols-4 dark:border-slate-700 dark:bg-slate-700">
          <div className="bg-white p-2 dark:bg-slate-900"><span className="block font-bold text-slate-500">{s.t("al_days", "Days")}</span><b data-testid="al-leave-days">{days}</b><span className="block text-slate-400">{s.t("al_working_days", "working days")}</span></div>
          <div className="bg-white p-2 dark:bg-slate-900"><span className="block font-bold text-slate-500">{s.t("al_entitlement", "Entitlement")}</span><b>{bal && bal.entitlement > 0 ? N(bal.entitlement) : "—"}</b></div>
          <div className="bg-white p-2 dark:bg-slate-900"><span className="block font-bold text-slate-500">{s.t("al_used", "Used")}</span><b>{bal ? N(bal.used) : "—"}</b></div>
          <div className="bg-white p-2 dark:bg-slate-900"><span className="block font-bold text-slate-500">{s.t("al_remaining_after", "Remaining after")}</span><b className={bal && bal.entitlement > 0 && bal.remaining - days < 0 ? "text-rose-600" : "text-emerald-700"}>{bal && bal.entitlement > 0 ? N(bal.remaining - days) : "—"}</b></div>
        </div>
      )}
      {err && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{err}</p>}
    </ModalShell>
  );
}
