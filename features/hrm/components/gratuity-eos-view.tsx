"use client";

/**
 * Gratuity & End-of-Service — per-country rule bands (hr_country_rules → code defaults).
 *   Register tab: every employee in the login's scope with the gratuity accrued as of a date (display only).
 *   Calculator: employee + leaving date + reason → band-by-band breakdown → A4 settlement print.
 *   Final settlements tab: the existing settlement worksheets (unchanged behaviour).
 * The register and calculator NEVER post to a ledger / Roznamcha.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Banknote, Calculator, Loader2, Printer, Scale, Users, X, Coins } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet } from "@/lib/api/client";
import type { ErpScope } from "@/lib/hooks/use-erp-scope";
import { LEAVING_REASONS, type GratuityRule, type LeavingReason } from "@/lib/hr/country-rule-defaults";
import { computeGratuity, type GratuityResult } from "@/lib/hr/gratuity-bands";
import { openUniversalPrintReport } from "@/lib/reports/universal-print-engine";
import { DemoChip, DemoListBar, DemoTablePanel } from "@/components/design/demo-kit";
import { HrCards, HrChip, HrTopBar, downloadCsv, hrTable, rgNum, rgTd, rgTh, useHrPrintMenu } from "./hr-d-page-kit";
import { GratuitySettlementView } from "./gratuity-settlement-view";
import type { CountryRuleRow } from "./hr-country-rules-view";
import { bandText } from "./hr-country-rules-view";
import { cn } from "@/lib/utils";

export type GratuityEmployee = {
  id: string; employee_code: string; name: string; designation?: string | null; status?: string | null;
  joining_date: string | null; basic_salary: number | string | null; monthly_salary: number | string | null; currency: string | null;
  country_id: string | null; country_name: string | null; country_code: string | null; branch_name: string | null;
};

const INP = "w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-blue-500 dark:border-slate-700 dark:bg-slate-800";
const fmt = (n: number) => new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);
const today = () => new Date().toISOString().slice(0, 10);
const dateOnly = (v: unknown) => (v ? String(v).slice(0, 10) : "");

export function salaryFor(e: GratuityEmployee, rule: GratuityRule): number {
  const basic = Number(e.basic_salary) || 0, gross = Number(e.monthly_salary) || 0;
  return rule.basis === "gross" ? (gross || basic) : (basic || gross);
}

export function GratuityEosView({ lang, initial, scopeOverride, initialCalc }: {
  lang?: string;
  initial?: { employees: GratuityEmployee[]; rules: CountryRuleRow[] };
  scopeOverride?: ErpScope;
  /** static preview only: open the calculator for this employee */
  initialCalc?: { employeeId: string; leavingDate: string; reason: LeavingReason };
}) {
  const d = useErpScreen("hrd", lang);
  const [employees, setEmployees] = useState<GratuityEmployee[]>(initial?.employees ?? []);
  const [rules, setRules] = useState<CountryRuleRow[]>(initial?.rules ?? []);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"register" | "settlements">("register");
  const [search, setSearch] = useState("");
  const [asOf, setAsOf] = useState(initialCalc?.leavingDate ?? today());
  const [scoped, setScoped] = useState<GratuityEmployee[]>(initial?.employees ?? []);
  const [onlyEligible, setOnlyEligible] = useState(false);
  const [calc, setCalc] = useState<{ employeeId: string; leavingDate: string; reason: LeavingReason } | null>(initialCalc ?? null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await apiGet<{ employees: GratuityEmployee[]; rules: CountryRuleRow[] }>("/api/erp/hr/gratuity/calculator");
      setEmployees(r.employees ?? []);
      setRules(r.rules ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { if (!initial) void load(); }, [initial, load]);

  const ruleFor = useCallback((countryId: string | null) => rules.find((r) => r.country_id === countryId) ?? null, [rules]);

  const lines = useMemo(() => scoped.map((e) => {
    const rr = ruleFor(e.country_id);
    const rule = rr?.gratuity_rule ?? { bands: [] };
    const salary = salaryFor(e, rule);
    const res = computeGratuity({ joinDate: dateOnly(e.joining_date), leavingDate: asOf, monthlySalary: salary, reason: "end_of_contract", rule });
    return { e, rr, rule, salary, res, currency: e.currency || rr?.currency || "" };
  }), [scoped, ruleFor, asOf]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lines.filter((l) => (!q || `${l.e.name} ${l.e.employee_code} ${l.e.country_name ?? ""} ${l.e.branch_name ?? ""}`.toLowerCase().includes(q)) && (!onlyEligible || l.res.eligible));
  }, [lines, search, onlyEligible]);

  const stats = useMemo(() => {
    const byCur = new Map<string, number>();
    for (const l of lines) if (l.res.total > 0) byCur.set(l.currency || "—", (byCur.get(l.currency || "—") ?? 0) + l.res.total);
    const countries = new Set(lines.map((l) => l.e.country_id).filter(Boolean));
    const saved = new Set(lines.filter((l) => l.rr?.source === "saved").map((l) => l.e.country_id));
    return {
      total: lines.length, eligible: lines.filter((l) => l.res.eligible).length, noJoin: lines.filter((l) => !l.e.joining_date).length,
      byCur: [...byCur.entries()], countries: countries.size, saved: saved.size,
    };
  }, [lines]);

  const statusOf = (l: (typeof lines)[number]) => !l.e.joining_date ? { tone: "slate" as const, label: d.t("st_no_join_date", "No joining date") }
    : !l.rule.bands.length ? { tone: "slate" as const, label: d.t("st_no_rule", "No rule for country") }
    : l.res.eligible ? { tone: "green" as const, label: d.t("st_eligible", "Eligible") } : { tone: "amber" as const, label: d.t("st_not_yet", "Below minimum service") };

  const printConfig = () => ({
    moduleType: "hr_payroll" as const,
    reportType: "register" as const,
    title: d.t("grat_register_title", "Gratuity & End-of-Service Register"),
    subtitle: `${d.t("as_of", "As of")} ${asOf} · ${d.t("display_only", "Display only — not posted to any ledger")}`,
    lang: d.lang,
    orientation: "landscape" as const,
    kpis: [
      { label: d.t("card_employees", "Employees"), value: `${stats.eligible} / ${stats.total}`, color: "blue" as const },
      ...stats.byCur.map(([c, v]) => ({ label: `${d.t("card_accrued", "Accrued gratuity")} ${c}`, value: fmt(v), color: "purple" as const })),
    ],
    columns: [
      { key: "emp", label: d.t("col_employee", "Employee") },
      { key: "place", label: d.t("col_country_branch", "Country / Branch") },
      { key: "join", label: d.t("col_join_date", "Joining date") },
      { key: "years", label: d.t("col_service_years", "Service (years)"), align: "right" as const },
      { key: "salary", label: d.t("col_salary_basis", "Salary (basis)"), align: "right" as const },
      { key: "rule", label: d.t("col_gratuity_rule", "Gratuity rule") },
      { key: "days", label: d.t("col_days", "Days"), align: "right" as const },
      { key: "amount", label: d.t("col_accrued", "Accrued gratuity"), align: "right" as const },
      { key: "status", label: d.t("col_status", "Status") },
    ],
    rows: visible.map((l) => ({
      emp: `${l.e.name} (${l.e.employee_code})`, place: [l.e.country_name, l.e.branch_name].filter(Boolean).join(" / "), join: dateOnly(l.e.joining_date) || "—",
      years: l.res.serviceYears.toFixed(2), salary: `${l.currency} ${fmt(l.salary)}`, rule: l.rule.bands.map((b) => bandText(b, d)).join(" · ") || "—",
      days: l.res.totalDays.toFixed(2), amount: `${l.currency} ${fmt(l.res.total)}`, status: statusOf(l).label,
    })),
  });

  useHrPrintMenu(d.lang, {
    config: printConfig,
    onExport: () => { const c = printConfig(); downloadCsv("gratuity-register.csv", c.columns.map((x) => x.label), c.rows.map((r) => c.columns.map((x) => (r as Record<string, unknown>)[x.key]))); },
  });

  return (
    <section dir={d.dir} className="space-y-3" data-testid="gratuity-eos">
      <HrTopBar title={d.t("grat_title", "Gratuity & End-of-Service")} icon={<Banknote />} lang={d.lang} rows={employees}
        getCountry={(e) => e.country_name} getBranch={(e) => e.branch_name} scopeOverride={scopeOverride}
        search={search} onSearch={setSearch} searchPlaceholder={d.t("grat_search", "Search employee, code, country, branch…")} onScopeRows={setScoped} testId="grat-top">
        <button type="button" onClick={() => setCalc({ employeeId: visible[0]?.e.id ?? "", leavingDate: asOf, reason: "resignation" })} data-testid="grat-open-calc"
          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-[9px] bg-white px-3 text-xs font-bold text-indigo-800 hover:bg-white/90">
          <Calculator className="h-3.5 w-3.5" />{d.t("open_calculator", "Calculator")}
        </button>
      </HrTopBar>

      <HrCards cards={[
        { title: d.t("card_employees", "Employees"), sub: d.t("card_employees_sub", "Eligible / employees in your scope"), icon: <Users />, value: `${stats.eligible} / ${stats.total}`,
          note: stats.noJoin ? `${stats.noJoin} ${d.t("card_no_join", "without joining date")}` : undefined, onClick: () => setOnlyEligible((v) => !v), active: onlyEligible, testId: "grat-card-emp" },
        { title: d.t("card_accrued", "Accrued gratuity"), sub: `${d.t("as_of", "As of")} ${asOf}`, icon: <Coins />,
          value: stats.byCur.length ? <span className="block space-y-0.5">{stats.byCur.map(([c, v]) => <span key={c} className="block text-[clamp(15px,1.5vw,21px)]" dir="ltr">{c} {fmt(v)}</span>)}</span> : "0.00",
          note: d.t("display_only", "Display only — not posted to any ledger"), testId: "grat-card-accrued" },
        { title: d.t("card_rules_used", "Country rules used"), sub: d.t("card_rules_used_sub", "Countries with saved rules / countries in register"), icon: <Scale />, value: `${stats.saved} / ${stats.countries}`,
          note: d.t("rules_disclaimer_short", "Verify against current local law"), testId: "grat-card-rules" },
      ]} />

      {error ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p> : null}

      <DemoTablePanel>
        <DemoListBar title={tab === "register" ? d.t("grat_register", "End-of-service register") : d.t("grat_final_settlements", "Final settlements")} count={tab === "register" ? visible.length : undefined} testId="grat-list-bar">
          <DemoChip on={tab === "register"} onClick={() => setTab("register")} testId="grat-tab-register">{d.t("grat_register", "End-of-service register")}</DemoChip>
          <DemoChip on={tab === "settlements"} onClick={() => setTab("settlements")} testId="grat-tab-settlements">{d.t("grat_final_settlements", "Final settlements")}</DemoChip>
          {tab === "register" ? (
            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-white">{d.t("as_of", "As of")}
              <input type="date" value={asOf} onChange={(e) => setAsOf(e.target.value || today())} className="h-[30px] rounded-full border-0 px-2.5 text-xs font-bold text-slate-900" />
            </label>
          ) : null}
        </DemoListBar>
        {tab === "settlements" ? <div className="p-2"><GratuitySettlementView lang={d.lang} embedded /></div> : (
          <div className="overflow-x-auto">
            <table className={hrTable}>
              <thead><tr>
                <th className={cn(rgTh, "w-10 text-center")}>#</th>
                <th className={rgTh}>{d.t("col_employee", "Employee")}</th>
                <th className={rgTh}>{d.t("col_country_branch", "Country / Branch")}</th>
                <th className={rgTh}>{d.t("col_join_date", "Joining date")}</th>
                <th className={cn(rgTh, "text-end")}>{d.t("col_service_years", "Service (years)")}</th>
                <th className={cn(rgTh, "text-end")}>{d.t("col_salary_basis", "Salary (basis)")}</th>
                <th className={rgTh}>{d.t("col_gratuity_rule", "Gratuity rule")}</th>
                <th className={cn(rgTh, "text-end")}>{d.t("col_days", "Days")}</th>
                <th className={cn(rgTh, "text-end")}>{d.t("col_accrued", "Accrued gratuity")}</th>
                <th className={rgTh}>{d.t("col_status", "Status")}</th>
                <th className={cn(rgTh, "text-center")}>{d.t("col_actions", "Actions")}</th>
              </tr></thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={11} className={cn(rgTd, "py-10 text-center")}><Loader2 className="mx-auto h-4 w-4 animate-spin text-slate-400" /></td></tr>
                ) : visible.length === 0 ? (
                  <tr><td colSpan={11} className={cn(rgTd, "py-10 text-center text-slate-400")}>{d.t("grat_empty", "No employees in your scope.")}</td></tr>
                ) : visible.map((l, i) => {
                  const st = statusOf(l);
                  return (
                    <tr key={l.e.id} className="hover:bg-blue-50/40 dark:hover:bg-slate-800/40" data-testid="grat-row">
                      <td className={cn(rgTd, "text-center font-mono text-slate-400")}>{i + 1}</td>
                      <td className={rgTd}><b>{l.e.name}</b><small className="block font-mono text-[10.5px] text-slate-500" dir="ltr">{l.e.employee_code}{l.e.designation ? ` · ${l.e.designation}` : ""}</small></td>
                      <td className={rgTd}>{l.e.country_name ?? "—"}<small className="block text-[10.5px] text-slate-500">{l.e.branch_name ?? ""}</small></td>
                      <td className={cn(rgTd, "font-mono")} dir="ltr">{dateOnly(l.e.joining_date) || "—"}</td>
                      <td className={cn(rgTd, rgNum)}>{l.res.serviceYears.toFixed(2)}</td>
                      <td className={cn(rgTd, rgNum)} dir="ltr">{fmt(l.salary)} <small className="text-slate-500">{l.currency}</small><small className="block text-[10px] text-slate-500">{l.rule.basis === "gross" ? d.t("basis_gross", "Gross salary") : d.t("basis_basic", "Basic salary")}</small></td>
                      <td className={rgTd}>{l.rule.bands.length ? l.rule.bands.map((b, k) => <span key={k} className="block whitespace-nowrap">{bandText(b, d)}</span>) : "—"}</td>
                      <td className={cn(rgTd, rgNum)}>{l.res.totalDays.toFixed(2)}</td>
                      <td className={cn(rgTd, rgNum, "font-bold")} dir="ltr">{fmt(l.res.total)} <small className="text-slate-500">{l.currency}</small>{l.res.capped ? <small className="block text-[10px] text-amber-600">{d.t("capped", "Capped")}</small> : null}</td>
                      <td className={rgTd}><HrChip tone={st.tone}>{st.label}</HrChip></td>
                      <td className={cn(rgTd, "text-center")}>
                        <button type="button" onClick={() => setCalc({ employeeId: l.e.id, leavingDate: asOf, reason: "resignation" })} className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          <Calculator className="h-3 w-3" />{d.t("calculate", "Calculate")}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </DemoTablePanel>

      {calc ? <GratuityCalculator d={d} employees={scoped} ruleFor={ruleFor} value={calc} onChange={setCalc} onClose={() => setCalc(null)} /> : null}
    </section>
  );
}

export function gratuitySettlementPrint(d: ReturnType<typeof useErpScreen>, e: GratuityEmployee, rr: CountryRuleRow | null, rule: GratuityRule, salary: number, currency: string, leavingDate: string, reason: string, res: GratuityResult) {
  const reasonLabel = d.t(`reason_${reason}`, reason);
  return {
    moduleType: "hr_payroll" as const,
    reportType: "single_document" as const,
    title: d.t("settlement_title", "End-of-Service Gratuity Settlement"),
    subtitle: `${e.name} · ${e.employee_code}`,
    documentNo: `EOS-${e.employee_code}-${leavingDate}`,
    lang: d.lang,
    orientation: "portrait" as const,
    partyDetails: { type: "employee" as const, name: e.name, code: e.employee_code, departmentOrBranch: [e.country_name, e.branch_name].filter(Boolean).join(" / "), designationOrContact: e.designation ?? undefined },
    filters: [
      { label: d.t("col_join_date", "Joining date"), value: dateOnly(e.joining_date) || "—" },
      { label: d.t("leaving_date", "Leaving date"), value: leavingDate },
      { label: d.t("leaving_reason", "Leaving reason"), value: reasonLabel },
      { label: d.t("service", "Service"), value: `${res.serviceDays} ${d.t("days", "days")} (${res.serviceYears.toFixed(4)} ${d.t("yrs", "yrs")})` },
      { label: d.t("col_salary_basis", "Salary (basis)"), value: `${currency} ${fmt(salary)} · ${rule.basis === "gross" ? d.t("basis_gross", "Gross salary") : d.t("basis_basic", "Basic salary")}` },
      { label: d.t("daily_wage", "Daily wage"), value: `${currency} ${fmt(res.dailyWage)} (÷ ${rule.month_days ?? 30})` },
      { label: d.t("rule_source", "Rule source"), value: `${e.country_name ?? "—"} · ${rr?.source === "saved" ? d.t("src_saved", "Saved") : d.t("src_default", "Default — verify against current local law")}` },
    ],
    columns: [
      { key: "band", label: d.t("col_band", "Band") },
      { key: "years", label: d.t("col_years_in_band", "Years in band"), align: "right" as const },
      { key: "dpy", label: d.t("band_days", "Days per year"), align: "right" as const },
      { key: "days", label: d.t("col_days", "Days"), align: "right" as const },
      { key: "amount", label: `${d.t("col_amount", "Amount")} (${currency})`, align: "right" as const },
    ],
    rows: [
      ...res.bands.map((b) => ({ band: b.toYears == null ? `${b.fromYears}+ ${d.t("yrs", "yrs")}` : `${b.fromYears}–${b.toYears} ${d.t("yrs", "yrs")}`, years: b.yearsInBand.toFixed(4), dpy: b.daysPerYear, days: b.days.toFixed(2), amount: fmt(b.amount) })),
      { band: d.t("gross_gratuity", "Gross gratuity"), years: "", dpy: "", days: res.totalDays.toFixed(2), amount: fmt(res.grossAmount) },
      { band: d.t("reason_factor", "Reason factor"), years: "", dpy: "", days: "", amount: `× ${res.factor}` },
      ...(res.capAmount != null ? [{ band: `${d.t("cap", "Cap")} (${rule.cap_months} ${d.t("months_short", "months")})`, years: "", dpy: "", days: "", amount: fmt(res.capAmount) }] : []),
    ],
    totals: { band: d.t("net_gratuity", "Gratuity payable"), amount: `${currency} ${fmt(res.total)}` } as Record<string, string | number>,
    notes: `${d.t("display_only", "Display only — not posted to any ledger")}. ${d.t("rules_disclaimer", "Starting values are company defaults — verify against current local law. Not legal advice.")}`,
    showSignatures: true,
    signatureBlocks: [{ title: d.t("sig_prepared", "Prepared by") }, { title: d.t("sig_hr", "HR Manager") }, { title: d.t("sig_employee", "Employee") }],
  };
}

function GratuityCalculator({ d, employees, ruleFor, value, onChange, onClose }: {
  d: ReturnType<typeof useErpScreen>;
  employees: GratuityEmployee[];
  ruleFor: (countryId: string | null) => CountryRuleRow | null;
  value: { employeeId: string; leavingDate: string; reason: LeavingReason };
  onChange: (v: { employeeId: string; leavingDate: string; reason: LeavingReason }) => void;
  onClose: () => void;
}) {
  const e = employees.find((x) => x.id === value.employeeId) ?? null;
  const rr = e ? ruleFor(e.country_id) : null;
  const rule: GratuityRule = useMemo(() => rr?.gratuity_rule ?? { bands: [] }, [rr]);
  const [salaryOverride, setSalaryOverride] = useState<string>("");
  useEffect(() => { setSalaryOverride(""); }, [value.employeeId]);
  const salary = salaryOverride !== "" ? Number(salaryOverride) || 0 : e ? salaryFor(e, rule) : 0;
  const currency = e?.currency || rr?.currency || "";
  const res = useMemo(() => computeGratuity({ joinDate: dateOnly(e?.joining_date), leavingDate: value.leavingDate, monthlySalary: salary, reason: value.reason, rule }), [e, value.leavingDate, value.reason, salary, rule]);
  const print = () => { if (e) openUniversalPrintReport({ ...gratuitySettlementPrint(d, e, rr, rule, salary, currency, value.leavingDate, value.reason, res), autoPrint: false }); };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-3 sm:p-6" onClick={onClose}>
      <div dir={d.dir} role="dialog" aria-modal="true" className="w-full max-w-[794px] rounded-2xl bg-white p-4 shadow-2xl dark:bg-slate-900 sm:p-5" onClick={(ev) => ev.stopPropagation()} data-testid="grat-calc">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
          <Calculator className="h-4 w-4 text-blue-600" />
          <h3 className="m-0 flex-1 text-sm font-black text-slate-900 dark:text-slate-100">{d.t("calc_title", "Gratuity calculator")}</h3>
          <button type="button" onClick={print} disabled={!e} data-testid="grat-calc-print" className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-700 disabled:opacity-50"><Printer className="h-3.5 w-3.5" />{d.t("print_settlement", "Print A4 settlement")}</button>
          <button type="button" onClick={onClose} aria-label={d.t("close", "Close")} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-4">
          <label className="block sm:col-span-2"><span className="mb-1 block text-[11px] font-bold text-slate-500">{d.t("col_employee", "Employee")}</span>
            <select value={value.employeeId} onChange={(ev) => onChange({ ...value, employeeId: ev.target.value })} className={INP} data-testid="grat-calc-emp">
              <option value="">{d.t("select_employee", "Select employee…")}</option>
              {employees.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.employee_code})</option>)}
            </select>
          </label>
          <label className="block"><span className="mb-1 block text-[11px] font-bold text-slate-500">{d.t("leaving_date", "Leaving date")}</span>
            <input type="date" value={value.leavingDate} onChange={(ev) => onChange({ ...value, leavingDate: ev.target.value || today() })} className={INP} />
          </label>
          <label className="block"><span className="mb-1 block text-[11px] font-bold text-slate-500">{d.t("leaving_reason", "Leaving reason")}</span>
            <select value={value.reason} onChange={(ev) => onChange({ ...value, reason: ev.target.value as LeavingReason })} className={INP}>
              {LEAVING_REASONS.map((r) => <option key={r} value={r}>{d.t(`reason_${r}`, r)}</option>)}
            </select>
          </label>
        </div>

        {e ? (
          <>
            <table className={cn(hrTable, "mt-3")}>
              <tbody>
                <tr><th className={rgTh}>{d.t("col_join_date", "Joining date")}</th><td className={cn(rgTd, "font-mono")} dir="ltr">{dateOnly(e.joining_date) || "—"}</td>
                  <th className={rgTh}>{d.t("service", "Service")}</th><td className={rgTd}>{res.serviceDays} {d.t("days", "days")} · {res.serviceYears.toFixed(4)} {d.t("yrs", "yrs")}</td></tr>
                <tr><th className={rgTh}>{d.t("col_salary_basis", "Salary (basis)")}</th>
                  <td className={rgTd}><input type="number" value={salaryOverride !== "" ? salaryOverride : String(salary)} onChange={(ev) => setSalaryOverride(ev.target.value)} className={cn(INP, "max-w-[160px]")} dir="ltr" /> <small className="text-slate-500">{currency} · {rule.basis === "gross" ? d.t("basis_gross", "Gross salary") : d.t("basis_basic", "Basic salary")}</small></td>
                  <th className={rgTh}>{d.t("daily_wage", "Daily wage")}</th><td className={rgTd} dir="ltr">{currency} {fmt(res.dailyWage)} <small className="text-slate-500">(÷ {rule.month_days ?? 30})</small></td></tr>
                <tr><th className={rgTh}>{d.t("rule_source", "Rule source")}</th>
                  <td className={rgTd} colSpan={3}>{e.country_name ?? "—"} · <HrChip tone={rr?.source === "saved" ? "green" : "amber"}>{rr?.source === "saved" ? d.t("src_saved", "Saved") : d.t("src_default", "Default — verify against current local law")}</HrChip>
                    {rule.min_service_years ? <small className="ms-2 text-slate-500">{d.t("f_min_service", "Minimum service (years)")}: {rule.min_service_years}</small> : null}</td></tr>
              </tbody>
            </table>

            <table className={cn(hrTable, "mt-3")} data-testid="grat-calc-bands">
              <thead><tr>
                <th className={rgTh}>{d.t("col_band", "Band")}</th>
                <th className={cn(rgTh, "text-end")}>{d.t("col_years_in_band", "Years in band")}</th>
                <th className={cn(rgTh, "text-end")}>{d.t("band_days", "Days per year")}</th>
                <th className={cn(rgTh, "text-end")}>{d.t("col_days", "Days")}</th>
                <th className={cn(rgTh, "text-end")}>{d.t("col_amount", "Amount")} ({currency})</th>
              </tr></thead>
              <tbody>
                {res.bands.length === 0 ? <tr><td colSpan={5} className={cn(rgTd, "py-4 text-center text-slate-400")}>{d.t("st_no_rule", "No rule for country")}</td></tr> : res.bands.map((b, i) => (
                  <tr key={i}>
                    <td className={rgTd}>{b.toYears == null ? `${b.fromYears}+ ${d.t("yrs", "yrs")}` : `${b.fromYears}–${b.toYears} ${d.t("yrs", "yrs")}`}</td>
                    <td className={cn(rgTd, rgNum)}>{b.yearsInBand.toFixed(4)}</td>
                    <td className={cn(rgTd, rgNum)}>{b.daysPerYear}</td>
                    <td className={cn(rgTd, rgNum)}>{b.days.toFixed(2)}</td>
                    <td className={cn(rgTd, rgNum)}>{fmt(b.amount)}</td>
                  </tr>
                ))}
                <tr><td className={cn(rgTd, "font-bold")} colSpan={3}>{d.t("gross_gratuity", "Gross gratuity")}</td><td className={cn(rgTd, rgNum, "font-bold")}>{res.totalDays.toFixed(2)}</td><td className={cn(rgTd, rgNum, "font-bold")}>{fmt(res.grossAmount)}</td></tr>
                <tr><td className={rgTd} colSpan={4}>{d.t("reason_factor", "Reason factor")} — {d.t(`reason_${value.reason}`, value.reason)}</td><td className={cn(rgTd, rgNum)}>× {res.factor}</td></tr>
                {res.capAmount != null ? <tr><td className={rgTd} colSpan={4}>{d.t("cap", "Cap")} ({rule.cap_months} {d.t("months_short", "months")}){res.capped ? ` — ${d.t("capped", "Capped")}` : ""}</td><td className={cn(rgTd, rgNum)}>{fmt(res.capAmount)}</td></tr> : null}
                <tr className="bg-emerald-50 dark:bg-emerald-950/30"><td className={cn(rgTd, "font-black")} colSpan={4}>{d.t("net_gratuity", "Gratuity payable")}{!res.eligible ? ` — ${d.t("st_not_yet", "Below minimum service")}` : ""}</td><td className={cn(rgTd, rgNum, "font-black")} data-testid="grat-calc-total" dir="ltr">{currency} {fmt(res.total)}</td></tr>
              </tbody>
            </table>
            <p className="mt-2 text-[11px] font-medium text-slate-500">{d.t("display_only", "Display only — not posted to any ledger")}. {d.t("rules_disclaimer", "Starting values are company defaults — verify against current local law. Not legal advice.")}</p>
          </>
        ) : <p className="mt-4 text-center text-xs text-slate-400">{d.t("select_employee", "Select employee…")}</p>}
      </div>
    </div>
  );
}
