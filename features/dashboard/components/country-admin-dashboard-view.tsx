"use client";

/**
 * Country Admin dashboard — owner-approved design (28 Dec 2026), same engine as the Super Admin dashboard.
 * Blocks, order, width and visibility come from Settings → Dashboard Country Admin Setting (lib/dashboard/layout.ts).
 * Every figure is from the live records of ONE country, in that country's own currency (lib/dashboard/country-admin-data.ts);
 * a figure with no source shows 0 / "—".
 */

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Database, Download, LayoutDashboard, Printer, Settings2, Ship, X } from "lucide-react";
import { DemoTopBar, demoGhostBtn, demoSelect, demoWhiteBtn } from "@/components/design/demo-kit";
import { RowMoreMenu } from "@/components/layout/top-bar-tools";
import {
  DashboardGrid, DashboardRoot, DashCard, DashError, DashRow, Donut, FinCards, KpiCards, Legend, MonthBars, Pipeline, QuickLinks, StatusPill,
  n0, shortMoney, type WidgetRenderers
} from "@/components/dashboard/dashboard-kit";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import { DASHBOARD_ROLE_META, DASHBOARD_ROLES, type DashboardLayoutConfig } from "@/lib/dashboard/layout";
import { useDashboardLayout } from "@/lib/dashboard/use-dashboard-layout";
import type { CountryAdminDashboardData } from "@/lib/dashboard/country-admin-data";

const pad = (n: number) => String(n).padStart(2, "0");

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export type CountryAdminDashboardViewProps = {
  data: CountryAdminDashboardData;
  layout: DashboardLayoutConfig;
  /** countries this login may switch between (one entry = no switching) */
  countries: Array<{ id: string; name: string; currency_code: string }>;
  isSuperAdmin: boolean;
  /** "Global Super Admin" / "Business Super Admin" / "Country Admin" chip */
  roleKind: "super_admin" | "business_super_admin" | "country_admin";
  financialsHidden: boolean;
  tab: "overview" | "products";
  /** Products & Inventory screen (server-provided) shown when tab = products */
  products?: React.ReactNode;
};

