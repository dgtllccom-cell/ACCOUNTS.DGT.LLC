/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

/**
 * Leave & Attendance — setup tabs (leave types, shifts, holidays, attendance corrections): the table columns and the
 * add / edit drawer. Moved unchanged out of hr-leave-attendance-view.tsx so the register page stays readable.
 */
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { HrAlert, HrModal, hrBtnPrimary, hrBtnSecondary, hrChipCls, hrInput, hrLabel, type HrTone } from "./hr-ui-kit";
import type { useErpScreen } from "@/lib/i18n/use-erp-screen";

type Row = Record<string, any>;
export type SetupTab = "leave_types" | "shifts" | "holidays" | "corrections";

const INP = hrInput;
const NUM = (v: any) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(Number(v) || 0);
const CORR_TONE: Record<string, HrTone> = { pending: "amber", approved: "blue", applied: "green", rejected: "red" };

export function setupEndpoint(tab: SetupTab) {
  return tab === "leave_types" ? "/api/erp/hr/leave-types" : tab === "shifts" ? "/api/erp/hr/shifts" : tab === "holidays" ? "/api/erp/hr/holidays" : "/api/erp/hr/attendance-corrections";
}

export function columnsFor(tab: SetupTab, s: ReturnType<typeof useErpScreen>): { key: string; label: string; align?: "right"; render?: (r: Row, s: any) => any }[] {
  if (tab === "leave_types") return [
    { key: "code", label: s.t("code", "Code") },
    { key: "name", label: s.t("name", "Name") },
    { key: "is_paid", label: s.t("lt_paid", "Paid"), render: (r) => (r.is_paid ? s.t("yes", "Yes") : s.t("no", "No")) },
    { key: "annual_entitlement_days", label: s.t("lt_entitlement", "Annual Days"), align: "right", render: (r) => NUM(r.annual_entitlement_days) },
    { key: "max_carry_forward_days", label: s.t("lt_carry", "Carry Fwd"), align: "right", render: (r) => NUM(r.max_carry_forward_days) },
    { key: "min_notice_days", label: s.t("lt_notice", "Notice Days"), align: "right" },
  ];
  if (tab === "shifts") return [
    { key: "code", label: s.t("code", "Code") },
    { key: "name", label: s.t("name", "Name") },
    { key: "start_time", label: s.t("sh_start", "Start") },
    { key: "end_time", label: s.t("sh_end", "End") },
    { key: "grace_minutes", label: s.t("sh_grace", "Grace (min)"), align: "right" },
    { key: "working_days", label: s.t("sh_days", "Working Days") },
    { key: "country_name", label: s.t("country", "Country") },
  ];
  if (tab === "holidays") return [
    { key: "holiday_date", label: s.t("date", "Date") },
    { key: "name", label: s.t("name", "Name") },
    { key: "holiday_type", label: s.t("h_type", "Type"), render: (r) => s.t(`h_type_${r.holiday_type}`, r.holiday_type) },
    { key: "country_name", label: s.t("country", "Country") },
    { key: "is_paid", label: s.t("h_paid", "Paid"), render: (r) => (r.is_paid ? s.t("yes", "Yes") : s.t("no", "No")) },
  ];
  return [
    { key: "employee_name", label: s.t("employee", "Employee"), render: (r) => `${r.employee_name} (${r.employee_code})` },
    { key: "attendance_date", label: s.t("date", "Date") },
    { key: "change", label: s.t("corr_change", "Old → New"), render: (r) => {
      const p: string[] = [];
      if (r.new_check_in) p.push(`${s.t("sh_start", "In")}: ${r.prev_check_in || "—"} → ${r.new_check_in}`);
      if (r.new_check_out) p.push(`${s.t("sh_end", "Out")}: ${r.prev_check_out || "—"} → ${r.new_check_out}`);
      if (r.new_status) p.push(`${s.t("status_label", "Status")}: ${r.prev_status || "—"} → ${r.new_status}`);
      return p.join(" · ") || "—";
    } },
    { key: "reason", label: s.t("reason", "Reason") },
    { key: "status", label: s.t("status_label", "Status"), render: (r) => (
      <span className={hrChipCls(CORR_TONE[r.status] || "amber")}>{s.t(`lc_status_${r.status}`, r.status)}</span>
    ) },
  ];
}

