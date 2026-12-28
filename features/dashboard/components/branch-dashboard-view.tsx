"use client";

/**
 * Branch (city / main branch admin) dashboard — owner-approved design (28 Dec 2026, demo dash5.js role "br").
 * Blocks, order, width and visibility come from Settings → Dashboard Branch Setting (engine: lib/dashboard/layout.ts).
 * Every figure is from the live records of ONE branch (lib/dashboard/branch-data.ts), in the branch's own currency;
 * a figure with no source shows 0 / "—".
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { Building2, Settings2, Ship, X } from "lucide-react";
import { DemoTopBar, demoGhostBtn, demoSelect, demoWhiteBtn } from "@/components/design/demo-kit";
import { PagePrintMenu } from "@/components/layout/page-print-menu";
import {
  DashboardGrid, DashboardRoot, DashCard, DashRow, FinCards, Legend, MonthBars, QuickLinks, StatusPill,
  n0, shortMoney, type WidgetRenderers
} from "@/components/dashboard/dashboard-kit";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { MONTHS_SHORT } from "@/lib/datetime/erp-date";
import { DASHBOARD_ROLE_META, DASHBOARD_ROLES, type DashboardLayoutConfig, type DashboardRole } from "@/lib/dashboard/layout";
import { useDashboardLayout } from "@/lib/dashboard/use-dashboard-layout";
import type { BranchDashboardData, BranchOption } from "@/lib/dashboard/branch-data";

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

export function BranchDashboardView({
  data, layout, branches, isSuperAdmin, financialsHidden
}: {
  data: BranchDashboardData;
  layout: DashboardLayoutConfig;
  /** branches this login may open (the picker) */
  branches: BranchOption[];
  isSuperAdmin: boolean;
  financialsHidden: boolean;
}) {
  const s = useErpScreen("brdash");
  const router = useRouter();
  const { config } = useDashboardLayout("branch", layout);
  const now = useClock();
  const months = MONTHS_SHORT[s.lang] ?? MONTHS_SHORT.en;
  const meta = DASHBOARD_ROLE_META.branch;
  const g = s.tGlobal;
  const b = data.branch;
  const cur = b.currency;
  const w = (id: string, fallback: string) => g(`dashk.w.branch.${id}.title`, fallback);

  const dateText = now ? `${pad(now.getDate())} ${months[now.getMonth()]} ${now.getFullYear()}` : "";
  const timeText = now ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : "";
  const money = (v: number) => (financialsHidden ? "—" : shortMoney(v, cur));
  const time = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "—" : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const dayText = (iso: string | null) => {
    if (!iso) return "—";
    const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
    return Number.isNaN(d.getTime()) ? iso : `${pad(d.getDate())} ${months[d.getMonth()]} ${d.getFullYear()}`;
  };
  const hiddenNote = <p className="dk-empty">{s.t("fin_hidden", "Financial figures are not part of your access.")}</p>;

  const actionLabel = (action: string, target: string | null) => {
    if (action === "edit" || action === "update") return g("sadash.appr_edit", "Edit request");
    if (action === "delete") return g("sadash.appr_delete", "Delete request");
    if (action === "create" && target === "enterprise_accounts") return g("sadash.appr_new_account", "New account");
    if (action === "create") return g("sadash.appr_new_record", "New record");
    if (action === "reverse") return g("sadash.appr_reverse", "Reverse request");
    if (action === "lock") return g("sadash.appr_lock", "Lock request");
    if (action === "unlock") return g("sadash.appr_unlock", "Unlock request");
    return action || "—";
  };
  const rozType = (cat: string | null) => {
    const v = (cat || "").toLowerCase();
    if (v.includes("cash")) return g("sadash.roz_cash", "Cash Roznamcha");
    if (v.includes("bank")) return g("sadash.roz_bank", "Bank Roznamcha");
    return g("sadash.roz_journal", "Journal Entry");
  };
  const loadStatus = (st: string) =>
    st === "pending" ? <StatusPill tone="amber">{s.t("ld_pending", "Waiting to load")}</StatusPill> : <StatusPill tone="blue">{g("sadash.st_transit", "Loaded · on the way")}</StatusPill>;

  const t = data.today, f = data.fin;
  const place = [b.code, b.parentName || b.countryName].filter(Boolean).join(" · ");

  const R: WidgetRenderers = {
    hero: (size) => (
      <section className={`dk-hero dk-w${size}`} key="hero" data-testid="brdash-hero">
        <div>
          <h2>{b.name || "—"}</h2>
          <p>{g(meta.labelKey, meta.label)}{place ? ` — ${place}` : ""}</p>
          <span className="dk-chip"><i />{g("sadash.live", "Live")} · {dateText} · <span>{timeText}</span></span>
        </div>
        <div className="dk-hb">
          <div><small>{g("sadash.cash_bank", "Cash + bank")}</small><b>{money(f.cash + f.bank)}</b></div>
          <div><small>{s.t("entries_today", "Entries today")}</small><b>{n0(t.entries)}</b></div>
          <div><small>{s.t("cash_in_today", "Cash in today")}</small><b>{money(t.cashIn)}</b></div>
          <div><small>{s.t("cash_out_today", "Cash out today")}</small><b>{money(t.cashOut)}</b></div>
        </div>
      </section>
    ),
    today: (size) => (
      <DashCard size={size} title={w("today", "Today at the branch")} sub={`${cur} · ${dateText}`} testId="brdash-today">
        {financialsHidden ? hiddenNote : (
          <FinCards
            items={[
              { label: s.t("cash_in", "Cash in"), value: money(t.cashIn), note: s.t("today_note", "today"), color: "#16a34a" },
              { label: s.t("cash_out", "Cash out"), value: money(t.cashOut), note: s.t("today_note", "today"), color: "#dc2626" },
              { label: s.t("bank_in", "Bank in"), value: money(t.bankIn), note: s.t("today_note", "today"), color: "#2563eb" },
              { label: s.t("bank_out", "Bank out"), value: money(t.bankOut), note: s.t("today_note", "today"), color: "#7c3aed" }
            ]}
          />
        )}
      </DashCard>
    ),
    fin: (size) => (
      <DashCard size={size} title={w("fin", "Branch balances")} sub={cur} testId="brdash-fin">
        {financialsHidden ? hiddenNote : (
          <>
            <FinCards
              items={[
                { label: g("sadash.receivable", "Receivable"), value: money(f.receivable), note: g("sadash.from_customers", "from customers"), color: "#16a34a" },
                { label: g("sadash.payable", "Payable"), value: money(f.payable), note: g("sadash.to_suppliers", "to suppliers"), color: "#dc2626" },
                { label: g("sadash.cash_in_hand", "Cash in hand"), value: money(f.cash), note: s.t("cash_note", "branch cash accounts"), color: "#0891b2" },
                { label: g("sadash.bank_balance", "Bank balance"), value: money(f.bank), note: s.t("bank_note", "branch bank accounts"), color: "#7c3aed" }
              ]}
            />
            {f.unconverted.length ? <p className="dk-note">{g("sadash.unconverted", "Not added (no USD rate saved): {list}").replace("{list}", f.unconverted.join(", "))}</p> : null}
          </>
        )}
      </DashCard>
    ),
    roz: (size) => (
      <DashCard size={size} title={w("roz", "Today’s Roznamcha")} sub={g("sadash.n_entries_today", "{n} entries today").replace("{n}", n0(data.roz.total))} testId="brdash-roz">
        <div className="dk-tw">
          <table className="dk-t">
            <thead>
              <tr>
                <th>{g("sadash.col_entry_no", "Entry no.")}</th>
                <th>{g("sadash.col_time", "Time")}</th>
                <th>{s.t("col_user", "User")}</th>
                <th>{g("sadash.col_type", "Type")}</th>
                <th>{g("sadash.col_details", "Details")}</th>
                <th className="n">{g("sadash.col_debit", "Debit")}</th>
                <th className="n">{g("sadash.col_credit", "Credit")}</th>
              </tr>
            </thead>
            <tbody>
              {data.roz.items.length === 0 ? (
                <tr><td colSpan={7} className="dk-empty">{g("sadash.roz_none", "No entries today.")}</td></tr>
              ) : (
                data.roz.items.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.no || "—"}</b></td>
                    <td>{time(r.createdAt)}</td>
                    <td>{[r.userCode, r.userName].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{rozType(r.category)}</td>
                    <td style={{ whiteSpace: "normal", minWidth: 160 }}>{r.narration || "—"}</td>
                    <td className="n" style={{ color: "#dc2626" }}>{financialsHidden ? "—" : r.debit ? `${r.currency || cur} ${n0(r.debit)}` : ""}</td>
                    <td className="n" style={{ color: "#16a34a" }}>{financialsHidden ? "—" : r.credit ? `${r.currency || cur} ${n0(r.credit)}` : ""}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Link href={"/dashboard/roznamcha/branch" as Route} className="dk-note">{s.t("open_roz", "Open Roznamcha")} →</Link>
      </DashCard>
    ),
    wh: (size) => (
      <DashCard size={size} title={w("wh", "Warehouse stock")} sub={s.t("wh_sub", "quantity on hand")} testId="brdash-wh">
        {data.warehouses.length === 0 ? (
          <p className="dk-empty">{s.t("wh_none", "No stock in this branch’s warehouses.")}</p>
        ) : (
          data.warehouses.map((x) => (
            <DashRow key={x.id} dot="#16a34a" end={<b>{n0(x.qty)}</b>}>
              <b>{x.name}</b>
              <br />
              <small>{[x.goods.join(" · "), x.available !== x.qty ? s.t("available_n", "{n} available").replace("{n}", n0(x.available)) : ""].filter(Boolean).join(" — ") || "—"}</small>
            </DashRow>
          ))
        )}
        <Link href={"/dashboard/purchase/stock" as Route} className="dk-note">{g("sadash.open_stock", "Open stock journal")} →</Link>
      </DashCard>
    ),
    load: (size) => (
      <DashCard size={size} title={w("load", "Loadings & receiving")} sub={s.t("n_open_loadings", "{n} open loadings").replace("{n}", n0(data.loadings.total))} testId="brdash-load">
        <div className="dk-tw">
          <table className="dk-t">
            <thead>
              <tr>
                <th>{s.t("col_loading_no", "Loading no.")}</th>
                <th>{s.t("col_goods", "Goods")}</th>
                <th>{s.t("col_container", "Container")}</th>
                <th className="n">{s.t("col_qty", "Quantity")}</th>
                <th>{s.t("col_status", "Status")}</th>
                <th>{s.t("col_eta", "ETA")}</th>
              </tr>
            </thead>
            <tbody>
              {data.loadings.items.length === 0 ? (
                <tr><td colSpan={6} className="dk-empty">{s.t("load_none", "No open loadings.")}</td></tr>
              ) : (
                data.loadings.items.map((x) => (
                  <tr key={x.id}>
                    <td><b>{x.no || "—"}</b></td>
                    <td>{x.goods || "—"}</td>
                    <td>{x.container || "—"}</td>
                    <td className="n">{n0(x.qty)}</td>
                    <td>{loadStatus(x.status)}</td>
                    <td>{dayText(x.eta)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <Link href={"/dashboard/purchase/purchase-loading-records" as Route} className="dk-note">{s.t("open_loadings", "Open loading records")} →</Link>
      </DashCard>
    ),
    appr: (size) => (
      <DashCard size={size} title={w("appr", "My pending approvals")} sub={g("sadash.n_waiting", "{n} waiting").replace("{n}", n0(data.approvals.total))} testId="brdash-appr">
        {data.approvals.items.length === 0 ? (
          <p className="dk-empty">{g("sadash.appr_none", "Nothing is waiting for approval.")}</p>
        ) : (
          data.approvals.items.map((a) => (
            <DashRow key={a.id} dot="#f59e0b" end={<StatusPill tone="amber">{g("sadash.pending", "Pending")}</StatusPill>}>
              <b>{actionLabel(a.action, a.target)}</b>
              <br />
              <small>{[a.requestNo, `${dayText(a.createdAt)} · ${time(a.createdAt)}`].filter(Boolean).join(" · ")}</small>
            </DashRow>
          ))
        )}
      </DashCard>
    ),
    svp: (size) => (
      <DashCard size={size} title={w("svp", "Sales vs Purchase (12 months)")} sub={s.t("svp_sub", "12 months · {cur}").replace("{cur}", cur)} testId="brdash-svp">
        {financialsHidden ? hiddenNote : (
          <>
            <MonthBars
              months={data.monthly.map((m) => ({ label: months[m.month] ?? "", a: m.sales, b: m.purchases }))}
              a={{ label: g("sadash.sales", "Sales"), color: "#2563eb" }}
              b={{ label: g("sadash.purchase", "Purchase"), color: "#f59e0b" }}
              titleOf={(m) => `${m.label} · ${g("sadash.sales", "Sales")} ${money(m.a)} · ${g("sadash.purchase", "Purchase")} ${money(m.b)}`}
            />
            <Legend
              items={[
                { label: `${g("sadash.sales", "Sales")} · ${s.t("n_bills", "{n} bills").replace("{n}", n0(f.salesBills))}`, color: "#2563eb" },
                { label: `${g("sadash.purchase", "Purchase")} · ${s.t("n_bills", "{n} bills").replace("{n}", n0(f.purchaseBills))}`, color: "#f59e0b" }
              ]}
            />
          </>
        )}
      </DashCard>
    ),
    live: (size) => (
      <DashCard size={size} title={w("live", "Users online")} sub={s.t("users_sub", "{online} online · {total} users").replace("{online}", n0(data.users.online)).replace("{total}", n0(data.users.total))} testId="brdash-live">
        {data.users.items.length === 0 ? (
          <p className="dk-empty">{g("sadash.live_none", "Nobody is online right now.")}</p>
        ) : (
          data.users.items.map((u) => (
            <DashRow key={u.userId} dot="#22c55e" end={<StatusPill tone="green">{g("sadash.online", "Online")}</StatusPill>}>
              <b>{u.name || "—"}</b>{u.code ? ` · ${u.code}` : ""}
              <br />
              <small>{g("sadash.last_seen", "Last seen {t}").replace("{t}", time(u.lastSeen))}</small>
            </DashRow>
          ))
        )}
      </DashCard>
    ),
    quick: (size) => (
      <DashCard size={size} title={w("quick", "Quick actions")} testId="brdash-quick">
        <QuickLinks
          items={[
            { label: g("sadash.q_cash", "Daily cash entry"), href: "/dashboard/roznamcha/cash-entry" },
            { label: g("sadash.q_purchase", "Purchase booking"), href: "/dashboard/purchase/new-purchase-booking-order" },
            { label: g("sadash.q_sales", "Sales booking"), href: "/dashboard/sales/new-sales-booking-order" },
            { label: g("sadash.q_loading", "Loading"), href: "/dashboard/purchase/purchase-loading-records" },
            { label: g("sadash.q_ledger", "Ledger"), href: "/dashboard/ledger/detailed" },
            { label: g("sadash.q_reports", "Reports"), href: "/dashboard/reports" }
          ]}
        />
      </DashCard>
    )
  };

  const go = (v: string) => {
    const [kind, id] = v.split(":");
    if (kind === "role") router.push(DASHBOARD_ROLE_META[id as DashboardRole].dashboardHref as Route);
    else if (id && id !== b.id) router.push(`/dashboard/city?branchId=${id}` as Route);
  };
  const branchLabel = (x: BranchOption) => `${g(meta.labelKey, meta.label)} · ${x.name}${x.code ? ` (${x.code})` : ""}${x.countryName ? ` · ${x.countryName}` : ""}`;
  const title = s.t("title", "Branch Dashboard");

  return (
    <DashboardRoot role="branch" testId="branch-dashboard">
      <DemoTopBar testId="branch-top" icon={<Building2 />} title={title} onBack={() => router.back()} backLabel={g("pa.back", "Back")}>
        <select aria-label={g("dashk.role_country", "Role and country")} className={`${demoSelect} max-w-full`} value={`branch:${b.id}`} onChange={(e) => go(e.target.value)} data-testid="branch-picker">
          {isSuperAdmin ? (
            <optgroup label={s.t("grp_dashboards", "Dashboards")}>
              {DASHBOARD_ROLES.filter((r) => r !== "branch").map((r) => (
                <option key={r} value={`role:${r}`}>
                  {g(DASHBOARD_ROLE_META[r].labelKey, DASHBOARD_ROLE_META[r].label)} · {g(DASHBOARD_ROLE_META[r].scopeKey, DASHBOARD_ROLE_META[r].scope)}
                </option>
              ))}
            </optgroup>
          ) : null}
          <optgroup label={g("sadash.k_branches", "Branches")}>
            {(branches.some((x) => x.id === b.id) ? branches : [{ id: b.id, type: b.type, name: b.name, code: b.code, countryId: null, countryName: b.countryName, currency: cur }, ...branches]).map((x) => (
              <option key={x.id} value={`branch:${x.id}`}>{branchLabel(x)}</option>
            ))}
          </optgroup>
        </select>
        <Link href={`/dashboard/city/shipping-line?branchId=${b.id}` as Route} className={demoGhostBtn} data-testid="branch-shipping-link">
          <Ship className="h-3.5 w-3.5" aria-hidden />
          {s.t("shipping", "Shipping")}
        </Link>
        {isSuperAdmin ? (
          <Link href={meta.settingsHref as Route} className={demoWhiteBtn} data-testid="branch-dashboard-settings">
            <Settings2 className="h-3.5 w-3.5" aria-hidden />
            {g("dashk.dashboard_settings", "Dashboard settings")}
          </Link>
        ) : null}
        <PagePrintMenu title={`${title} — ${b.name}`} />
        <button type="button" className={`${demoGhostBtn} w-8 justify-center px-0`} aria-label={g("common.close", "Close")} onClick={() => router.back()}>
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      </DemoTopBar>
      {data.error ? <div className="dk-err" role="alert">{g("cpage.branch_load_error", "Branch data could not load:")} {data.error}</div> : null}
      <DashboardGrid role="branch" config={config} renderers={R} />
    </DashboardRoot>
  );
}
