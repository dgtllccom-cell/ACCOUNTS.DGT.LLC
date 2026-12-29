"use client";

/**
 * Super Admin dashboard — owner-approved design (28 Dec 2026). Blocks, order, width and visibility come from
 * Settings → Dashboard Super Admin Setting (engine: lib/dashboard/layout.ts). Every figure is from the live records
 * (lib/dashboard/super-admin-data.ts); a figure with no source shows 0 / "—".
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Globe, Settings2, X } from "lucide-react";
import { DemoTopBar, demoGhostBtn, demoSelect, demoWhiteBtn } from "@/components/design/demo-kit";
import { PagePrintMenu } from "@/components/layout/page-print-menu";
import {
  DashboardGrid, DashboardRoot, DashCard, DashError, DashRow, Donut, FinCards, KpiCards, Legend, MonthBars, Pipeline, QuickLinks, StatusPill,
  n0, shortMoney, type WidgetRenderers
} from "@/components/dashboard/dashboard-kit";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import { DASHBOARD_ROLE_META, DASHBOARD_ROLES, type DashboardLayoutConfig, type DashboardRole } from "@/lib/dashboard/layout";
import { useDashboardLayout } from "@/lib/dashboard/use-dashboard-layout";
import type { SuperAdminDashboardData } from "@/lib/dashboard/super-admin-data";

const USD = "USD";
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

export function SuperAdminDashboardView({ data, layout }: { data: SuperAdminDashboardData; layout: DashboardLayoutConfig }) {
  const s = useErpScreen("sadash");
  const router = useRouter();
  const { config } = useDashboardLayout("super_admin", layout);
  const now = useClock();
  const months = MONTHS_SHORT[s.lang] ?? MONTHS_SHORT.en;
  const meta = DASHBOARD_ROLE_META.super_admin;
  const g = s.tGlobal;

  const dateText = now ? `${pad(now.getDate())} ${months[now.getMonth()]} ${now.getFullYear()}` : "";
  const timeText = now ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : "";
  const money = (v: number) => shortMoney(v, USD, s.lang);
  const pct = (cur: number, prev: number) => {
    if (!prev) return s.t("this_month_value", "This month {v}").replace("{v}", money(cur));
    const p = ((cur - prev) / Math.abs(prev)) * 100;
    return s.t("vs_last_month", "{p} vs last month").replace("{p}", `${p >= 0 ? "+" : ""}${p.toFixed(1)}%`);
  };
  const time = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : `${pad(d.getDate())} ${months[d.getMonth()]} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const c = data.counts, f = data.fin;
  const codes = c.countryCodes.length > 6 ? `${c.countryCodes.slice(0, 6).join(" · ")} +${c.countryCodes.length - 6}` : c.countryCodes.join(" · ");
  const activeCountries = useMemo(() => [...data.countries].sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name)), [data.countries]);
  const shareItems = activeCountries.filter((x) => x.sales > 0).map((x) => ({ label: x.name, value: x.sales }));

  const actionLabel = (action: string, target: string | null) => {
    if (action === "edit" || action === "update") return s.t("appr_edit", "Edit request");
    if (action === "delete") return s.t("appr_delete", "Delete request");
    if (action === "create" && target === "enterprise_accounts") return s.t("appr_new_account", "New account");
    if (action === "create") return s.t("appr_new_record", "New record");
    if (action === "reverse") return s.t("appr_reverse", "Reverse request");
    if (action === "lock") return s.t("appr_lock", "Lock request");
    if (action === "unlock") return s.t("appr_unlock", "Unlock request");
    return s.t("appr_other", "Approval request");
  };
  const rozType = (cat: string | null) => {
    const v = (cat || "").toLowerCase();
    if (v.includes("cash")) return s.t("roz_cash", "Cash Roznamcha");
    if (v.includes("bank")) return s.t("roz_bank", "Bank Roznamcha");
    return s.t("roz_journal", "Journal Entry");
  };

  const R: WidgetRenderers = {
    hero: (size) => (
      <section className={`dk-hero dk-w${size}`} key="hero" data-testid="sadash-hero">
        <div>
          <h2>{g(meta.labelKey, meta.label)}</h2>
          <p>{s.t("hero_tag", "Import · Export · Shipping · Finance — all countries")}</p>
          <span className="dk-chip"><i />{s.t("live", "Live")} · {dateText} · <span>{timeText}</span></span>
        </div>
        <div className="dk-hb">
          <div><small>{s.t("profit_year", "Profit this year")}</small><b>{money(f.profitYear)}</b></div>
          <div><small>{s.t("receivable", "Receivable")}</small><b>{money(f.receivable)}</b></div>
          <div><small>{s.t("payable", "Payable")}</small><b>{money(f.payable)}</b></div>
          <div><small>{s.t("cash_bank", "Cash + bank")}</small><b>{money(f.cash + f.bank)}</b></div>
        </div>
      </section>
    ),
    kpi: (size) => (
      <DashCard size={size} title={s.t("kpi_title", "Key business indicators")} sub={s.t("live_records", "Live records")} testId="sadash-kpi">
        <KpiCards
          items={[
            { value: n0(c.countries), label: s.t("k_countries", "Countries"), note: codes || "—", color: "#2563eb", href: "/dashboard/settings/locations" },
            { value: n0(c.branches), label: s.t("k_branches", "Branches"), note: s.t("k_branches_note", "{main} main · {city} city").replace("{main}", n0(c.mainBranches)).replace("{city}", n0(c.cityBranches)), color: "#059669", href: "/dashboard/new-entry/branches/super-admin" },
            { value: n0(c.users), label: s.t("k_users", "Active users"), note: s.t("k_online", "{n} online now").replace("{n}", n0(c.onlineNow)), color: "#0891b2", href: "/dashboard/new-entry/users/all" },
            { value: n0(c.customers), label: s.t("k_customers", "Customers"), note: s.t("k_month", "+{n} this month").replace("{n}", n0(c.customersThisMonth)), color: "#7c3aed", href: "/dashboard/settings/customers" },
            { value: n0(c.suppliers), label: s.t("k_suppliers", "Suppliers"), note: s.t("k_countries_n", "{n} countries").replace("{n}", n0(c.supplierCountries)), color: "#ea580c", href: "/dashboard/settings/company" },
            { value: n0(c.purchaseBills), label: s.t("k_purchase", "Purchase bills"), note: s.t("k_open", "{n} open").replace("{n}", n0(c.purchaseOpen)), color: "#e11d48" }
          ]}
        />
      </DashCard>
    ),
    fin: (size) => (
      <DashCard size={size} title={s.t("fin_title", "Financial overview")} sub={s.t("fin_sub", "USD · all countries converted")} testId="sadash-fin">
        <FinCards
          items={[
            { label: s.t("total_sales", "Total sales"), value: money(f.sales), note: pct(f.salesThisMonth, f.salesLastMonth), color: "#2563eb" },
            { label: s.t("total_purchase", "Total purchase"), value: money(f.purchase), note: pct(f.purchaseThisMonth, f.purchaseLastMonth), color: "#f59e0b" },
            { label: s.t("receivable", "Receivable"), value: money(f.receivable), note: s.t("from_customers", "from customers"), color: "#16a34a" },
            { label: s.t("payable", "Payable"), value: money(f.payable), note: s.t("to_suppliers", "to suppliers"), color: "#dc2626" },
            { label: s.t("cash_in_hand", "Cash in hand"), value: money(f.cash), note: s.t("all_cash", "all cash accounts"), color: "#0891b2" },
            { label: s.t("bank_balance", "Bank balance"), value: money(f.bank), note: s.t("all_bank", "all bank accounts"), color: "#7c3aed" }
          ]}
        />
        {f.unconverted.length ? <p className="dk-note">{s.t("unconverted", "Not added (no USD rate saved): {list}").replace("{list}", f.unconverted.join(", "))}</p> : null}
      </DashCard>
    ),
    svp: (size) => (
      <DashCard size={size} title={s.t("svp_title", "Sales vs Purchase")} sub={s.t("svp_sub", "12 months · USD")} testId="sadash-svp">
        <MonthBars
          months={data.monthly.map((m) => ({ label: months[m.month] ?? "", a: m.sales, b: m.purchases }))}
          a={{ label: s.t("sales", "Sales"), color: "#2563eb" }}
          b={{ label: s.t("purchase", "Purchase"), color: "#f59e0b" }}
          titleOf={(m) => `${m.label} · ${s.t("sales", "Sales")} ${money(m.a)} · ${s.t("purchase", "Purchase")} ${money(m.b)}`}
        />
        <Legend
          items={[
            { label: s.t("sales", "Sales"), color: "#2563eb" },
            { label: s.t("purchase", "Purchase"), color: "#f59e0b" },
            { label: `${s.t("profit_year", "Profit this year")} ${money(f.profitYear)}`, color: "#16a34a" }
          ]}
        />
      </DashCard>
    ),
    share: (size) => (
      <DashCard size={size} title={s.t("share_title", "Country share of sales")} sub={s.t("all_time", "all bills")} testId="sadash-share">
        <Donut items={shareItems} center={s.t("n_countries", "{n} countries").replace("{n}", String(shareItems.length))} empty={s.t("no_sales", "No sales recorded yet.")} />
      </DashCard>
    ),
    ctab: (size) => (
      <DashCard size={size} title={s.t("ctab_title", "Country performance")} sub={s.t("ctab_sub", "click a row to open the country")} testId="sadash-ctab">
        <div className="dk-tw">
          <table className="dk-t">
            <thead>
              <tr>
                <th>{s.t("col_country", "Country")}</th>
                <th>{s.t("col_currency", "Currency")}</th>
                <th className="n">{s.t("k_branches", "Branches")}</th>
                <th className="n">{s.t("col_users", "Users")}</th>
                <th className="n">{s.t("k_customers", "Customers")}</th>
                <th className="n">{s.t("col_sales_usd", "Sales (USD)")}</th>
                <th className="n">{s.t("col_purchase_usd", "Purchase (USD)")}</th>
                <th className="n">{s.t("col_receivable_usd", "Receivable (USD)")}</th>
                <th className="n">{s.t("col_profit_usd", "Profit (USD)")}</th>
                <th>{s.t("col_shipments", "Shipments")}</th>
              </tr>
            </thead>
            <tbody>
              {activeCountries.length === 0 ? (
                <tr><td colSpan={10} className="dk-empty">{s.t("no_countries", "No countries yet.")}</td></tr>
              ) : (
                activeCountries.map((x) => (
                  <tr key={x.id} data-go tabIndex={0} onClick={() => router.push(`/dashboard/country?countryId=${x.id}` as Route)} onKeyDown={(e) => { if (e.key === "Enter") router.push(`/dashboard/country?countryId=${x.id}` as Route); }}>
                    <td><b>{x.name}</b>{x.iso2 ? ` · ${x.iso2}` : ""}</td>
                    <td>{x.currency || "—"}</td>
                    <td className="n">{n0(x.branches)}</td>
                    <td className="n">{n0(x.users)}</td>
                    <td className="n">{n0(x.customers)}</td>
                    <td className="n">{n0(x.sales)}</td>
                    <td className="n">{n0(x.purchase)}</td>
                    <td className="n">{n0(x.receivable)}</td>
                    <td className="n" style={{ color: x.sales - x.purchase >= 0 ? "#16a34a" : "#dc2626", fontWeight: 800 }}>{n0(x.sales - x.purchase)}</td>
                    <td><StatusPill tone="blue">{s.t("in_transit", "In transit")}</StatusPill> {n0(x.inTransit)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </DashCard>
    ),
    stock: (size) => (
      <DashCard size={size} title={s.t("stock_title", "Stock pipeline")} sub={s.t("stock_sub", "quantity · all goods")} testId="sadash-stock">
        {data.stock ? (
          <Pipeline
            stages={[
              { label: s.t("st_booked", "Booked"), value: data.stock.booked, color: "#94a3b8" },
              { label: s.t("st_transit", "Loaded · on the way"), value: data.stock.transit, color: "#2563eb" },
              { label: s.t("st_receiving", "Receiving & customs"), value: data.stock.receiving, color: "#6366f1" },
              { label: s.t("st_warehouse", "In warehouse"), value: data.stock.warehouse, color: "#16a34a" },
              { label: s.t("st_sold", "Sold"), value: data.stock.sold, color: "#dc2626" }
            ]}
          />
        ) : (
          <p className="dk-empty">{s.t("stock_na", "Stock journal could not be read now.")}</p>
        )}
        <Link href={"/dashboard/purchase/stock" as Route} className="dk-note">{s.t("open_stock", "Open stock journal")} →</Link>
      </DashCard>
    ),
    appr: (size) => (
      <DashCard size={size} title={s.t("appr_title", "Pending approvals")} sub={s.t("n_waiting", "{n} waiting").replace("{n}", n0(data.approvals.total))} testId="sadash-appr">
        {data.approvals.items.length === 0 ? (
          <p className="dk-empty">{s.t("appr_none", "Nothing is waiting for approval.")}</p>
        ) : (
          data.approvals.items.map((a) => (
            <DashRow key={a.id} dot="#f59e0b" end={<StatusPill tone="amber">{s.t("pending", "Pending")}</StatusPill>}>
              <b>{actionLabel(a.action, a.target)}</b>
              <br />
              <small>{[a.requestNo, time(a.createdAt)].filter(Boolean).join(" · ")}</small>
            </DashRow>
          ))
        )}
      </DashCard>
    ),
    roz: (size) => (
      <DashCard size={size} title={s.t("roz_title", "Today’s Roznamcha")} sub={s.t("n_entries_today", "{n} entries today").replace("{n}", n0(data.roz.total))} testId="sadash-roz">
        <div className="dk-tw">
          <table className="dk-t">
            <thead>
              <tr>
                <th>{s.t("col_entry_no", "Entry no.")}</th>
                <th>{s.t("col_time", "Time")}</th>
                <th>{s.t("col_branch", "Branch")}</th>
                <th>{s.t("col_type", "Type")}</th>
                <th>{s.t("col_details", "Details")}</th>
                <th className="n">{s.t("col_debit", "Debit")}</th>
                <th className="n">{s.t("col_credit", "Credit")}</th>
              </tr>
            </thead>
            <tbody>
              {data.roz.items.length === 0 ? (
                <tr><td colSpan={7} className="dk-empty">{s.t("roz_none", "No entries today.")}</td></tr>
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
      <DashCard size={size} title={s.t("fx_title", "Exchange rates")} sub={s.t("fx_sub", "1 USD = · latest saved rate")} testId="sadash-fx">
        {data.rates.length === 0 ? (
          <p className="dk-empty">{s.t("fx_none", "No daily USD rate saved yet.")}</p>
        ) : (
          data.rates.map((r) => (
            <DashRow key={r.currency} end={<b>{r.rate < 10 ? r.rate.toFixed(4) : r.rate.toFixed(2)}</b>}>
              <b>{r.currency}</b> {r.date ? <small>· {r.date}</small> : null}
            </DashRow>
          ))
        )}
      </DashCard>
    ),
    live: (size) => (
      <DashCard size={size} title={s.t("live_title", "Live users")} sub={s.t("n_online", "{n} online").replace("{n}", n0(c.onlineNow))} testId="sadash-live">
        {data.live.length === 0 ? (
          <p className="dk-empty">{s.t("live_none", "Nobody is online right now.")}</p>
        ) : (
          data.live.map((u) => (
            <DashRow key={u.userId} dot="#22c55e" end={<StatusPill tone="green">{s.t("online", "Online")}</StatusPill>}>
              <b>{u.name || "—"}</b>{u.code ? ` · ${u.code}` : ""}
              <br />
              <small>{s.t("last_seen", "Last seen {t}").replace("{t}", time(u.lastSeen))}</small>
            </DashRow>
          ))
        )}
        <Link href={"/dashboard/users/live" as Route} className="dk-note">{s.t("open_live", "Open live users")} →</Link>
      </DashCard>
    ),
    quick: (size) => (
      <DashCard size={size} title={s.t("quick_title", "Quick actions")} testId="sadash-quick">
        <QuickLinks
          items={[
            { label: s.t("q_cash", "Daily cash entry"), href: "/dashboard/roznamcha/cash-entry" },
            { label: s.t("q_purchase", "Purchase booking"), href: "/dashboard/purchase/new-purchase-booking-order" },
            { label: s.t("q_sales", "Sales booking"), href: "/dashboard/sales/new-sales-booking-order" },
            { label: s.t("q_loading", "Loading"), href: "/dashboard/purchase/purchase-loading-records" },
            { label: s.t("q_ledger", "Ledger"), href: "/dashboard/ledger/detailed" },
            { label: s.t("q_reports", "Reports"), href: "/dashboard/reports" }
          ]}
        />
      </DashCard>
    )
  };

  return (
    <DashboardRoot role="super_admin" theme={config.theme} testId="super-admin-dashboard">
      <DemoTopBar
        testId="super-admin-top"
        icon={<Globe />}
        title={s.t("title", "Super Admin Dashboard")}
        onBack={() => router.back()}
        backLabel={g("pa.back", "Back")}
      >
        <select
          aria-label={g("dashk.role_country", "Role and country")}
          className={`${demoSelect} max-w-full`}
          value="super_admin"
          onChange={(e) => router.push(DASHBOARD_ROLE_META[e.target.value as DashboardRole].dashboardHref as Route)}
        >
          {DASHBOARD_ROLES.map((r) => (
            <option key={r} value={r}>
              {g(DASHBOARD_ROLE_META[r].labelKey, DASHBOARD_ROLE_META[r].label)} · {g(DASHBOARD_ROLE_META[r].scopeKey, DASHBOARD_ROLE_META[r].scope)}
            </option>
          ))}
        </select>
        <Link href={meta.settingsHref as Route} className={demoWhiteBtn} data-testid="super-admin-dashboard-settings">
          <Settings2 className="h-3.5 w-3.5" aria-hidden />
          {g("dashk.dashboard_settings", "Dashboard settings")}
        </Link>
        <PagePrintMenu title={s.t("title", "Super Admin Dashboard")} />
        <button type="button" className={`${demoGhostBtn} w-8 justify-center px-0`} aria-label={g("common.close", "Close")} onClick={() => router.back()}>
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </DemoTopBar>
      <DashError detail={data.error} />
      <DashboardGrid role="super_admin" config={config} renderers={R} />
    </DashboardRoot>
  );
}
