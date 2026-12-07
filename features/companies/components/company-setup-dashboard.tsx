"use client";

/**
 * Company Setup dashboard (owner brief 04-Dec-2026, pages 3–5): three cards on top — Branches, Country layout,
 * Companies at work — then three tabs: Companies (the existing register) | Branches & users | Where used.
 * Data: GET /api/erp/companies/dashboard (role-scoped). No company names in the cards.
 */

import { useEffect, useMemo, useState } from "react";
import { Building2, Globe2, Settings2, MapPin, Users, Warehouse } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { apiGet } from "@/lib/api/client";
import type { CompanyDashboard, UsageForm } from "@/lib/services/company-dashboard-service";
import { cn } from "@/lib/utils";

const FORMS: UsageForm[] = ["purchase", "local_purchase", "accounts", "bank", "journal", "warehouse"];
type Tab = "companies" | "branches" | "used";

import type { RegistryUsage } from "@/features/companies/components/company-registry";
import { CompanyWhereUsedPopup } from "@/features/companies/components/company-where-used-popup";

export function CompanySetupDashboard({ lang, companiesTab }: { lang?: string; companiesTab: (ctx: { usage: RegistryUsage; showWhereUsed: (companyId: string) => void }) => React.ReactNode }) {
  const s = useErpScreen("csd", lang);
  const [data, setData] = useState<CompanyDashboard | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState<Tab>("companies");
  const [openCountry, setOpenCountry] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    apiGet<CompanyDashboard>("/api/erp/companies/dashboard").then((d) => live && setData(d)).catch(() => live && setError(true));
    return () => { live = false; };
  }, []);

  const formLabel = (f: UsageForm) => s.t(`form_${f}`, ({ purchase: "Purchase", local_purchase: "Local Purchase", accounts: "Accounts", bank: "Bank", journal: "Roznamcha / Journal", warehouse: "Warehouse" } as const)[f]);
  const maxForm = useMemo(() => Math.max(1, ...FORMS.map((f) => data?.formTotals?.[f] ?? 0)), [data]);
  const t = data?.totals;
  const registryUsage = useMemo<RegistryUsage>(() => {
    const out: RegistryUsage = {};
    const branchCount = new Map<string, number>();
    for (const g of data?.branches ?? []) for (const b of g.items) if (b.companyId) branchCount.set(b.companyId, (branchCount.get(b.companyId) ?? 0) + 1);
    for (const u of data?.usage ?? []) out[u.companyId] = { total: u.total, branches: branchCount.get(u.companyId) ?? 0, forms: FORMS.map((f) => ({ label: formLabel(f), n: u.counts[f] })).sort((a, b) => b.n - a.n) };
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, s.lang]);
  const [focusCompany, setFocusCompany] = useState<string | null>(null);
  const [usedPopup, setUsedPopup] = useState<string | null>(null);
  const stat = (n: number | undefined, label: string) => (
    <div className="rounded-lg border border-slate-200 p-2 text-center dark:border-slate-700">
      <div className="text-lg font-black text-slate-900 dark:text-white">{n ?? "—"}</div>
      <div className="text-[10px] text-slate-500">{label}</div>
    </div>
  );
  const card = "min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900";
  const head = (icon: React.ReactNode, title: string, sub: string, action?: React.ReactNode) => (
    <div className="mb-3 flex items-start justify-between gap-2">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300">{icon}</span>
        <div><div className="text-sm font-bold">{title}</div><div className="text-[11px] text-slate-500">{sub}</div></div>
      </div>
      {action}
    </div>
  );
  const openTable = (to: Tab) => (
    <button type="button" onClick={() => setTab(to)} className="rounded-full border border-blue-200 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:border-blue-800 dark:text-blue-300">{s.t("open_table", "Open table")}</button>
  );

  return (
    <div dir={s.dir} className="space-y-4" data-testid="company-setup-dashboard">
      {error && <p className="text-xs text-red-600">{s.t("load_error", "Dashboard could not be loaded.")}</p>}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        {/* 1. Branches */}
        <section className={card} data-testid="csd-card-branches">
          {head(<Building2 className="h-4 w-4" />, s.t("branches", "Branches"), s.t("branches_sub", "Country and branch"), openTable("branches"))}
          <div className="grid grid-cols-4 gap-1.5">
            {stat(t?.companies, s.t("companies", "Companies"))}{stat(t?.branches, s.t("branches", "Branches"))}{stat(t?.users, s.t("users", "Users"))}{stat(t?.warehouses, s.t("warehouses", "Warehouses"))}
          </div>
          <div className="mt-3 space-y-2">
            {(data?.branches ?? []).map((g) => (
              <div key={g.countryId}>
                <div className="flex items-center justify-between text-xs font-bold"><span className="flex items-center gap-1"><MapPin className="h-3 w-3 text-red-500" />{g.countryName}</span><span className="rounded-full bg-blue-50 px-1.5 text-[10px] text-blue-700 dark:bg-blue-950">{g.items.length}</span></div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {g.items.map((b) => (
                    <span key={b.id} className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] dark:border-slate-700">
                      {b.name} · <Users className="inline h-2.5 w-2.5" />{b.users.length} · <Warehouse className="inline h-2.5 w-2.5" />{b.warehouses}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 2. Country layout */}
        <section className={card} data-testid="csd-card-countries">
          {head(<Globe2 className="h-4 w-4" />, s.t("country_layout", "Country layout"), s.t("country_layout_sub", "Click a country to see more"))}
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {(data?.countries ?? []).map((c) => (
              <div key={c.countryId} className="py-1.5">
                <button type="button" onClick={() => setOpenCountry(openCountry === c.countryId ? null : c.countryId)} className="flex w-full items-center justify-between gap-2 text-start text-xs font-bold">
                  <span>{c.countryName}</span>
                  <span className="flex gap-1 text-[10px] font-semibold">
                    <span className="rounded-full bg-slate-100 px-1.5 dark:bg-slate-800">{s.t("companies", "Companies")} {c.companies}</span>
                    <span className="rounded-full bg-slate-100 px-1.5 dark:bg-slate-800">{s.t("branches", "Branches")} {c.branches}</span>
                  </span>
                </button>
                {openCountry === c.countryId && (
                  <div className="mt-1 grid grid-cols-3 gap-1 text-[10px] text-slate-600 dark:text-slate-400">
                    <span>{s.t("users", "Users")}: {c.users}</span><span>{s.t("warehouses", "Warehouses")}: {c.warehouses}</span><span>{s.t("customers", "Customers")}: {c.customers}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* 3. Companies at work */}
        <section className={card} data-testid="csd-card-work">
          {head(<Settings2 className="h-4 w-4" />, s.t("companies_at_work", "Companies at work"), s.t("companies_at_work_sub", "Working and entries"), openTable("used"))}
          <div className="grid grid-cols-4 gap-1.5">
            {stat(t?.companies, s.t("companies", "Companies"))}{stat(t?.working, s.t("working", "Working"))}{stat(t?.notUsed, s.t("not_used", "Not used"))}{stat(t?.timesUsed, s.t("times_used", "Times used"))}
          </div>
          <div className="mt-3 space-y-1.5">
            {FORMS.map((f) => (
              <div key={f}>
                <div className="flex justify-between text-[11px] font-semibold"><span>{formLabel(f)}</span><span className="rounded-full bg-blue-50 px-1.5 text-blue-700 dark:bg-blue-950">{data?.formTotals?.[f] ?? 0}</span></div>
                <div className="h-1 rounded bg-slate-100 dark:bg-slate-800"><div className="h-1 rounded bg-emerald-600" style={{ width: `${Math.round(((data?.formTotals?.[f] ?? 0) / maxForm) * 100)}%` }} /></div>
              </div>
            ))}
          </div>
          {(t?.expiring30 ?? 0) > 0 && <p className="mt-2 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">{t?.expiring30} {s.t("licence_expiring", "licence(s) expiring ≤ 30 days")}</p>}
        </section>
      </div>

      <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800" role="tablist">
        {([["companies", s.t("tab_companies", "Companies"), t?.companies], ["branches", s.t("tab_branches", "Branches & users"), t?.branches], ["used", s.t("tab_used", "Where used"), data?.usage.filter((u) => u.total > 0).length]] as const).map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`csd-tab-${id}`} onClick={() => setTab(id)} className={cn("rounded-lg px-3 py-1.5 text-xs font-bold", tab === id ? "bg-white shadow-xs dark:bg-slate-900" : "text-slate-500")}>
            {label} <span className="ms-1 rounded-full bg-blue-50 px-1.5 text-[10px] text-blue-700 dark:bg-blue-950">{n ?? 0}</span>
          </button>
        ))}
      </div>

      {tab === "companies" && companiesTab({ usage: registryUsage, showWhereUsed: (id) => { setFocusCompany(id); setUsedPopup(id); } })}
      {usedPopup && <CompanyWhereUsedPopup companyId={usedPopup} companyName={data?.usage.find((u) => u.companyId === usedPopup)?.name ?? ""} lang={lang} onClose={() => setUsedPopup(null)} />}

      {tab === "branches" && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" data-testid="csd-branches-table">
          <table className="w-full min-w-[760px] text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800">
              <tr>{[s.t("col_branch", "Branch"), s.t("col_company", "Company"), s.t("col_country", "Country"), s.t("users", "Users"), s.t("col_user_details", "User details"), s.t("warehouses", "Warehouses"), s.t("col_status", "Status")].map((h) => <th key={h} className="px-3 py-2 text-start">{h}</th>)}</tr>
            </thead>
            <tbody>
              {(data?.branches ?? []).flatMap((g) => g.items.map((b) => (
                <tr key={b.id} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-3 py-2 font-bold">{b.name} <span className="text-[10px] font-normal text-slate-400">{b.level === "main" ? s.t("main", "Main") : s.t("city", "City")}</span></td>
                  <td className="px-3 py-2">{b.companyName ?? "—"}</td>
                  <td className="px-3 py-2">{g.countryName}</td>
                  <td className="px-3 py-2"><span className="rounded-full bg-blue-50 px-1.5 text-blue-700 dark:bg-blue-950">{b.users.length}</span></td>
                  <td className="px-3 py-2">{b.users.slice(0, 2).map((u, i) => <span key={i} className="me-1 rounded-md border border-slate-200 px-1.5 text-[10px] dark:border-slate-700">{u.name} · {u.role}</span>)}{b.users.length > 2 && <span className="text-[10px] text-blue-700">+{b.users.length - 2}</span>}</td>
                  <td className="px-3 py-2">{b.warehouses}</td>
                  <td className="px-3 py-2"><span className="rounded-full bg-emerald-50 px-1.5 text-[10px] font-bold text-emerald-700">{b.status === "active" ? s.t("active", "Active") : b.status}</span></td>
                </tr>
              )))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "used" && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" data-testid="csd-used-table">
          <table className="w-full min-w-[760px] text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-slate-800">
              <tr><th className="px-3 py-2 text-start">{s.t("col_company", "Company")}</th>{FORMS.map((f) => <th key={f} className="px-3 py-2 text-center">{formLabel(f)}</th>)}<th className="px-3 py-2 text-center">{s.t("col_total", "Total")}</th></tr>
            </thead>
            <tbody>
              {(data?.usage ?? []).map((u) => (
                <tr key={u.companyId} className={cn("border-t border-slate-100 dark:border-slate-800", focusCompany === u.companyId && "bg-amber-50 dark:bg-amber-950/30")}>
                  <td className="px-3 py-2"><button type="button" onClick={() => setUsedPopup(u.companyId)} className="font-bold text-blue-700 hover:underline dark:text-blue-300">{u.name}</button><div className="text-[10px] text-slate-400">{u.companyType === "internal" ? s.t("type_internal", "Internal / Branch Company") : s.t("type_customer", "Customer Company")}</div></td>
                  {FORMS.map((f) => <td key={f} className="px-3 py-2 text-center">{u.counts[f] ? <span className="rounded-full bg-blue-50 px-1.5 font-bold text-blue-700 dark:bg-blue-950">{u.counts[f]}</span> : <span className="text-slate-300">—</span>}</td>)}
                  <td className="px-3 py-2 text-center font-black">{u.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
