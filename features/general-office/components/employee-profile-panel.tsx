"use client";

/**
 * Employee profile — a wide, centred A4-size panel opened by clicking a directory row (owner: no small half-empty popup).
 * Shows the simple form's data in one level (Employee · Placement · Pay · Leave · Duty) with full grid lines, and a Print
 * button that opens the A4 portrait print through the shared print preview. Display only.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Pencil, Printer, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import type { DirectoryRow } from "@/lib/hr/employee-form-model";
import { buildProfilePrintInput, daysText, openEmployeePrint, statusText } from "../lib/employee-prints";

type LedgerOpt = { id: string; code: string; name: string };

const money = (n: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0);

export function EmployeeProfilePanel({ row, onClose, onEdit }: { row: DirectoryRow | null; onClose: () => void; onEdit?: (r: DirectoryRow) => void }) {
  const s = useErpScreen("hra");
  const [accounts, setAccounts] = useState<{ expense: string; employee: string }>({ expense: "", employee: "" });
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    setAccounts({ expense: "", employee: "" });
    if (!row?.countryId || (!row.expenseLedgerId && !row.employeeLedgerId)) return;
    apiGet<{ ledgers: LedgerOpt[] }>(`/api/erp/ledgers?countryId=${encodeURIComponent(row.countryId)}`)
      .then((r) => {
        const find = (id: string) => { const l = (r.ledgers ?? []).find((x) => x.id === id); return l ? `${l.code} — ${l.name}` : ""; };
        setAccounts({ expense: find(row.expenseLedgerId), employee: find(row.employeeLedgerId) });
      })
      .catch(() => undefined);
  }, [row]);

  useEffect(() => {
    if (!row) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [row, onClose]);

  if (!row || !mounted) return null;

  const linked = (id: string, label: string) => (id ? (label || s.t("acc_linked_short", "Linked")) : <span className="font-bold text-rose-600">{s.t("acc_missing", "Not set")}</span>);
  const groups: Array<{ title: string; items: Array<[string, React.ReactNode]> }> = [
    { title: s.t("sec_person", "Employee"), items: [
      [s.t("col_code", "Code"), <span key="c" dir="ltr" className="font-mono">{row.code || "—"}</span>],
      [s.t("col_name", "Employee"), row.name || "—"],
      [s.t("father_name", "Father name"), row.fatherName || "—"],
      [s.t("category", "Category"), row.category ? s.t(`cat_${row.category.toLowerCase().replace(/\s+/g, "_")}`, row.category) : "—"],
      [s.t("designation", "Designation"), row.designation || "—"],
      [s.t("department", "Department"), row.department || "—"],
      [s.t("mobile", "Mobile"), <span key="m" dir="ltr">{row.mobile || "—"}</span>],
      [s.t("status", "Status"), statusText(s.t, row.status)],
    ] },
    { title: s.t("sec_placement", "Placement"), items: [
      [s.t("country", "Country"), row.countryName || "—"],
      [s.t("col_branch", "Branch"), row.branchPath || row.branchName || "—"],
    ] },
    { title: s.t("sec_pay", "Pay"), items: [
      [s.t("monthly_salary", "Monthly salary"), <span key="s" dir="ltr" className="font-mono font-black">{row.salary ? `${row.currency} ${money(row.salary)}` : "—"}</span>],
      [s.t("expense_account", "Salary expense account (DR)"), linked(row.expenseLedgerId, accounts.expense)],
      [s.t("employee_account", "Employee account (CR)"), linked(row.employeeLedgerId, accounts.employee)],
    ] },
    { title: s.t("sec_leave", "Leave"), items: [
      [s.t("annual_leave", "Annual leave (days / year)"), row.annualLeaveDays ?? "—"],
      [s.t("sick_leave", "Sick leave (days / year)"), row.sickLeaveDays ?? "—"],
    ] },
    { title: s.t("sec_duty", "Duty"), items: [
      [s.t("start_date", "Working start date"), <span key="d" dir="ltr">{row.joiningDate || "—"}</span>],
      [s.t("col_duty", "Duty"), <span key="t" dir="ltr">{row.dutyFrom && row.dutyTo ? `${row.dutyFrom} – ${row.dutyTo}` : "—"}</span>],
      [s.t("working_days", "Working days"), daysText(s.t, row.workingDays)],
    ] },
  ];

  const print = () => openEmployeePrint(buildProfilePrintInput(s.t, s.lang, row, accounts));

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-900/50 p-2 backdrop-blur-[2px] sm:p-6" onClick={onClose}>
      <article dir={s.dir} data-testid="hra-profile-panel" onClick={(e) => e.stopPropagation()}
        className="my-2 w-full max-w-[210mm] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <header className="flex flex-wrap items-center gap-2 bg-gradient-to-r from-[#1e1b4b] to-[#2563eb] px-3 py-2 text-white">
          <div className="grid h-8 w-8 place-items-center rounded-full bg-white/20 text-xs font-black">{(row.name || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</div>
          <div className="min-w-0 flex-1">
            <h2 className="m-0 break-words text-sm font-extrabold">{row.name || "—"}</h2>
            <p className="m-0 text-[11px] font-semibold text-indigo-100"><span dir="ltr">{row.code}</span>{row.designation ? ` · ${row.designation}` : ""}</p>
          </div>
          {onEdit ? (
            <button type="button" onClick={() => onEdit(row)} className="inline-flex h-7 items-center gap-1 rounded-lg bg-white/15 px-2.5 text-[11px] font-bold hover:bg-white/25"><Pencil className="h-3.5 w-3.5" />{s.t("edit", "Edit")}</button>
          ) : null}
          <button type="button" onClick={print} data-testid="hra-profile-print" className="inline-flex h-7 items-center gap-1 rounded-lg bg-white px-2.5 text-[11px] font-extrabold text-blue-700 hover:bg-blue-50"><Printer className="h-3.5 w-3.5" />{s.t("print", "Print")}</button>
          <button type="button" onClick={onClose} aria-label={s.t("close", "Close")} className="grid h-7 w-7 place-items-center rounded-lg bg-white/15 hover:bg-white/25"><X className="h-4 w-4" /></button>
        </header>
        <div className="p-3 sm:p-4">
          <table className="w-full border-collapse text-[12px]">
            <tbody>
              {groups.map((g) => g.items.map(([label, value], i) => (
                <tr key={`${g.title}-${i}`}>
                  {i === 0 ? <th rowSpan={g.items.length} className="w-[22%] border border-slate-300 bg-[#eff6ff] px-2 py-1.5 text-start align-top text-[11px] font-black text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">{g.title}</th> : null}
                  <td className="w-[33%] border border-slate-300 px-2 py-1.5 font-semibold text-slate-500 dark:border-slate-700">{label}</td>
                  <td className={cn("border border-slate-300 px-2 py-1.5 font-bold text-slate-900 dark:border-slate-700 dark:text-slate-100")}>{value}</td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      </article>
    </div>,
    document.body,
  );
}
