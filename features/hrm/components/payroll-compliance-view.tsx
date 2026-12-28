"use client";

/**
 * Payroll Compliance (was "UAE WPS & SIF") — country-neutral (owner 28-Dec-2026: the ERP is for every country, not Dubai only).
 *
 * Per country in the caller's scope: the payroll compliance checklist from the country rules (configurable entries, not legal
 * advice). A country whose checklist has a file format the ERP can produce (today: UAE WPS SIF) shows that tool right here;
 * every other country shows "no file format configured" with its list of rules. Role-scoped by the server.
 */
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, FileCheck2, Globe2, Info, Loader2, ShieldCheck } from "lucide-react";
import { DEMO_CARD_COLORS, DemoCard, DemoCards, DemoListBar, DemoTablePanel, DemoTile, DemoTileRow, DemoTopBar } from "@/components/design/demo-kit";
import { rgTd, rgTh, rgNum } from "@/components/design/register-cells";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import type { HrCountryRules, PayrollComplianceItem } from "@/lib/hr/payroll-country-rules";
import { WpsSifView } from "./wps-sif-view";

export type ComplianceCountry = {
  countryId: string;
  countryName: string;
  countryCode: string;
  employees: number;
  rules: HrCountryRules;
  items: PayrollComplianceItem[];
  configured: boolean;
};

type TT = (key: string, fallback: string) => string;

const ITEM_FALLBACK: Record<string, string> = {
  wps_sif: "WPS — Salary Information File (SIF)",
  gpssa_pension: "Pension contribution for UAE nationals (GPSSA)",
  end_of_service: "End-of-service gratuity",
  eobi: "EOBI contribution",
  provincial_social_security: "Provincial social security",
  income_tax_withholding: "Income tax withholding on salary",
  pessi: "PESSI — Punjab employees' social security",
  sessi: "SESSI — Sindh employees' social security",
  fbr_income_tax: "FBR — income tax withholding on salary",
};

export function complianceItemLabel(tt: TT, key: string): string {
  // a code the country admin added that has no label yet is shown as its own code (data, not translated)
  if (!ITEM_FALLBACK[key]) return key.replace(/_/g, " ").toUpperCase();
  return tt(`item_${key}`, ITEM_FALLBACK[key]);
}

