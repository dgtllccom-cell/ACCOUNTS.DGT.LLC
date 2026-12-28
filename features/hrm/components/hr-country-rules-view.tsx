"use client";

/**
 * HR Country Rules — one row per country in the login's scope (Super Admin: every country; Country Admin: own country).
 * Work week, daily hours, duty time, leave, probation, gratuity bands, payroll compliance, currency and the employee KYC
 * document list. Unsaved countries show the code defaults, labelled "default — verify against current local law".
 * Saved in hr_country_rules (migration 20261302). Nothing here posts to a ledger.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Globe2, Loader2, Pencil, Plus, Scale, ShieldAlert, Trash2, Landmark } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet, apiPut } from "@/lib/api/client";
import type { ErpScope } from "@/lib/hooks/use-erp-scope";
import { KYC_DOC_CODES, kycDocLabelKey, type GratuityBand, type GratuityRule, type HrCountryRuleRecord } from "@/lib/hr/country-rule-defaults";
import { HrCards, HrChip, HrTopBar, downloadCsv, hrTable, useHrPrintMenu } from "./hr-d-page-kit";
import { HrPager, useHrPager, HrAlert, HrModal, HrPage, HrStateRow, hrBtnPrimary, hrBtnSecondary, hrInput, hrLabel, hrNum, hrRowBtn, hrSub, hrTableWrap, hrTd, hrTh, hrTr } from "./hr-ui-kit";
import { DemoListBar, DemoTablePanel } from "@/components/design/demo-kit";
import { cn } from "@/lib/utils";

export type CountryRuleRow = HrCountryRuleRecord & { country_name: string; country_currency: string | null; updated_at: string | null };

const INP = hrInput;

export function bandText(b: GratuityBand, d: ReturnType<typeof useErpScreen>) {
  const range = b.to_years == null ? `${b.from_years}+ ${d.t("yrs", "yrs")}` : `${b.from_years}–${b.to_years} ${d.t("yrs", "yrs")}`;
  return `${range}: ${b.days_per_year} ${d.t("days_per_year", "days/yr")}`;
}

export function HrCountryRulesView({ lang, initial, scopeOverride }: {
  lang?: string;
  /** static preview only */
  initial?: { rows: CountryRuleRow[]; canEdit: boolean; tableMissing?: boolean };
  scopeOverride?: ErpScope;
}) {
  const d = useErpScreen("hrd", lang);
  const [rows, setRows] = useState<CountryRuleRow[]>(initial?.rows ?? []);
  const [canEdit, setCanEdit] = useState(initial?.canEdit ?? false);
  const [tableMissing, setTableMissing] = useState(Boolean(initial?.tableMissing));
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [scoped, setScoped] = useState<CountryRuleRow[]>(initial?.rows ?? []);
  const [sourceFilter, setSourceFilter] = useState<"" | "saved" | "default">("");
  const [editing, setEditing] = useState<CountryRuleRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await apiGet<{ rows: CountryRuleRow[]; canEdit: boolean; tableMissing: boolean }>("/api/erp/hr/country-rules");
      setRows(r.rows ?? []);
      setCanEdit(Boolean(r.canEdit));
      setTableMissing(Boolean(r.tableMissing));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { if (!initial) void load(); }, [initial, load]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scoped.filter((r) => (!q || `${r.country_name} ${r.country_code ?? ""} ${r.currency ?? ""}`.toLowerCase().includes(q))
      && (!sourceFilter || (sourceFilter === "saved" ? r.source === "saved" : r.source !== "saved")));
  }, [scoped, search, sourceFilter]);

  const pager = useHrPager(visible, 50);

  const stats = useMemo(() => ({
    total: scoped.length,
    saved: scoped.filter((r) => r.source === "saved").length,
    withGratuity: scoped.filter((r) => r.gratuity_rule.bands.some((b) => b.days_per_year > 0)).length,
    toVerify: scoped.filter((r) => r.source !== "saved").length,
    compliance: new Set(scoped.flatMap((r) => r.payroll_compliance)).size,
  }), [scoped]);

  const sourceLabel = (r: CountryRuleRow) => r.source === "saved" ? d.t("src_saved", "Saved") : r.source === "default" ? d.t("src_default", "Default — verify against current local law") : d.t("src_generic", "Not configured");
  const gratText = (r: CountryRuleRow) => {
    const g = r.gratuity_rule;
    if (!g.bands.length) return d.t("no_gratuity_rule", "No gratuity rule");
    const parts = g.bands.map((b) => bandText(b, d));
    if (g.cap_months) parts.push(`${d.t("cap", "Cap")} ${g.cap_months} ${d.t("months_short", "months")}`);
    return parts.join(" · ");
  };
  const docsText = (r: CountryRuleRow) => r.kyc_document_types.map((c) => { const k = kycDocLabelKey(r.country_code, c); return d.t(k.key, k.fallback); }).join(", ");

  const printConfig = () => ({
    moduleType: "register" as const,
    reportType: "register" as const,
    title: d.t("rules_title", "HR Country Rules"),
    subtitle: d.t("rules_disclaimer", "Starting values are company defaults — verify against current local law. Not legal advice."),
    lang: d.lang,
    orientation: "landscape" as const,
    kpis: [
      { label: d.t("card_countries", "Countries"), value: `${stats.saved} / ${stats.total}`, color: "blue" as const },
      { label: d.t("card_gratuity", "Gratuity rules"), value: String(stats.withGratuity), color: "purple" as const },
      { label: d.t("card_verify", "Defaults to verify"), value: String(stats.toVerify), color: "amber" as const },
    ],
    columns: [
      { key: "country", label: d.t("col_country", "Country") },
      { key: "currency", label: d.t("col_currency", "Currency") },
      { key: "week", label: d.t("col_work_week", "Work week") },
      { key: "duty", label: d.t("col_duty_time", "Duty time") },
      { key: "annual", label: d.t("col_annual_leave", "Annual leave"), align: "right" as const },
      { key: "sick", label: d.t("col_sick_leave", "Sick leave"), align: "right" as const },
      { key: "probation", label: d.t("col_probation", "Probation"), align: "right" as const },
      { key: "gratuity", label: d.t("col_gratuity_rule", "Gratuity rule") },
      { key: "compliance", label: d.t("col_payroll_compliance", "Payroll compliance") },
      { key: "docs", label: d.t("col_kyc_docs", "KYC documents") },
      { key: "source", label: d.t("col_source", "Source") },
    ],
    rows: visible.map((r) => ({
      country: `${r.country_name} (${r.country_code ?? "—"})`, currency: r.currency ?? "—",
      week: `${r.work_week_days} × ${r.daily_hours} h`, duty: `${r.duty_from ?? "—"} – ${r.duty_to ?? "—"}`,
      annual: r.annual_leave_days, sick: r.sick_leave_days, probation: r.probation_months,
      gratuity: gratText(r), compliance: r.payroll_compliance.join(", ") || "—", docs: docsText(r), source: sourceLabel(r),
    })),
  });

  useHrPrintMenu(d.lang, {
    config: printConfig,
    onExport: () => {
      const c = printConfig();
      downloadCsv("hr-country-rules.csv", c.columns.map((x) => x.label), c.rows.map((r) => c.columns.map((x) => (r as Record<string, unknown>)[x.key])));
    },
  });

  return (
    <HrPage dir={d.dir} testId="hr-country-rules">
      <HrTopBar title={d.t("rules_title", "HR Country Rules")} icon={<Globe2 />} lang={d.lang} rows={rows}
        getCountry={(r) => r.country_name} getBranch={(r) => r.country_name} scopeOverride={scopeOverride}
        search={search} onSearch={setSearch} searchPlaceholder={d.t("rules_search", "Search country, code or currency…")}
        onScopeRows={setScoped} testId="hcr-top" />

      <HrCards cards={[
        { title: d.t("card_countries", "Countries"), sub: d.t("card_countries_sub", "Rules saved / countries in your scope"), icon: <Globe2 />, value: `${stats.saved} / ${stats.total}`,
          note: d.t("card_countries_note", "Offices in any of the 236 countries can be configured"), onClick: () => setSourceFilter(sourceFilter === "saved" ? "" : "saved"), active: sourceFilter === "saved", testId: "hcr-card-saved" },
        { title: d.t("card_gratuity", "Gratuity rules"), sub: d.t("card_gratuity_sub", "Countries with end-of-service bands"), icon: <Scale />, value: stats.withGratuity,
          note: `${stats.compliance} ${d.t("card_compliance_items", "payroll compliance items")}`, testId: "hcr-card-gratuity" },
        { title: d.t("card_verify", "Defaults to verify"), sub: d.t("card_verify_sub", "Using code defaults — not yet saved"), icon: <ShieldAlert />, value: stats.toVerify,
          note: d.t("rules_disclaimer_short", "Verify against current local law"), onClick: () => setSourceFilter(sourceFilter === "default" ? "" : "default"), active: sourceFilter === "default", testId: "hcr-card-verify" },
      ]} />

      {tableMissing ? <HrAlert tone="warning">{d.t("table_missing", "The HR Country Rules table is not installed yet — showing defaults. Saving needs the owner-approved migration.")}</HrAlert> : null}
      {error ? <HrAlert onClose={() => setError(null)}>{error}</HrAlert> : null}

      <DemoTablePanel>
        <DemoListBar title={d.t("rules_list", "Country rules")} count={visible.length} testId="hcr-list-bar" />
        <div className={hrTableWrap}>
          <table className={hrTable} data-testid="hcr-table">
            <thead>
              <tr>
                <th className={cn(hrTh, "w-10 text-center")}>#</th>
                <th className={hrTh}>{d.t("col_country", "Country")}</th>
                <th className={hrTh}>{d.t("col_currency", "Currency")}</th>
                <th className={hrTh}>{d.t("col_work_week", "Work week")}</th>
                <th className={hrTh}>{d.t("col_duty_time", "Duty time")}</th>
                <th className={cn(hrTh, "text-end")}>{d.t("col_annual_leave", "Annual leave")}</th>
                <th className={cn(hrTh, "text-end")}>{d.t("col_sick_leave", "Sick leave")}</th>
                <th className={cn(hrTh, "text-end")}>{d.t("col_probation", "Probation")}</th>
                <th className={hrTh}>{d.t("col_gratuity_rule", "Gratuity rule")}</th>
                <th className={hrTh}>{d.t("col_payroll_compliance", "Payroll compliance")}</th>
                <th className={hrTh}>{d.t("col_kyc_docs", "KYC documents")}</th>
                <th className={hrTh}>{d.t("col_source", "Source")}</th>
                {canEdit ? <th className={cn(hrTh, "text-center")}>{d.t("col_actions", "Actions")}</th> : null}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <HrStateRow colSpan={13} state="loading" />
              ) : visible.length === 0 ? (
                <HrStateRow colSpan={13} state="empty" text={d.t("rules_empty", "No countries in your scope.")} />
              ) : pager.rows.map((r, i) => (
                <tr key={r.country_id ?? i} className={hrTr} data-testid="hcr-row">
                  <td className={cn(hrTd, "text-center font-mono text-[11px] text-slate-400")}>{pager.offset + i + 1}</td>
                  <td className={hrTd}><b>{r.country_name}</b> <span className="font-mono text-[11px] text-slate-500" dir="ltr">{r.country_code ?? ""}</span></td>
                  <td className={cn(hrTd, "font-mono")} dir="ltr">{r.currency ?? "—"}</td>
                  <td className={hrTd}><span dir="ltr">{r.work_week_days} × {r.daily_hours} h</span><small className={hrSub}>{d.t("days_x_hours", "days × hours")}</small></td>
                  <td className={cn(hrTd, "whitespace-nowrap font-mono")} dir="ltr">{r.duty_from ?? "—"} – {r.duty_to ?? "—"}</td>
                  <td className={cn(hrTd, hrNum)}>{r.annual_leave_days} <small className="text-slate-500">{d.t("days", "days")}</small></td>
                  <td className={cn(hrTd, hrNum)}>{r.sick_leave_days} <small className="text-slate-500">{d.t("days", "days")}</small></td>
                  <td className={cn(hrTd, hrNum)}>{r.probation_months} <small className="text-slate-500">{d.t("months_short", "months")}</small></td>
                  <td className={hrTd}>
                    {r.gratuity_rule.bands.length ? r.gratuity_rule.bands.map((b, k) => <span key={k} className="block whitespace-nowrap">{bandText(b, d)}</span>) : <span className="text-slate-400">{d.t("no_gratuity_rule", "No gratuity rule")}</span>}
                    {r.gratuity_rule.cap_months ? <small className={hrSub}>{d.t("cap", "Cap")} {r.gratuity_rule.cap_months} {d.t("months_short", "months")}</small> : null}
                  </td>
                  <td className={hrTd}>{r.payroll_compliance.length ? r.payroll_compliance.map((c) => <span key={c} className="me-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] font-bold dark:bg-slate-800" dir="ltr">{c}</span>) : "—"}</td>
                  <td className={hrTd}>{docsText(r)}</td>
                  <td className={hrTd}><HrChip tone={r.source === "saved" ? "green" : r.source === "default" ? "amber" : "slate"}>{sourceLabel(r)}</HrChip></td>
                  {canEdit ? (
                    <td className={cn(hrTd, "text-center")}>
                      <button type="button" onClick={() => setEditing(r)} disabled={tableMissing} data-testid="hcr-edit"
                        className={hrRowBtn}>
                        <Pencil />{d.t("edit", "Edit")}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!loading ? <HrPager pager={pager} testId="hcr-pager" /> : null}
      </DemoTablePanel>
      <p className="px-1 text-[11px] font-medium text-slate-500">{d.t("rules_disclaimer", "Starting values are company defaults — verify against current local law. Not legal advice.")}</p>

      {editing ? <RuleEditModal d={d} row={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }} /> : null}
    </HrPage>
  );
}