export function CountryAdminDashboardView({ data, layout, countries, isSuperAdmin, roleKind, financialsHidden, tab, products }: CountryAdminDashboardViewProps) {
  const s = useErpScreen("codash");
  const router = useRouter();
  const { config } = useDashboardLayout("country_admin", layout);
  const now = useClock();
  const months = MONTHS_SHORT[s.lang] ?? MONTHS_SHORT.en;
  const meta = DASHBOARD_ROLE_META.country_admin;
  const g = s.tGlobal;
  /** shared dashboard labels (same wording as the Super Admin dashboard) */
  const k = (key: string, fallback: string) => g(`sadash.${key}`, fallback);

  const cur = data.country.currency || "—";
  const cid = data.country.id;
  const qs = (extra: string) => `/dashboard/country?countryId=${cid}${extra}` as Route;
  const dateText = now ? `${pad(now.getDate())} ${months[now.getMonth()]} ${now.getFullYear()}` : "";
  const timeText = now ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : "";
  const money = (v: number) => (financialsHidden ? "—" : shortMoney(v, cur, s.lang));
  const pct = (curV: number, prev: number) => {
    if (financialsHidden) return "";
    if (!prev) return k("this_month_value", "This month {v}").replace("{v}", money(curV));
    const p = ((curV - prev) / Math.abs(prev)) * 100;
    return k("vs_last_month", "{p} vs last month").replace("{p}", `${p >= 0 ? "+" : ""}${p.toFixed(1)}%`);
  };
  const time = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : `${pad(d.getDate())} ${months[d.getMonth()]} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const c = data.counts, f = data.fin;
  const branchesSorted = useMemo(() => [...data.branches].sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name)), [data.branches]);
  const shareItems = financialsHidden ? [] : branchesSorted.filter((x) => x.sales > 0).map((x) => ({ label: x.name, value: x.sales }));
  const openBranch = (b: { id: string; type: "main" | "city" }) => router.push(`/dashboard/city?branchId=${b.id}&type=${b.type === "main" ? "country" : "city"}` as Route);

  const actionLabel = (action: string, target: string | null) => {
    if (action === "edit" || action === "update") return k("appr_edit", "Edit request");
    if (action === "delete") return k("appr_delete", "Delete request");
    if (action === "create" && target === "enterprise_accounts") return k("appr_new_account", "New account");
    if (action === "create") return k("appr_new_record", "New record");
    if (action === "reverse") return k("appr_reverse", "Reverse request");
    if (action === "lock") return k("appr_lock", "Lock request");
    if (action === "unlock") return k("appr_unlock", "Unlock request");
    return k("appr_other", "Approval request");
  };
  const rozType = (cat: string | null) => {
    const v = (cat || "").toLowerCase();
    if (v.includes("cash")) return k("roz_cash", "Cash Roznamcha");
    if (v.includes("bank")) return k("roz_bank", "Bank Roznamcha");
    return k("roz_journal", "Journal Entry");
  };
  const roleChip =
    roleKind === "super_admin" ? s.t("chip_global_sa", "Global Super Admin") : roleKind === "business_super_admin" ? s.t("chip_business_sa", "Business Super Admin") : g(meta.labelKey, meta.label);

  const R: WidgetRenderers = {
    hero: (size) => (
      <section className={`dk-hero dk-w${size}`} key="hero" data-testid="codash-hero">
        <div>
          <h2>{data.country.name || "—"}</h2>
          <p>{s.t("hero_tag", "{role} — {n} branches · own currency {cur}").replace("{role}", roleChip).replace("{n}", n0(c.branches)).replace("{cur}", cur)}</p>
          <span className="dk-chip"><i />{k("live", "Live")} · {dateText} · <span>{timeText}</span></span>
        </div>
        <div className="dk-hb">
          <div><small>{k("profit_year", "Profit this year")}</small><b>{money(f.profitYear)}</b></div>
          <div><small>{k("receivable", "Receivable")}</small><b>{money(f.receivable)}</b></div>
          <div><small>{k("payable", "Payable")}</small><b>{money(f.payable)}</b></div>
          <div><small>{k("cash_bank", "Cash + bank")}</small><b>{money(f.cash + f.bank)}</b></div>
        </div>
      </section>
    ),
    kpi: (size) => (
      <DashCard size={size} title={s.t("kpi_title", "Country indicators")} sub={k("live_records", "Live records")} testId="codash-kpi">
        <KpiCards
          items={[
            { value: n0(c.branches), label: k("k_branches", "Branches"), note: k("k_branches_note", "{main} main · {city} city").replace("{main}", n0(c.mainBranches)).replace("{city}", n0(c.cityBranches)), color: "#059669", href: "/dashboard/new-entry/branches/super-admin" },
            { value: n0(c.users), label: k("k_users", "Active users"), note: k("k_online", "{n} online now").replace("{n}", n0(c.onlineNow)), color: "#0891b2", href: "/dashboard/new-entry/users/all" },
            { value: n0(c.customers), label: k("k_customers", "Customers"), note: k("k_month", "+{n} this month").replace("{n}", n0(c.customersThisMonth)), color: "#7c3aed", href: "/dashboard/settings/customers" },
            { value: n0(c.suppliers), label: k("k_suppliers", "Suppliers"), note: k("k_countries_n", "{n} countries").replace("{n}", n0(c.supplierCountries)), color: "#ea580c", href: "/dashboard/settings/company" },
            { value: n0(c.purchaseBills), label: k("k_purchase", "Purchase bills"), note: k("k_open", "{n} open").replace("{n}", n0(c.purchaseOpen)), color: "#e11d48" },
            { value: n0(c.salesBills), label: s.t("k_sales", "Sales bills"), note: k("k_open", "{n} open").replace("{n}", n0(c.salesOpen)), color: "#2563eb" }
          ]}
        />
      </DashCard>
    ),
    fin: (size) => (
      <DashCard size={size} title={k("fin_title", "Financial overview")} sub={cur} testId="codash-fin">
        <FinCards
          items={[
            { label: k("total_sales", "Total sales"), value: money(f.sales), note: pct(f.salesThisMonth, f.salesLastMonth), color: "#2563eb" },
            { label: k("total_purchase", "Total purchase"), value: money(f.purchase), note: pct(f.purchaseThisMonth, f.purchaseLastMonth), color: "#f59e0b" },
            { label: k("receivable", "Receivable"), value: money(f.receivable), note: k("from_customers", "from customers"), color: "#16a34a" },
            { label: k("payable", "Payable"), value: money(f.payable), note: k("to_suppliers", "to suppliers"), color: "#dc2626" },
            { label: k("cash_in_hand", "Cash in hand"), value: money(f.cash), note: k("all_cash", "all cash accounts"), color: "#0891b2" },
            { label: k("bank_balance", "Bank balance"), value: money(f.bank), note: k("all_bank", "all bank accounts"), color: "#7c3aed" }
          ]}
        />
        {!financialsHidden && f.unconverted.length ? (
          <p className="dk-note">{s.t("unconverted", "Not added (no exchange rate saved): {list}").replace("{list}", f.unconverted.join(", "))}</p>
        ) : null}
      </DashCard>
    ),
    svp: (size) => (
      <DashCard size={size} title={k("svp_title", "Sales vs Purchase")} sub={s.t("svp_sub", "12 months · {cur}").replace("{cur}", cur)} testId="codash-svp">
        <MonthBars
          months={data.monthly.map((m) => ({ label: months[m.month] ?? "", a: financialsHidden ? 0 : m.sales, b: financialsHidden ? 0 : m.purchases }))}
          a={{ label: k("sales", "Sales"), color: "#2563eb" }}
          b={{ label: k("purchase", "Purchase"), color: "#f59e0b" }}
          titleOf={(m) => `${m.label} · ${k("sales", "Sales")} ${money(m.a)} · ${k("purchase", "Purchase")} ${money(m.b)}`}
        />
        <Legend
          items={[
            { label: k("sales", "Sales"), color: "#2563eb" },
            { label: k("purchase", "Purchase"), color: "#f59e0b" },
            { label: `${k("profit_year", "Profit this year")} ${money(f.profitYear)}`, color: "#16a34a" }
          ]}
        />
      </DashCard>
    ),
    share: (size) => (
      <DashCard size={size} title={s.t("share_title", "Branch share of sales")} sub={k("all_time", "all bills")} testId="codash-share">
        <Donut items={shareItems} center={s.t("n_branches", "{n} branches").replace("{n}", String(shareItems.length))} empty={k("no_sales", "No sales recorded yet.")} />
      </DashCard>
    ),
    btab: (size) => (
      <DashCard size={size} title={s.t("btab_title", "Branch performance")} sub={s.t("btab_sub", "click a row to open the branch")} testId="codash-btab">
        <div className="dk-tw">
          <table className="dk-t">
            <thead>
              <tr>
                <th>{k("col_branch", "Branch")}</th>
                <th>{s.t("col_code", "Code")}</th>
                <th className="n">{k("col_users", "Users")}</th>
                <th className="n">{s.t("col_sales", "Sales ({cur})").replace("{cur}", cur)}</th>
                <th className="n">{s.t("col_purchase", "Purchase ({cur})").replace("{cur}", cur)}</th>
                <th className="n">{s.t("col_receivable", "Receivable ({cur})").replace("{cur}", cur)}</th>
                <th className="n">{s.t("col_cash_bank", "Cash + bank ({cur})").replace("{cur}", cur)}</th>
                <th className="n">{s.t("col_profit", "Profit ({cur})").replace("{cur}", cur)}</th>
              </tr>
            </thead>
            <tbody>
              {branchesSorted.length === 0 ? (
                <tr><td colSpan={8} className="dk-empty">{s.t("no_branches", "No branches yet.")}</td></tr>
              ) : (
                branchesSorted.map((b) => (
                  <tr key={`${b.type}:${b.id}`} data-go tabIndex={0} onClick={() => openBranch(b)} onKeyDown={(e) => { if (e.key === "Enter") openBranch(b); }}>
                    <td>
                      <b>{b.name || "—"}</b>{" "}
                      <StatusPill tone={b.type === "main" ? "blue" : "green"}>{b.type === "main" ? s.t("main_branch", "Main branch") : s.t("city_branch", "City branch")}</StatusPill>
                    </td>
                    <td>{b.code || "—"}</td>
                    <td className="n">{n0(b.users)}</td>
                    <td className="n">{financialsHidden ? "—" : n0(b.sales)}</td>
                    <td className="n">{financialsHidden ? "—" : n0(b.purchase)}</td>
                    <td className="n">{financialsHidden ? "—" : n0(b.receivable)}</td>
                    <td className="n">{financialsHidden ? "—" : n0(b.cashBank)}</td>
                    <td className="n" style={{ color: b.sales - b.purchase >= 0 ? "#16a34a" : "#dc2626", fontWeight: 800 }}>{financialsHidden ? "—" : n0(b.sales - b.purchase)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </DashCard>
    ),
    stock: (size) => (
      <DashCard size={size} title={k("stock_title", "Stock pipeline")} sub={k("stock_sub", "quantity · all goods")} testId="codash-stock">
        {data.stock ? (
          <Pipeline
            stages={[
              { label: k("st_booked", "Booked"), value: data.stock.booked, color: "#94a3b8" },
              { label: k("st_transit", "Loaded · on the way"), value: data.stock.transit, color: "#2563eb" },
              { label: k("st_receiving", "Receiving & customs"), value: data.stock.receiving, color: "#6366f1" },
              { label: k("st_warehouse", "In warehouse"), value: data.stock.warehouse, color: "#16a34a" },
              { label: k("st_sold", "Sold"), value: data.stock.sold, color: "#dc2626" }
            ]}
          />
        ) : (
          <p className="dk-empty">{k("stock_na", "Stock journal could not be read now.")}</p>
        )}
        <Link href={"/dashboard/purchase/stock" as Route} className="dk-note">{k("open_stock", "Open stock journal")} →</Link>
      </DashCard>
    ),
    appr: (size) => (
      <DashCard size={size} title={k("appr_title", "Pending approvals")} sub={k("n_waiting", "{n} waiting").replace("{n}", n0(data.approvals.total))} testId="codash-appr">
        {data.approvals.items.length === 0 ? (
          <p className="dk-empty">{k("appr_none", "Nothing is waiting for approval.")}</p>
        ) : (
          data.approvals.items.map((a) => (
            <DashRow key={a.id} dot="#f59e0b" end={<StatusPill tone="amber">{k("pending", "Pending")}</StatusPill>}>
              <b>{actionLabel(a.action, a.target)}</b>
              <br />
              <small>{[a.requestNo, a.branch, time(a.createdAt)].filter(Boolean).join(" · ")}</small>
            </DashRow>
          ))
        )}
      </DashCard>
    ),
    roz: (size) => (
      <DashCard size={size} title={k("roz_title", "Today’s Roznamcha")} sub={k("n_entries_today", "{n} entries today").replace("{n}", n0(data.roz.total))} testId="codash-roz">
        <div className="dk-tw">
          <table className="dk-t">
            <thead>
              <tr>
                <th>{k("col_entry_no", "Entry no.")}</th>
                <th>{k("col_time", "Time")}</th>
                <th>{k("col_branch", "Branch")}</th>
                <th>{k("col_type", "Type")}</th>
                <th>{k("col_details", "Details")}</th>
                <th className="n">{k("col_debit", "Debit")}</th>
                <th className="n">{k("col_credit", "Credit")}</th>
              </tr>
            </thead>
            <tbody>
              {data.roz.items.length === 0 ? (
                <tr><td colSpan={7} className="dk-empty">{k("roz_none", "No entries today.")}</td></tr>
              ) : (
                data.roz.items.map((e) => (
                  <tr key={e.id}>
                    <td><b>{e.no || "—"}</b></td>
                    <td>{time(e.createdAt)}</td>
                    <td>{e.branch || "—"}</td>
                    <td>{rozType(e.category)}</td>
                    <td style={{ whiteSpace: "normal", minWidth: 180 }}>{e.narration || "—"}</td>
                    <td className="n" style={{ color: "#dc2626" }}>{e.debit ? `${e.currency ?? ""} ${n0(e.debit)}` : ""}</td>
                    <td className="n" style={{ color: "#16a34a" }}>{e.credit ? `${e.currency ?? ""} ${n0(e.credit)}` : ""}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </DashCard>
    ),
    fx: (size) => (
      <DashCard size={size} title={k("fx_title", "Exchange rates")} sub={k("fx_sub", "1 USD = · latest saved rate")} testId="codash-fx">
        {data.rates.length === 0 ? (
          <p className="dk-empty">{k("fx_none", "No daily USD rate saved yet.")}</p>
        ) : (
          data.rates.map((r) => (
            <DashRow key={r.currency} end={<b>{r.rate < 10 ? r.rate.toFixed(4) : r.rate.toFixed(2)}</b>}>
              <b>{r.currency}</b>
              {r.currency === data.country.currency ? <> <StatusPill tone="blue">{s.t("own_currency", "Own currency")}</StatusPill></> : null}
              {r.date ? <small> · {r.date}</small> : null}
            </DashRow>
          ))
        )}
      </DashCard>
    ),
    live: (size) => (
      <DashCard size={size} title={k("live_title", "Live users")} sub={k("n_online", "{n} online").replace("{n}", n0(c.onlineNow))} testId="codash-live">
        {data.live.length === 0 ? (
          <p className="dk-empty">{k("live_none", "Nobody is online right now.")}</p>
        ) : (
          data.live.map((u) => (
            <DashRow key={u.userId} dot="#22c55e" end={<StatusPill tone="green">{k("online", "Online")}</StatusPill>}>
              <b>{u.name || "—"}</b>{u.code ? ` · ${u.code}` : ""}
              <br />
              <small>{k("last_seen", "Last seen {t}").replace("{t}", time(u.lastSeen))}</small>
            </DashRow>
          ))
        )}
        <Link href={"/dashboard/users/live" as Route} className="dk-note">{k("open_live", "Open live users")} →</Link>
      </DashCard>
    ),
    quick: (size) => (
      <DashCard size={size} title={k("quick_title", "Quick actions")} testId="codash-quick">
        <QuickLinks
          items={[
            { label: k("q_cash", "Daily cash entry"), href: "/dashboard/roznamcha/cash-entry" },
            { label: k("q_purchase", "Purchase booking"), href: "/dashboard/purchase/new-purchase-booking-order" },
            { label: k("q_sales", "Sales booking"), href: "/dashboard/sales/new-sales-booking-order" },
            { label: k("q_loading", "Loading"), href: "/dashboard/purchase/purchase-loading-records" },
            { label: k("q_ledger", "Ledger"), href: "/dashboard/ledger/detailed" },
            { label: k("q_reports", "Reports"), href: "/dashboard/reports" }
          ]}
        />
      </DashCard>
    )
  };

  const title = s.t("title", "Country Dashboard");
  const printNow = () => {
    void import("@/lib/reports/print-dom-fragment").then(({ printScreen }) => printScreen(`${data.country.name} · ${title}`));
  };
  // one combined role + country dropdown: the countries this login may open, and (Super Admin) the other role dashboards
  const onPick = (v: string) => {
    if (v.startsWith("c:")) router.push(`/dashboard/country?countryId=${v.slice(2)}${tab === "products" ? "&tab=products" : ""}` as Route);
    else if (v.startsWith("r:")) {
      const r = v.slice(2) as keyof typeof DASHBOARD_ROLE_META;
      if (DASHBOARD_ROLE_META[r]) router.push(DASHBOARD_ROLE_META[r].dashboardHref as Route);
    }
  };
  const countryOptions = countries.length ? countries : [{ id: cid, name: data.country.name, currency_code: cur }];

  return (
    <DashboardRoot role="country_admin" theme={config.theme} testId="country-admin-dashboard">
      <DemoTopBar
        testId="country-top"
        level="country"
        icon={<LayoutDashboard />}
        title={tab === "products" ? g("cpage.products_inventory", "Products & Inventory") : title}
        onBack={() => router.back()}
        backLabel={g("pa.back", "Back")}
      >
        <select aria-label={g("dashk.role_country", "Role and country")} className={`${demoSelect} max-w-full`} value={`c:${cid}`} onChange={(e) => onPick(e.target.value)} data-testid="codash-country">
          {countryOptions.map((x) => (
            <option key={x.id} value={`c:${x.id}`}>
              {roleChip} · {x.name}{x.currency_code ? ` (${x.currency_code})` : ""}
            </option>
          ))}
          {isSuperAdmin
            ? DASHBOARD_ROLES.filter((r) => r !== "country_admin").map((r) => (
                <option key={r} value={`r:${r}`}>
                  {g(DASHBOARD_ROLE_META[r].labelKey, DASHBOARD_ROLE_META[r].label)} · {g(DASHBOARD_ROLE_META[r].scopeKey, DASHBOARD_ROLE_META[r].scope)}
                </option>
              ))
            : null}
        </select>
        {isSuperAdmin ? (
          <Link href={meta.settingsHref as Route} className={demoWhiteBtn} data-testid="country-dashboard-settings">
            <Settings2 className="h-3.5 w-3.5" aria-hidden />
            {g("dashk.dashboard_settings", "Dashboard settings")}
          </Link>
        ) : null}
        <span className="no-print inline-flex" data-print-exclude>
          <RowMoreMenu label={g("tb.more_actions", "More actions")}>
            <button type="button" role="menuitem" onClick={printNow}>
              <Printer className="h-4 w-4" aria-hidden />
              {g("pa.print", "Print")}
            </button>
            <button type="button" role="menuitem" onClick={printNow}>
              <Download className="h-4 w-4" aria-hidden />
              {g("pa.pdf_download", "PDF Download")}
            </button>
            {tab === "products" ? (
              <Link role="menuitem" href={qs("")}>
                <LayoutDashboard className="h-4 w-4" aria-hidden />
                {g("cpage.overview", "Overview")}
              </Link>
            ) : (
              <Link role="menuitem" href={qs("&tab=products")}>
                <Database className="h-4 w-4" aria-hidden />
                {g("cpage.products_inventory", "Products & Inventory")}
              </Link>
            )}
            <Link role="menuitem" href={`/dashboard/country/shipping-line?countryId=${cid}` as Route}>
              <Ship className="h-4 w-4" aria-hidden />
              {s.t("shipping_dash", "Shipping Line Dashboard")}
            </Link>
          </RowMoreMenu>
        </span>
        <button type="button" className={`${demoGhostBtn} w-8 justify-center px-0`} aria-label={g("common.close", "Close")} onClick={() => router.back()}>
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </DemoTopBar>
      <DashError detail={data.error} />
      {financialsHidden ? (
        <div className="dk-note" data-testid="financials-hidden" role="note">
          {g("bdash.fin_hidden", "Financial figures (purchases, sales, balances and ledgers) are not part of your access.")}
        </div>
      ) : null}
      {tab === "products" ? products : <DashboardGrid role="country_admin" config={config} renderers={R} />}
    </DashboardRoot>
  );
}