export function ComplianceBody({ countries, tt, selected, onSelect }: { countries: ComplianceCountry[]; tt: TT; selected: string; onSelect: (id: string) => void }) {
  const employees = countries.reduce((a, c) => a + c.employees, 0);
  const withFile = countries.filter((c) => c.items.some((i) => i.fileFormat)).length;
  const configured = countries.filter((c) => c.configured).length;
  return (
    <>
      <DemoCards>
        <DemoCard testId="pcomp-card-countries" icon={<Globe2 />} color={DEMO_CARD_COLORS[0]} title={tt("card_countries", "Countries in your scope")} sub={tt("card_countries_sub", "Countries with active employees")}>
          <DemoTileRow cols={2} flushTop>
            <DemoTile color="#2563eb" label={tt("card_countries_n", "Countries")} value={countries.length} />
            <DemoTile color="#0891b2" label={tt("card_employees", "Employees")} value={employees} />
          </DemoTileRow>
        </DemoCard>
        <DemoCard testId="pcomp-card-files" icon={<FileCheck2 />} color={DEMO_CARD_COLORS[1]} title={tt("card_files", "File formats")} sub={tt("card_files_sub", "Countries where the ERP can produce the payroll file")}>
          <DemoTileRow cols={2} flushTop>
            <DemoTile color="#059669" label={tt("card_with_file", "With a file format")} value={withFile} />
            <DemoTile color="#d97706" label={tt("card_without_file", "No file format yet")} value={countries.length - withFile} />
          </DemoTileRow>
        </DemoCard>
        <DemoCard testId="pcomp-card-rules" icon={<ShieldCheck />} color={DEMO_CARD_COLORS[2]} title={tt("card_rules", "Country rules")} sub={tt("card_rules_sub", "Set by each country admin")}>
          <DemoTileRow cols={2} flushTop>
            <DemoTile color="#059669" label={tt("card_configured", "Configured")} value={configured} />
            <DemoTile color="#64748b" label={tt("card_default", "Starting values")} value={countries.length - configured} />
          </DemoTileRow>
        </DemoCard>
      </DemoCards>

      <DemoTablePanel>
        <DemoListBar title={tt("list_title", "Payroll compliance by country")} count={countries.length} />
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs" data-testid="pcomp-table">
            <thead>
              <tr>
                <th className={rgTh}>{tt("col_country", "Country")}</th>
                <th className={cn(rgTh, rgNum)}>{tt("card_employees", "Employees")}</th>
                <th className={rgTh}>{tt("col_currency", "Currency")}</th>
                <th className={rgTh}>{tt("col_items", "Compliance items")}</th>
                <th className={rgTh}>{tt("col_file", "File format")}</th>
                <th className={rgTh}>{tt("col_source", "Rules")}</th>
              </tr>
            </thead>
            <tbody>
              {countries.length === 0 ? (
                <tr><td colSpan={6} className={cn(rgTd, "py-8 text-center text-slate-500")}>{tt("empty", "No employees in your scope yet.")}</td></tr>
              ) : countries.map((c) => {
                const file = c.items.find((i) => i.fileFormat);
                return (
                  <tr key={c.countryId} onClick={() => onSelect(c.countryId)} data-testid={`pcomp-row-${c.countryCode}`}
                    className={cn("cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40", selected === c.countryId && "bg-indigo-50/70 dark:bg-indigo-950/30")}>
                    <td className={rgTd}><b>{c.countryName}</b> <span dir="ltr" className="font-mono text-[11px] text-slate-500">{c.countryCode}</span></td>
                    <td className={cn(rgTd, rgNum)}>{c.employees}</td>
                    <td className={rgTd}><b dir="ltr">{c.rules.currency}</b></td>
                    <td className={rgTd}>
                      {c.items.length === 0 ? <span className="text-slate-500">{tt("no_items", "No compliance items configured")}</span> : (
                        <ul className="m-0 list-disc space-y-0.5 ps-4">{c.items.map((i) => <li key={i.key}>{complianceItemLabel(tt, i.key)}</li>)}</ul>
                      )}
                    </td>
                    <td className={rgTd}>
                      {file ? <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" />{complianceItemLabel(tt, file.key)}</span>
                        : <span className="font-semibold text-amber-700">{tt("no_file", "No file format configured")}</span>}
                    </td>
                    <td className={rgTd}>{c.configured ? tt("src_configured", "Configured") : tt("src_default", "Starting values")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </DemoTablePanel>
    </>
  );
}

export function CountryRulesPanel({ c, tt }: { c: ComplianceCountry; tt: TT }) {
  const r = c.rules;
  const rows: Array<[string, string]> = [
    [tt("r_week", "Working days per week"), String(r.workWeekDays)],
    [tt("r_hours", "Hours per day"), String(r.dailyHours)],
    [tt("r_duty", "Duty time"), `${r.dutyFrom} – ${r.dutyTo}`],
    [tt("r_annual", "Annual leave (days)"), String(r.annualLeaveDays)],
    [tt("r_sick", "Sick leave (days)"), String(r.sickLeaveDays)],
    [tt("r_probation", "Probation (months)"), String(r.probationMonths)],
    [tt("r_gratuity", "Gratuity rule"), r.gratuityRule],
    [tt("col_currency", "Currency"), r.currency],
  ];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900" data-testid="pcomp-rules">
      <h2 className="m-0 mb-2 text-sm font-extrabold">{c.countryName} — {tt("rules_title", "payroll rules")}</h2>
      <p className="m-0 mb-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200" data-testid="pcomp-no-file">
        {tt("no_file_body", "No payroll file format is configured for this country yet. Pay salaries through the Payroll register; the checklist below is for the payroll team.")}
      </p>
      <div className="grid items-start gap-3 md:grid-cols-2">
        <table className="w-full border-collapse text-xs"><tbody>
          {rows.map(([k, v]) => <tr key={k}><th className={cn(rgTh, "w-1/2")}>{k}</th><td className={rgTd}><span dir="ltr">{v}</span></td></tr>)}
        </tbody></table>
        <table className="w-full border-collapse text-xs">
          <thead><tr><th className={rgTh}>{tt("col_items", "Compliance items")}</th></tr></thead>
          <tbody>
            {c.items.length === 0 ? <tr><td className={cn(rgTd, "text-slate-500")}>{tt("no_items", "No compliance items configured")}</td></tr>
              : c.items.map((i) => <tr key={i.key}><td className={rgTd}>{complianceItemLabel(tt, i.key)}</td></tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function PayrollComplianceView({ lang }: { lang?: string }) {
  const s = useErpScreen("pcomp", lang);
  const tt = s.t;
  const [countries, setCountries] = useState<ComplianceCountry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState("");
  const [notReady, setNotReady] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    setLoading(true);
    apiGet<{ countries: ComplianceCountry[]; rulesTableReady?: boolean; notReadyMessage?: string | null }>(`/api/erp/hr/payroll/compliance?lang=${encodeURIComponent(s.lang)}`)
      .then((r) => {
        if (off) return;
        const list = r.countries ?? [];
        setCountries(list);
        setNotReady(r.rulesTableReady === false ? r.notReadyMessage || tt("rules_not_ready", "Country rules are not installed on this database yet — built-in starting values are shown.") : null);
        setSelected((cur) => cur || list[0]?.countryId || "");
      })
      .catch((e) => !off && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => !off && setLoading(false));
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.lang]);

  const current = useMemo(() => countries.find((c) => c.countryId === selected) ?? null, [countries, selected]);
  const hasWps = Boolean(current?.items.some((i) => i.fileFormat === "wps_sif"));

  return (
    <section dir={s.dir} className="space-y-3 text-xs" data-testid="pcomp-view">
      <DemoTopBar testId="pcomp-top" icon={<ShieldCheck />} title={tt("title", "Payroll Compliance")}>
        <select value={selected} onChange={(e) => setSelected(e.target.value)} aria-label={tt("col_country", "Country")} data-testid="pcomp-country"
          className="h-8 rounded-[9px] border-0 bg-white px-2 text-xs font-bold text-slate-900 focus:outline-none">
          {countries.map((c) => <option key={c.countryId} value={c.countryId}>{c.countryName} ({c.employees})</option>)}
        </select>
      </DemoTopBar>
      <p className="m-0 flex items-start gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />{tt("disclaimer", "These entries are a configurable checklist set by each country admin, not legal advice. Confirm them against the law of each country.")}
      </p>
      {notReady ? <p className="m-0 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200" data-testid="pcomp-not-ready">{notReady}</p> : null}
      {error ? <p role="alert" className="m-0 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">{error}</p> : null}
      {loading ? <Loader2 className="mx-auto h-5 w-5 animate-spin text-indigo-600" /> : (
        <>
          <ComplianceBody countries={countries} tt={tt} selected={selected} onSelect={setSelected} />
          {current ? (hasWps ? <WpsSifView lang={lang} embedded /> : <CountryRulesPanel c={current} tt={tt} />) : null}
        </>
      )}
    </section>
  );
}