function RuleEditModal({ d, row, onClose, onSaved }: { d: ReturnType<typeof useErpScreen>; row: CountryRuleRow; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    work_week_days: row.work_week_days, daily_hours: row.daily_hours, duty_from: row.duty_from ?? "", duty_to: row.duty_to ?? "",
    annual_leave_days: row.annual_leave_days, sick_leave_days: row.sick_leave_days, probation_months: row.probation_months,
    currency: row.currency ?? "", compliance: row.payroll_compliance.join(", "), docs: [...row.kyc_document_types], notes: row.notes ?? "",
  });
  const [rule, setRule] = useState<GratuityRule>(() => ({ basis: "basic", month_days: 30, min_service_years: 1, pro_rata: true, cap_months: null, ...row.gratuity_rule, bands: [...row.gratuity_rule.bands] }));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f, v: unknown) => setF((p) => ({ ...p, [k]: v }));
  const setBand = (i: number, k: keyof GratuityBand, v: string) => setRule((p) => ({ ...p, bands: p.bands.map((b, j) => j === i ? { ...b, [k]: k === "to_years" && v === "" ? null : Number(v) } : b) }));

  const save = async () => {
    setSaving(true);
    setErr(null);
    try {
      await apiPut("/api/erp/hr/country-rules", {
        countryId: row.country_id,
        work_week_days: Number(f.work_week_days), daily_hours: Number(f.daily_hours),
        duty_from: f.duty_from || null, duty_to: f.duty_to || null,
        annual_leave_days: Number(f.annual_leave_days), sick_leave_days: Number(f.sick_leave_days), probation_months: Number(f.probation_months),
        gratuity_rule: {
          ...rule,
          month_days: Number(rule.month_days) || 30, min_service_years: Number(rule.min_service_years) || 0,
          cap_months: rule.cap_months ? Number(rule.cap_months) : null,
          bands: rule.bands.map((b) => ({ from_years: Number(b.from_years) || 0, to_years: b.to_years == null ? null : Number(b.to_years), days_per_year: Number(b.days_per_year) || 0 })),
          resignation_scale: rule.resignation_scale ?? [], reason_factors: rule.reason_factors ?? {},
        },
        payroll_compliance: f.compliance.split(",").map((x) => x.trim()).filter(Boolean),
        currency: f.currency.trim() || null,
        kyc_document_types: f.docs.length ? f.docs : ["passport"],
        notes: f.notes || null,
      });
      onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <HrModal size="lg" dir={d.dir} testId="hcr-modal" icon={<Landmark />} title={<>{d.t("edit_rules_for", "Edit HR rules")} — {row.country_name}</>} onClose={onClose} closeLabel={d.t("close", "Close")}
      footer={<>
        <button type="button" onClick={onClose} className={hrBtnSecondary}>{d.t("cancel", "Cancel")}</button>
        <button type="button" onClick={() => void save()} disabled={saving} data-testid="hcr-save" className={hrBtnPrimary}>
          {saving ? <Loader2 className="animate-spin" /> : null}{d.t("save", "Save")}
        </button>
      </>}>
        <HrAlert tone="warning">{d.t("rules_disclaimer", "Starting values are company defaults — verify against current local law. Not legal advice.")}</HrAlert>
        {err ? <HrAlert className="mt-2">{err}</HrAlert> : null}

        <div className="mt-3 grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={d.t("f_work_week_days", "Work days / week")}><input type="number" step="0.5" value={f.work_week_days} onChange={(e) => set("work_week_days", e.target.value)} className={INP} /></Field>
          <Field label={d.t("f_daily_hours", "Hours / day")}><input type="number" step="0.5" value={f.daily_hours} onChange={(e) => set("daily_hours", e.target.value)} className={INP} /></Field>
          <Field label={d.t("f_duty_from", "Duty from")}><input type="time" value={f.duty_from} onChange={(e) => set("duty_from", e.target.value)} className={INP} /></Field>
          <Field label={d.t("f_duty_to", "Duty to")}><input type="time" value={f.duty_to} onChange={(e) => set("duty_to", e.target.value)} className={INP} /></Field>
          <Field label={d.t("f_annual_leave", "Annual leave (days)")}><input type="number" value={f.annual_leave_days} onChange={(e) => set("annual_leave_days", e.target.value)} className={INP} /></Field>
          <Field label={d.t("f_sick_leave", "Sick leave (days)")}><input type="number" value={f.sick_leave_days} onChange={(e) => set("sick_leave_days", e.target.value)} className={INP} /></Field>
          <Field label={d.t("f_probation", "Probation (months)")}><input type="number" step="0.5" value={f.probation_months} onChange={(e) => set("probation_months", e.target.value)} className={INP} /></Field>
          <Field label={d.t("col_currency", "Currency")}><input value={f.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} className={INP} dir="ltr" /></Field>
        </div>

        <h4 className="mb-1.5 mt-4 border-t border-slate-200 pt-3 text-xs font-extrabold text-slate-900 dark:border-slate-800 dark:text-slate-100">{d.t("col_gratuity_rule", "Gratuity rule")}</h4>
        <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <Field label={d.t("f_basis", "Salary basis")}>
            <select value={rule.basis ?? "basic"} onChange={(e) => setRule((p) => ({ ...p, basis: e.target.value as "basic" | "gross" }))} className={INP}>
              <option value="basic">{d.t("basis_basic", "Basic salary")}</option>
              <option value="gross">{d.t("basis_gross", "Gross salary")}</option>
            </select>
          </Field>
          <Field label={d.t("f_month_days", "Days in a month (daily wage)")}><input type="number" value={rule.month_days ?? 30} onChange={(e) => setRule((p) => ({ ...p, month_days: Number(e.target.value) }))} className={INP} /></Field>
          <Field label={d.t("f_min_service", "Minimum service (years)")}><input type="number" step="0.5" value={rule.min_service_years ?? 0} onChange={(e) => setRule((p) => ({ ...p, min_service_years: Number(e.target.value) }))} className={INP} /></Field>
          <Field label={d.t("f_cap_months", "Cap (months of salary, empty = none)")}><input type="number" value={rule.cap_months ?? ""} onChange={(e) => setRule((p) => ({ ...p, cap_months: e.target.value === "" ? null : Number(e.target.value) }))} className={INP} /></Field>
          <Field label={d.t("f_pro_rata", "Partial years")}>
            <select value={rule.pro_rata === false ? "no" : "yes"} onChange={(e) => setRule((p) => ({ ...p, pro_rata: e.target.value === "yes" }))} className={INP}>
              <option value="yes">{d.t("pro_rata_yes", "Pro-rata")}</option>
              <option value="no">{d.t("pro_rata_no", "Completed years only")}</option>
            </select>
          </Field>
        </div>
        <table className={cn(hrTable, "mt-2.5")}>
          <thead><tr>
            <th className={hrTh}>{d.t("band_from", "From (years)")}</th>
            <th className={hrTh}>{d.t("band_to", "To (years, empty = no limit)")}</th>
            <th className={hrTh}>{d.t("band_days", "Days per year")}</th>
            <th className={cn(hrTh, "w-10")} />
          </tr></thead>
          <tbody>
            {rule.bands.map((b, i) => (
              <tr key={i}>
                <td className={hrTd}><input type="number" step="0.5" value={b.from_years} onChange={(e) => setBand(i, "from_years", e.target.value)} className={INP} /></td>
                <td className={hrTd}><input type="number" step="0.5" value={b.to_years ?? ""} onChange={(e) => setBand(i, "to_years", e.target.value)} className={INP} /></td>
                <td className={hrTd}><input type="number" step="0.5" value={b.days_per_year} onChange={(e) => setBand(i, "days_per_year", e.target.value)} className={INP} /></td>
                <td className={cn(hrTd, "text-center")}><button type="button" aria-label={d.t("remove_band", "Remove band")} onClick={() => setRule((p) => ({ ...p, bands: p.bands.filter((_, j) => j !== i) }))} className="text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <button type="button" onClick={() => setRule((p) => { const last = p.bands[p.bands.length - 1]; return { ...p, bands: [...p.bands, { from_years: last?.to_years ?? 0, to_years: null, days_per_year: 30 }] }; })}
          className={cn(hrRowBtn, "mt-1.5 border-dashed")}><Plus />{d.t("add_band", "Add band")}</button>

        <div className="mt-4 grid grid-cols-1 gap-x-3 gap-y-2.5 sm:grid-cols-2">
          <Field label={d.t("f_compliance", "Payroll compliance (comma separated)")}><input value={f.compliance} onChange={(e) => set("compliance", e.target.value)} className={INP} dir="ltr" /></Field>
          <Field label={d.t("f_notes", "Notes")}><input value={f.notes} onChange={(e) => set("notes", e.target.value)} className={INP} /></Field>
        </div>
        <h4 className="mb-1.5 mt-4 border-t border-slate-200 pt-3 text-xs font-extrabold text-slate-900 dark:border-slate-800 dark:text-slate-100">{d.t("col_kyc_docs", "KYC documents")}</h4>
        <div className="flex flex-wrap gap-1.5">
          {KYC_DOC_CODES.map((c) => {
            const on = f.docs.includes(c);
            const k = kycDocLabelKey(row.country_code, c);
            return (
              <button key={c} type="button" aria-pressed={on} onClick={() => set("docs", on ? f.docs.filter((x) => x !== c) : [...f.docs, c])}
                className={cn("rounded-full border px-2.5 py-1 text-[11px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600/40", on ? "border-blue-600 bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200" : "border-slate-300 text-slate-600 hover:border-blue-300 dark:border-slate-700 dark:text-slate-300")}>
                {d.t(k.key, k.fallback)}
              </button>
            );
          })}
        </div>

    </HrModal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className={hrLabel}>{label}</span>{children}</label>;
}