export function PhaseForm({
  s, tab, initial, employees, onClose, onSave,
}: {
  s: ReturnType<typeof useErpScreen>;
  tab: SetupTab;
  initial: Row | null;
  employees: Row[];
  onClose: () => void;
  onSave: (payload: Row) => Promise<void>;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState<Row>(() => {
    if (initial) return { ...initial };
    if (tab === "leave_types") return { code: "", name: "", isPaid: true, annualEntitlementDays: 0, accrualMethod: "annual", maxCarryForwardDays: 0, minNoticeDays: 0, isActive: true };
    if (tab === "shifts") return { code: "", name: "", startTime: "09:00", endTime: "18:00", breakMinutes: 60, graceMinutes: 15, workingDays: "Mon,Tue,Wed,Thu,Fri", isActive: true };
    if (tab === "holidays") return { name: "", holidayDate: today, holidayType: "public", isPaid: true, isRecurring: false };
    return { employeeId: "", attendanceDate: today, newCheckIn: "", newCheckOut: "", newStatus: "", reason: "" };
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: string, v: any) => setF((p) => ({ ...p, [k]: v }));

  const submit = async () => {
    setSaving(true);
    setErr(null);
    try {
      const payload: Row = { ...f };
      if (tab === "leave_types") {
        ["annual_entitlement_days", "max_carry_forward_days", "min_notice_days"].forEach((k) => { if (payload[k] != null) payload[camel(k)] = Number(payload[k]); });
        payload.isPaid = payload.is_paid ?? payload.isPaid ?? true;
        payload.isActive = payload.is_active ?? payload.isActive ?? true;
        payload.accrualMethod = payload.accrual_method ?? payload.accrualMethod ?? "annual";
      }
      if (tab === "shifts") {
        ["break_minutes", "grace_minutes"].forEach((k) => { if (payload[k] != null) payload[camel(k)] = Number(payload[k]); });
        payload.startTime = payload.start_time ?? payload.startTime;
        payload.endTime = payload.end_time ?? payload.endTime;
        payload.workingDays = payload.working_days ?? payload.workingDays;
        payload.isActive = payload.is_active ?? payload.isActive ?? true;
      }
      if (tab === "holidays") {
        payload.holidayDate = payload.holiday_date ?? payload.holidayDate;
        payload.holidayType = payload.holiday_type ?? payload.holidayType ?? "public";
        payload.isPaid = payload.is_paid ?? payload.isPaid ?? true;
        payload.isRecurring = payload.is_recurring ?? payload.isRecurring ?? false;
      }
      if (tab === "corrections" && payload.newWorkHours != null && payload.newWorkHours !== "") payload.newWorkHours = Number(payload.newWorkHours);
      Object.keys(payload).forEach((k) => { if (payload[k] === "") payload[k] = undefined; });
      await onSave(payload);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <HrModal size="sm" dir={s.dir} title={<>{initial ? s.t("edit", "Edit") : s.t("add", "Add")} — {s.t(`tab_${tab}`, tab)}</>} onClose={onClose}
      footer={<>
        <button type="button" onClick={onClose} className={hrBtnSecondary}>{s.t("cancel", "Cancel")}</button>
        <button type="button" onClick={() => void submit()} disabled={saving} className={hrBtnPrimary}>
          {saving ? <Loader2 className="animate-spin" /> : null}{s.t("save", "Save")}
        </button>
      </>}>
        {err ? <HrAlert className="mb-3">{err}</HrAlert> : null}
        <div className="space-y-2.5">
          {tab === "leave_types" && (
            <>
              <F label={s.t("code", "Code")}><input value={f.code ?? ""} onChange={(e) => set("code", e.target.value)} className={INP} /></F>
              <F label={s.t("name", "Name")}><input value={f.name ?? ""} onChange={(e) => set("name", e.target.value)} className={INP} /></F>
              <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2">
                <F label={s.t("lt_entitlement", "Annual Days")}><input type="number" value={f.annual_entitlement_days ?? f.annualEntitlementDays ?? 0} onChange={(e) => set("annualEntitlementDays", e.target.value)} className={INP} /></F>
                <F label={s.t("lt_carry", "Carry Fwd")}><input type="number" value={f.max_carry_forward_days ?? f.maxCarryForwardDays ?? 0} onChange={(e) => set("maxCarryForwardDays", e.target.value)} className={INP} /></F>
                <F label={s.t("lt_notice", "Notice Days")}><input type="number" value={f.min_notice_days ?? f.minNoticeDays ?? 0} onChange={(e) => set("minNoticeDays", e.target.value)} className={INP} /></F>
                <F label={s.t("lt_accrual", "Accrual")}>
                  <select value={f.accrual_method ?? f.accrualMethod ?? "annual"} onChange={(e) => set("accrualMethod", e.target.value)} className={INP}>
                    {["annual", "monthly", "none"].map((k) => <option key={k} value={k}>{s.t(`lt_accrual_${k}`, k)}</option>)}
                  </select>
                </F>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300"><input type="checkbox" checked={f.is_paid ?? f.isPaid ?? true} onChange={(e) => set("isPaid", e.target.checked)} />{s.t("lt_paid", "Paid")}</label>
            </>
          )}
          {tab === "shifts" && (
            <>
              <F label={s.t("code", "Code")}><input value={f.code ?? ""} onChange={(e) => set("code", e.target.value)} className={INP} /></F>
              <F label={s.t("name", "Name")}><input value={f.name ?? ""} onChange={(e) => set("name", e.target.value)} className={INP} /></F>
              <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2">
                <F label={s.t("sh_start", "Start")}><input type="time" value={f.start_time ?? f.startTime ?? "09:00"} onChange={(e) => set("startTime", e.target.value)} className={INP} /></F>
                <F label={s.t("sh_end", "End")}><input type="time" value={f.end_time ?? f.endTime ?? "18:00"} onChange={(e) => set("endTime", e.target.value)} className={INP} /></F>
                <F label={s.t("sh_break", "Break (min)")}><input type="number" value={f.break_minutes ?? f.breakMinutes ?? 60} onChange={(e) => set("breakMinutes", e.target.value)} className={INP} /></F>
                <F label={s.t("sh_grace", "Grace (min)")}><input type="number" value={f.grace_minutes ?? f.graceMinutes ?? 15} onChange={(e) => set("graceMinutes", e.target.value)} className={INP} /></F>
              </div>
              <F label={s.t("sh_days", "Working Days")}><input value={f.working_days ?? f.workingDays ?? ""} onChange={(e) => set("workingDays", e.target.value)} className={INP} /></F>
            </>
          )}
          {tab === "holidays" && (
            <>
              <F label={s.t("name", "Name")}><input value={f.name ?? ""} onChange={(e) => set("name", e.target.value)} className={INP} /></F>
              <F label={s.t("date", "Date")}><input type="date" value={f.holiday_date ?? f.holidayDate ?? today} onChange={(e) => set("holidayDate", e.target.value)} className={INP} /></F>
              <F label={s.t("h_type", "Type")}>
                <select value={f.holiday_type ?? f.holidayType ?? "public"} onChange={(e) => set("holidayType", e.target.value)} className={INP}>
                  {["public", "religious", "national", "company", "weekly_off"].map((k) => <option key={k} value={k}>{s.t(`h_type_${k}`, k)}</option>)}
                </select>
              </F>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300"><input type="checkbox" checked={f.is_recurring ?? f.isRecurring ?? false} onChange={(e) => set("isRecurring", e.target.checked)} />{s.t("h_recurring", "Recurring yearly")}</label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300"><input type="checkbox" checked={f.is_paid ?? f.isPaid ?? true} onChange={(e) => set("isPaid", e.target.checked)} />{s.t("h_paid", "Paid")}</label>
            </>
          )}
          {tab === "corrections" && (
            <>
              <F label={s.t("employee", "Employee")}>
                <select value={f.employeeId ?? ""} onChange={(e) => set("employeeId", e.target.value)} className={INP}>
                  <option value="">{s.t("select_employee", "Select employee…")}</option>
                  {employees.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.employee_code})</option>)}
                </select>
              </F>
              <F label={s.t("date", "Attendance Date")}><input type="date" value={f.attendanceDate ?? today} onChange={(e) => set("attendanceDate", e.target.value)} className={INP} /></F>
              <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2">
                <F label={s.t("corr_new_in", "New Check-In")}><input type="time" value={f.newCheckIn ?? ""} onChange={(e) => set("newCheckIn", e.target.value)} className={INP} /></F>
                <F label={s.t("corr_new_out", "New Check-Out")}><input type="time" value={f.newCheckOut ?? ""} onChange={(e) => set("newCheckOut", e.target.value)} className={INP} /></F>
              </div>
              <F label={s.t("corr_new_status", "New Status")}><input value={f.newStatus ?? ""} onChange={(e) => set("newStatus", e.target.value)} placeholder={s.t("corr_new_status_ph", "Present / Absent / Late…")} className={INP} /></F>
              <F label={s.t("reason", "Reason")}><textarea value={f.reason ?? ""} onChange={(e) => set("reason", e.target.value)} rows={2} className={INP} /></F>
            </>
          )}
        </div>

    </HrModal>
  );
}

function camel(s: string) { return s.replace(/_([a-z])/g, (_, c) => c.toUpperCase()); }

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className={hrLabel}>{label}</label>
      {children}
    </div>
  );
}
