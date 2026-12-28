"use client";

/**
 * Simple per-country Employee Registration form (owner 28-Dec-2026):
 *   Person & job  → Placement (country, branch — role-scoped) → Pay (salary + currency, salary-expense DR account, employee CR account)
 *   → Leave (defaults from the country's HR rules, editable) → Duty (start date, duty from–to, working days).
 *
 * Saves through the existing employee API (POST / PATCH /api/erp/hr-payroll/employees). Accounts are linked from the existing
 * ledgers, or created through the existing account system (POST /api/erp/accounting/accounts → enterprise account + ledger) —
 * no parallel accounts table. Nothing is posted here: salary posting (DR expense / CR employee) happens in Payroll.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarClock, Landmark, Loader2, MapPin, Plus, Save, Umbrella, UserRound, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { apiGet, apiPatch, apiPost } from "@/lib/api/client";
import { PersonPicker } from "@/components/erp/person-picker";
import { cn } from "@/lib/utils";
import { WEEK_DAYS, dutyHours, type HrCountryRules, type WeekDay } from "@/lib/hr/country-rules-defaults";
import {
  EMPTY_EMPLOYEE_FORM,
  placementLock,
  toEmployeePayload,
  validateEmployeeForm,
  type EmployeeFormValues,
  type FormErrorKey,
} from "@/lib/hr/employee-form-model";

type Opt = { id: string; name: string; code?: string | null; currency_code?: string | null; local_currency?: string | null; country_branch_id?: string | null; is_main?: boolean };
type LedgerOpt = { id: string; code: string; name: string; currency?: string | null };

const CATEGORIES = ["Manager", "Accountant", "Branch Administrator", "Cashier", "Driver", "Cook", "Cleaner", "Security", "Worker", "Normal Staff", "Employee", "Others"] as const;
const STATUSES = ["Active", "On Leave", "Inactive"] as const;

const INP = "h-8 w-full rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold text-slate-900 outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-800";
const LBL = "mb-0.5 block text-[11px] font-bold text-slate-600 dark:text-slate-300";

const looksExpense = (l: LedgerOpt) => /exp|sal|payroll|wage/i.test(l.code) || /expense|salar|wage|payroll|خرچ|اخراجات|تنخواہ|هزینه|مصروف|راتب|معاش/i.test(l.name);
const looksEmployee = (l: LedgerOpt) => /emp|staff|payable|^s-/i.test(l.code) || /employee|staff|payable|ملازم|کارمند|موظف|کارکوونکی/i.test(l.name);

export function HrEmployeeForm({ open, editId, initial, onClose, onSaved }: {
  open: boolean;
  /** employee id when editing, null for a new registration */
  editId: string | null;
  initial?: EmployeeFormValues | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const s = useErpScreen("hra");
  const scope = useErpScope();
  const lock = useMemo(() => placementLock(scope), [scope]);

  const [v, setV] = useState<EmployeeFormValues>(EMPTY_EMPLOYEE_FORM);
  const [countries, setCountries] = useState<Opt[]>([]);
  const [mainBranches, setMainBranches] = useState<Opt[]>([]);
  const [cityBranches, setCityBranches] = useState<Opt[]>([]);
  const [ledgers, setLedgers] = useState<LedgerOpt[]>([]);
  const [rules, setRules] = useState<HrCountryRules | null>(null);
  const [errors, setErrors] = useState<FormErrorKey[]>([]);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState<"" | "expense" | "employee">("");
  const [message, setMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const set = <K extends keyof EmployeeFormValues>(k: K, val: EmployeeFormValues[K]) => setV((p) => ({ ...p, [k]: val }));

  // reset when opened
  useEffect(() => {
    if (!open) return;
    setErrors([]);
    setMessage(null);
    setV(initial ? { ...initial } : {
      ...EMPTY_EMPLOYEE_FORM,
      countryId: lock.countryId,
      countryBranchId: lock.countryBranchId,
      cityBranchId: lock.cityBranchId,
      joiningDate: new Date().toISOString().slice(0, 10),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial]);

  // role lock arrives after the scope loads
  useEffect(() => {
    if (!open || initial || scope.loading) return;
    setV((p) => ({
      ...p,
      countryId: p.countryId || lock.countryId,
      countryBranchId: p.countryBranchId || lock.countryBranchId,
      cityBranchId: p.cityBranchId || lock.cityBranchId,
    }));
  }, [open, initial, scope.loading, lock.countryId, lock.countryBranchId, lock.cityBranchId]);

  useEffect(() => {
    if (!open) return;
    apiGet<{ countries: Opt[] }>("/api/erp/locations/countries")
      .then((r) => setCountries(r.countries ?? []))
      .catch(() => setCountries([]));
  }, [open]);

  // branches of the chosen country
  useEffect(() => {
    if (!open || !v.countryId) { setMainBranches([]); setCityBranches([]); return; }
    const cid = encodeURIComponent(v.countryId);
    apiGet<any>(`/api/branch-management/country-branches?countryId=${cid}`) // eslint-disable-line @typescript-eslint/no-explicit-any
      .then((r) => setMainBranches(r?.countryBranches ?? r?.branches ?? r?.data?.branches ?? []))
      .catch(() => setMainBranches([]));
    apiGet<any>(`/api/branch-management/city-branches?countryId=${cid}`) // eslint-disable-line @typescript-eslint/no-explicit-any
      .then((r) => setCityBranches(r?.cityBranches ?? r?.data?.cityBranches ?? []))
      .catch(() => setCityBranches([]));
  }, [open, v.countryId]);

  // the country's HR rules → defaults for currency, leave, duty and working days (only fills empty fields)
  useEffect(() => {
    if (!open || !v.countryId) { setRules(null); return; }
    let live = true;
    apiGet<{ rules: HrCountryRules }>(`/api/erp/hr/country-rules/resolve?countryId=${encodeURIComponent(v.countryId)}`)
      .then((r) => {
        if (!live || !r?.rules) return;
        const rl = r.rules;
        setRules(rl);
        const country = countries.find((c) => c.id === v.countryId);
        setV((p) => ({
          ...p,
          salaryCurrency: p.salaryCurrency || (country?.currency_code ?? rl.currency ?? "").toUpperCase(),
          annualLeaveDays: p.annualLeaveDays || String(rl.annualLeaveDays),
          sickLeaveDays: p.sickLeaveDays || String(rl.sickLeaveDays),
          dutyStartTime: p.dutyStartTime || rl.dutyFrom,
          dutyEndTime: p.dutyEndTime || rl.dutyTo,
          workingDays: p.workingDays.length ? p.workingDays : [...rl.workWeekDays],
        }));
      })
      .catch(() => setRules(null));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, v.countryId, countries.length]);

  // currency of the chosen branch wins over the country's
  useEffect(() => {
    const b = mainBranches.find((x) => x.id === v.countryBranchId);
    if (b?.local_currency && !initial) set("salaryCurrency", b.local_currency.toUpperCase());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.countryBranchId, mainBranches]);

  const loadLedgers = useCallback(async () => {
    if (!v.countryId) { setLedgers([]); return; }
    try {
      const r = await apiGet<{ ledgers: LedgerOpt[] }>(`/api/erp/ledgers?countryId=${encodeURIComponent(v.countryId)}`);
      setLedgers(r.ledgers ?? []);
    } catch { setLedgers([]); }
  }, [v.countryId]);
  useEffect(() => { if (open) void loadLedgers(); }, [open, loadLedgers]);

  const visibleCityBranches = useMemo(
    () => cityBranches.filter((c) => !v.countryBranchId || !c.country_branch_id || c.country_branch_id === v.countryBranchId),
    [cityBranches, v.countryBranchId],
  );
  const sortLedgers = (pred: (l: LedgerOpt) => boolean) => [...ledgers].sort((a, b) => Number(pred(b)) - Number(pred(a)) || a.code.localeCompare(b.code));
  const expenseOptions = useMemo(() => sortLedgers(looksExpense), [ledgers]); // eslint-disable-line react-hooks/exhaustive-deps
  const employeeOptions = useMemo(() => sortLedgers(looksEmployee), [ledgers]); // eslint-disable-line react-hooks/exhaustive-deps

  const branchLabel = (b: Opt) => (b.code ? `${b.name} (${b.code})` : b.name);
  const branchName = (visibleCityBranches.find((b) => b.id === v.cityBranchId) ?? mainBranches.find((b) => b.id === v.countryBranchId))?.name ?? "";

  /** Create an account through the existing account system and link its ledger. */
  const createAccount = async (which: "expense" | "employee") => {
    setMessage(null);
    if (!v.countryId || (!v.countryBranchId && !v.cityBranchId)) { setErrors(["err_branch"]); return; }
    if (!/^[A-Z]{3}$/.test(v.salaryCurrency)) { setErrors(["err_currency"]); return; }
    if (which === "employee" && !v.personMasterId) { setErrors(["err_person"]); return; }
    setCreating(which);
    try {
      let person = "";
      if (which === "employee") {
        try {
          const p = await apiGet<{ customer?: Record<string, string> }>(`/api/erp/customers/${encodeURIComponent(v.personMasterId)}`);
          person = p.customer?.customer_name || [p.customer?.first_name, p.customer?.last_name].filter(Boolean).join(" ");
        } catch { person = ""; }
      }
      const name = which === "expense"
        ? `${s.t("acc_salary_expense_name", "Salary Expense")} — ${branchName}`.trim()
        : `${person || s.t("employee", "Employee")} — ${s.t("acc_employee_name", "Employee Account")}`;
      const body = {
        scope: v.cityBranchId ? "city_branch" : v.countryBranchId ? "main_branch" : "country",
        countryId: v.countryId,
        countryBranchId: v.countryBranchId || null,
        cityBranchId: v.cityBranchId || null,
        operationalDomain: "business",
        code: "AUTO",
        name,
        kind: which === "expense" ? "expense" : "liability",
        currency: v.salaryCurrency,
        customerId: which === "employee" ? v.personMasterId : null,
      };
      const res = await fetch("/api/erp/accounting/accounts", { method: "POST", credentials: "include", headers: { "content-type": "application/json", "x-erp-lang": s.lang }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => null);
      let ledgerId: string | null = json?.data?.ledgerId ?? null;
      if (!ledgerId && res.status === 409 && json?.error?.details?.existingCode) {
        // the party already has an account in this country + currency → reuse its ledger
        const code = String(json.error.details.existingCode);
        const found = await apiGet<{ ledgers: LedgerOpt[] }>(`/api/erp/ledgers?countryId=${encodeURIComponent(v.countryId)}&q=${encodeURIComponent(code)}`);
        ledgerId = (found.ledgers ?? []).find((l) => l.code === code)?.id ?? found.ledgers?.[0]?.id ?? null;
      }
      if (!ledgerId) throw new Error(json?.error?.message || s.t("acc_create_failed", "The account could not be created."));
      await loadLedgers();
      set(which === "expense" ? "salaryExpenseAccountId" : "employeePayableAccountId", ledgerId);
      setMessage({ tone: "ok", text: json?.data?.status === "pending_approval" ? s.t("acc_pending", "Account created — waiting for approval before it can be posted to.") : s.t("acc_linked", "Account linked.") });
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setCreating("");
    }
  };

  const save = async () => {
    const errs = validateEmployeeForm(v);
    setErrors(errs);
    if (errs.length) return;
    setSaving(true);
    setMessage(null);
    try {
      const payload = toEmployeePayload(v);
      if (editId) await apiPatch(`/api/erp/hr-payroll/employees/${editId}`, payload);
      else await apiPost("/api/erp/hr-payroll/employees", payload);
      onSaved();
    } catch (e) {
      setMessage({ tone: "err", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setSaving(false);
    }
  };

  if (!open || !mounted) return null;

  const has = (k: FormErrorKey) => errors.includes(k);
  const err = (k: FormErrorKey) => (has(k) ? "border-rose-500 ring-1 ring-rose-400" : "");
  const toggleDay = (d: WeekDay) => set("workingDays", v.workingDays.includes(d) ? v.workingDays.filter((x) => x !== d) : WEEK_DAYS.filter((x) => x === d || v.workingDays.includes(x)));
  const hours = dutyHours(v.dutyStartTime, v.dutyEndTime);
  const ruleChip = rules ? (
    <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-bold", rules.source === "table" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300")}>
      {rules.source === "table" ? s.t("rules_from_table", "From country HR rules") : s.t("rules_default", "Country default — verify against local law")}
    </span>
  ) : null;

  const section = (icon: React.ReactNode, title: string, children: React.ReactNode, extra?: React.ReactNode) => (
    <section className="border-t border-slate-200 pt-2.5 first:border-t-0 first:pt-0 dark:border-slate-800">
      <h3 className="mb-2 flex flex-wrap items-center gap-1.5 text-[12px] font-black text-slate-800 dark:text-slate-100 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:text-blue-600">
        {icon}{title}{extra ? <span className="ms-auto">{extra}</span> : null}
      </h3>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </section>
  );

  const ledgerSelect = (which: "expense" | "employee") => {
    const key = which === "expense" ? "salaryExpenseAccountId" : "employeePayableAccountId";
    const opts = which === "expense" ? expenseOptions : employeeOptions;
    return (
      <div className="flex gap-1">
        <select value={v[key]} onChange={(e) => set(key, e.target.value)} disabled={!v.countryId} className={cn(INP, err(which === "expense" ? "err_expense_account" : "err_employee_account"))}
          data-testid={`hra-${which}-ledger`}>
          <option value="">{s.t("select_account", "Select account")}</option>
          {opts.map((l) => <option key={l.id} value={l.id}>{l.code} — {l.name}{l.currency ? ` (${l.currency})` : ""}</option>)}
        </select>
        <button type="button" onClick={() => void createAccount(which)} disabled={creating !== ""} title={s.t("create_account", "Create new account")}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          {creating === which ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}{s.t("new", "New")}
        </button>
      </div>
    );
  };

  const node = (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-900/50 p-2 backdrop-blur-[2px] sm:p-4" onClick={onClose}>
      <div dir={s.dir} data-testid="hra-employee-form" onClick={(e) => e.stopPropagation()}
        className="my-2 w-full max-w-5xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <header className="flex items-center gap-2 bg-gradient-to-r from-[#1e1b4b] to-[#2563eb] px-3 py-2 text-white">
          <UserRound className="h-4 w-4" />
          <h2 className="m-0 min-w-0 flex-1 text-sm font-extrabold">{editId ? s.t("form_edit_title", "Edit Employee") : s.t("form_title", "Register Employee")}</h2>
          <button type="button" onClick={onClose} aria-label={s.t("close", "Close")} className="grid h-7 w-7 place-items-center rounded-lg bg-white/15 hover:bg-white/25"><X className="h-4 w-4" /></button>
        </header>

        <div className="space-y-2.5 p-3 sm:p-4">
          {errors.length ? (
            <ul className="m-0 list-none rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11.5px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300" data-testid="hra-form-errors">
              {errors.map((k) => <li key={k}>• {s.t(k, ERROR_FALLBACK[k])}</li>)}
            </ul>
          ) : null}
          {message ? (
            <p className={cn("m-0 rounded-lg px-3 py-1.5 text-[11.5px] font-semibold", message.tone === "ok" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300")}>{message.text}</p>
          ) : null}

          {section(<UserRound />, s.t("sec_person", "Employee"), <>
            <div className="sm:col-span-2">
              <PersonPicker label={s.t("person", "Person (Person Master)")} value={v.personMasterId} onValueChange={(id) => set("personMasterId", id)} countryId={v.countryId || null} lang={s.lang} />
              {has("err_person") ? <p className="m-0 mt-0.5 text-[11px] font-bold text-rose-600">{s.t("err_person", ERROR_FALLBACK.err_person)}</p> : null}
            </div>
            <div>
              <label className={LBL}>{s.t("category", "Category")}</label>
              <select value={v.category} onChange={(e) => set("category", e.target.value)} className={INP}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{s.t(`cat_${c.toLowerCase().replace(/\s+/g, "_")}`, c)}</option>)}
              </select>
            </div>
            <div>
              <label className={LBL}>{s.t("status", "Status")}</label>
              <select value={v.status} onChange={(e) => set("status", e.target.value)} className={INP}>
                {STATUSES.map((st) => <option key={st} value={st}>{s.t(`st_${st.toLowerCase().replace(/\s+/g, "_")}`, st)}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-2">
              <label className={LBL}>{s.t("designation", "Designation")}</label>
              <input value={v.designation} onChange={(e) => set("designation", e.target.value)} className={INP} />
            </div>
            <div className="sm:col-span-2 lg:col-span-2">
              <label className={LBL}>{s.t("department", "Department")}</label>
              <input value={v.department} onChange={(e) => set("department", e.target.value)} className={INP} />
            </div>
          </>)}

          {section(<MapPin />, s.t("sec_placement", "Placement"), <>
            <div>
              <label className={LBL}>{s.t("country", "Country")} *</label>
              <select value={v.countryId} disabled={lock.countryLocked} data-testid="hra-country"
                onChange={(e) => setV((p) => ({ ...p, countryId: e.target.value, countryBranchId: "", cityBranchId: "", salaryCurrency: "", annualLeaveDays: "", sickLeaveDays: "", dutyStartTime: "", dutyEndTime: "", workingDays: [], salaryExpenseAccountId: "", employeePayableAccountId: "" }))}
                className={cn(INP, err("err_country"))}>
                <option value="">{s.t("select_country", "Select country")}</option>
                {countries.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className={LBL}>{s.t("main_branch", "Main branch")} *</label>
              <select value={v.countryBranchId} disabled={lock.branchLocked || !v.countryId} onChange={(e) => setV((p) => ({ ...p, countryBranchId: e.target.value, cityBranchId: "" }))} className={cn(INP, err("err_branch"))}>
                <option value="">{s.t("select_branch", "Select branch")}</option>
                {mainBranches.map((b) => <option key={b.id} value={b.id}>{branchLabel(b)}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={LBL}>{s.t("city_branch", "City branch")}</label>
              <select value={v.cityBranchId} disabled={lock.branchLocked || !v.countryId} onChange={(e) => {
                const cb = visibleCityBranches.find((x) => x.id === e.target.value);
                setV((p) => ({ ...p, cityBranchId: e.target.value, countryBranchId: cb?.country_branch_id || p.countryBranchId }));
              }} className={INP}>
                <option value="">{s.t("no_city_branch", "— Main branch only —")}</option>
                {visibleCityBranches.map((b) => <option key={b.id} value={b.id}>{branchLabel(b)}</option>)}
              </select>
            </div>
          </>, <span className="text-[10.5px] font-bold text-slate-500">{lock.level === "super" ? s.t("scope_super", "Super Admin — any country") : lock.level === "country" ? s.t("scope_country", "Country Admin — own country") : s.t("scope_branch", "Branch — own branch")}</span>)}

          {section(<Landmark />, s.t("sec_pay", "Pay"), <>
            <div>
              <label className={LBL}>{s.t("monthly_salary", "Monthly salary")} *</label>
              <input type="number" min={0} step="0.01" inputMode="decimal" dir="ltr" value={v.basicSalary} onChange={(e) => set("basicSalary", e.target.value)} className={cn(INP, "text-end tabular-nums", err("err_salary"))} data-testid="hra-salary" />
            </div>
            <div>
              <label className={LBL}>{s.t("currency", "Currency")} *</label>
              <input value={v.salaryCurrency} maxLength={3} dir="ltr" onChange={(e) => set("salaryCurrency", e.target.value.toUpperCase().replace(/[^A-Z]/g, ""))} className={cn(INP, "font-mono uppercase", err("err_currency"))} />
            </div>
            <div className="sm:col-span-2">
              <label className={LBL}>{s.t("expense_account", "Salary expense account (DR)")} *</label>
              {ledgerSelect("expense")}
            </div>
            <div className="sm:col-span-2">
              <label className={LBL}>{s.t("employee_account", "Employee account (CR)")} *</label>
              {ledgerSelect("employee")}
            </div>
            <p className="m-0 self-end text-[10.5px] font-semibold leading-snug text-slate-500 sm:col-span-2">
              {s.t("posting_hint", "On salary posting: DR the salary expense account, CR the employee account, for the monthly salary in this currency.")}
            </p>
          </>)}

          {section(<Umbrella />, s.t("sec_leave", "Leave"), <>
            <div>
              <label className={LBL}>{s.t("annual_leave", "Annual leave (days / year)")} *</label>
              <input type="number" min={0} max={366} step="0.5" dir="ltr" value={v.annualLeaveDays} onChange={(e) => set("annualLeaveDays", e.target.value)} className={cn(INP, "text-end tabular-nums", err("err_leave"))} />
            </div>
            <div>
              <label className={LBL}>{s.t("sick_leave", "Sick leave (days / year)")} *</label>
              <input type="number" min={0} max={366} step="0.5" dir="ltr" value={v.sickLeaveDays} onChange={(e) => set("sickLeaveDays", e.target.value)} className={cn(INP, "text-end tabular-nums", err("err_leave"))} />
            </div>
            <div className="sm:col-span-2 self-end text-[10.5px] font-semibold text-slate-500">
              {rules ? `${s.t("probation", "Probation (months)")}: ${rules.probationMonths} · ${s.t("compliance", "Payroll compliance")}: ${rules.payrollCompliance.join(", ") || "—"}` : null}
            </div>
          </>, ruleChip)}

          {section(<CalendarClock />, s.t("sec_duty", "Duty"), <>
            <div>
              <label className={LBL}>{s.t("start_date", "Working start date")} *</label>
              <input type="date" dir="ltr" value={v.joiningDate} onChange={(e) => set("joiningDate", e.target.value)} className={cn(INP, err("err_start_date"))} />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className={LBL}>{s.t("duty_from", "Duty from")} *</label>
                <input type="time" dir="ltr" value={v.dutyStartTime} onChange={(e) => set("dutyStartTime", e.target.value)} className={cn(INP, err("err_duty_time"))} />
              </div>
              <div>
                <label className={LBL}>{s.t("duty_to", "Duty to")} *</label>
                <input type="time" dir="ltr" value={v.dutyEndTime} onChange={(e) => set("dutyEndTime", e.target.value)} className={cn(INP, err("err_duty_time"))} />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className={LBL}>{s.t("working_days", "Working days")} * <span className="font-semibold text-slate-400">· {hours} {s.t("hours_per_day", "hours / day")}</span></label>
              <div className={cn("flex flex-wrap gap-1", has("err_working_days") && "rounded-lg ring-1 ring-rose-400")}>
                {WEEK_DAYS.map((d) => (
                  <button key={d} type="button" onClick={() => toggleDay(d)} aria-pressed={v.workingDays.includes(d)} data-testid={`hra-day-${d}`}
                    className={cn("h-8 min-w-[42px] rounded-lg border px-1.5 text-[11px] font-black", v.workingDays.includes(d) ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300")}>
                    {s.t(`day_${d.toLowerCase()}`, d)}
                  </button>
                ))}
              </div>
            </div>
          </>)}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
          <button type="button" onClick={onClose} className="h-8 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">{s.t("cancel", "Cancel")}</button>
          <button type="button" onClick={() => void save()} disabled={saving} data-testid="hra-save"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-extrabold text-white hover:bg-blue-700 disabled:opacity-60">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}{s.t("save", "Save Employee")}
          </button>
        </footer>
      </div>
    </div>
  );
  return createPortal(node, document.body);
}

export const ERROR_FALLBACK: Record<FormErrorKey, string> = {
  err_person: "Select the person (Person Master).",
  err_country: "Select the country.",
  err_branch: "Select the branch.",
  err_salary: "Enter a monthly salary greater than zero.",
  err_currency: "Enter the 3-letter salary currency.",
  err_expense_account: "Select or create the salary expense account.",
  err_employee_account: "Select or create the employee account (different from the expense account).",
  err_leave: "Leave days must be between 0 and 366.",
  err_start_date: "Enter the working start date.",
  err_duty_time: "Enter the duty from and to time.",
  err_working_days: "Select at least one working day.",
};
