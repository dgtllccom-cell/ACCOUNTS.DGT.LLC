"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Download, MoreVertical, RefreshCw, Search, X, Pencil, History, Printer, Truck, Users, Globe2, Wallet } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { ScopeFilter, useScopeFilter } from "@/components/layout/top-bar-tools";
import { DEMO_CARD_COLORS, DemoCard, DemoCards, DemoChip, DemoListBar, DemoRows, DemoTablePanel, DemoTile, DemoTileRow, DemoTopBar, demoGhostBtn, demoInput, demoListBtn } from "@/components/design/demo-kit";
import { ColumnsButton, GoodsLine, useColumnPrefs, type ColumnDef } from "@/components/design/table-tools";
import { SearchFilterField, SearchFilters, inDateRange, optionsOf, sfControl } from "@/components/filters/search-filters-modal";
import { GmailPagination } from "@/components/ui/gmail-pagination";
import { useGmailPage } from "@/components/ui/use-gmail-page";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { printStore } from "@/lib/store/print-store";
import { cn } from "@/lib/utils";
import { RegisterBreakdownCard, RegisterCards, RegisterStatusCard, RegisterSummaryCard, registerBreakdown, registerMoney, registerStatus, registerViewLevel, usdSummary, usdTotals, useUsdRates } from "@/components/registers/register-chrome";
import { RgAccounts, RgBranchOrUser, RgHead, RgMoney, RgSerial, RgSub, rgGroupTh, rgNum, rgTd } from "@/components/design/register-cells";
import {
  billCurrencies, billPayState, boardRegLine, boardTotals, filterRows, groupRows, inCurrency, isFullyPaid,
  type BoardFilter, type BoardKind, type BoardRow, type BoardViewer, type GoodsStage,
} from "@/lib/transfer-board/model";

/**
 * Transfer Payment board — the one design shared by the four transferred-bill pages.
 * Every figure comes from GET /api/erp/transfer-board (the original bills, scoped to the user). Payments are made from
 * Payment Management, so the board has no Pay button: the ⋮ menu offers Edit · Payment history · Print only.
 */

type Me = { name: string; lastLogin: string; usersActive: number; countries: number; branches: number } | null;
type Money = { currency: string; amount: number }[];

const KIND_TITLE: Record<BoardKind, [string, string]> = {
  purchase_booking: ["title_purchase_booking", "Transport Payment Booking"],
  local_purchase: ["title_local_purchase", "Local Purchase Transfer Payment"],
  sales_booking: ["title_sales_booking", "Sales Transfer Payment"],
  local_sales: ["title_local_sales", "Local Sales Transfer Payment"],
};
const KIND_MODULE: Record<BoardKind, [string, string]> = {
  purchase_booking: ["module_purchase_booking", "Purchase Booking Module"],
  local_purchase: ["module_local_purchase", "Local Purchase Module"],
  sales_booking: ["module_sales_booking", "Sales Booking Module"],
  local_sales: ["module_local_sales", "Local Sales Module"],
};
const STAGE: Record<GoodsStage, [string, string, string]> = {
  pending: ["stage_pending", "Pending", "bg-slate-100 text-slate-600"],
  loading: ["stage_loading", "At loading", "bg-amber-100 text-amber-700"],
  at_sea: ["stage_at_sea", "At sea", "bg-sky-100 text-sky-700"],
  on_road: ["stage_on_road", "On road", "bg-sky-100 text-sky-700"],
  in_transit: ["stage_in_transit", "In transit", "bg-sky-100 text-sky-700"],
  in_store: ["stage_in_store", "In store", "bg-emerald-100 text-emerald-700"],
  out: ["stage_out", "Gone out", "bg-violet-100 text-violet-700"],
};

const PAY_KIND: Record<string, [string, string]> = {
  advance: ["pk_advance", "Advance"], remaining: ["pk_remaining", "Remaining"], final: ["pk_final", "Final"], credit: ["pk_credit", "Credit"],
  transport: ["pk_transport", "Transport"], payment: ["pk_payment", "Payment"], receipt: ["pk_receipt", "Receipt"],
};

const fmt = (n: number, lang: string) => new Intl.NumberFormat(lang === "en" ? "en-US" : lang, { maximumFractionDigits: 2 }).format(n || 0);
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function MoneyLines({ list, lang, empty = "—", className = "" }: { list: Money; lang: string; empty?: string; className?: string }) {
  if (!list.length) return <span className={className}>{empty}</span>;
  return (
    <span className={`flex flex-col ${className}`}>
      {list.map((m) => <span key={m.currency} className="font-mono tabular-nums" dir="ltr">{m.currency} {fmt(m.amount, lang)}</span>)}
    </span>
  );
}

/** Bill stage from the bill's own payment and goods figures (owner 26-Dec): advance → loading → transit → received → gone out. */
type BillStage = "invoice" | "remaining" | "loading" | "transit" | "received" | "out";
const STAGE_ORDER: BillStage[] = ["invoice", "loading", "transit", "received", "out"];
const STAGE_LABEL: Record<BillStage, [string, string]> = {
  invoice: ["rg_st_invoice", "Invoice (advance)"], remaining: ["rg_st_remaining", "Remaining payment"], loading: ["stage_loading", "At loading"],
  transit: ["stage_in_transit", "In transit"], received: ["rg_st_received", "Received"], out: ["stage_out", "Gone out"],
};
function billStage(r: BoardRow): BillStage {
  const g = r.goods.stage;
  if (g === "out") return "out";
  if (g === "in_store") return "received";
  if (g === "at_sea" || g === "on_road" || g === "in_transit") return "transit";
  if (r.bill.advance > 0 && r.bill.paid + 0.005 < r.bill.advance) return "invoice";
  if (r.bill.total > 0 && r.bill.paid <= 0.005 && r.bill.advance <= 0) return "invoice";
  return "loading";
}

function Bar({ parts }: { parts: { value: number; color: string }[] }) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  return (
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
      {total > 0 && parts.map((p, i) => <div key={i} className={p.color} style={{ width: `${(Math.max(0, p.value) / total) * 100}%` }} />)}
    </div>
  );
}

export function TransferPaymentBoard({ kind, classicHref }: { kind: BoardKind; classicHref?: string }) {
  const s = useErpScreen("tpb");
  const lang = s.lang;
  const isSales = kind === "sales_booking" || kind === "local_sales";
  // Owner demo 26-Dec: the register design for Purchase Booking and Sales Booking transport payment (local boards keep theirs).
  const regDesign = kind === "purchase_booking" || kind === "sales_booking";
  const [rows, setRows] = useState<BoardRow[]>([]);
  const [viewer, setViewer] = useState<BoardViewer>("branch");
  const [viewAs, setViewAs] = useState<BoardViewer | null>(null);
  const [me, setMe] = useState<Me>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<BoardFilter>("all");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [fCountry, setFCountry] = useState("");
  const [fBranch, setFBranch] = useState("");
  const [fCurrency, setFCurrency] = useState("");
  const [payState, setPayState] = useState<"all" | "pending" | "partial" | "completed">("all");
  const [menuId, setMenuId] = useState<string | null>(null);
  const [historyRow, setHistoryRow] = useState<BoardRow | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/erp/transfer-board?kind=${kind}&lang=${lang}`, { cache: "no-store", headers: { "x-erp-lang": lang } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error?.message || body?.message || String(res.status));
      const data = body?.data ?? body;
      setRows(Array.isArray(data.rows) ? data.rows : []);
      setViewer(data.viewer ?? "branch");
      setMe(data.me ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [kind, lang]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!menuId) return;
    const close = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuId(null); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menuId]);

  // Super Admin may look at the panels as a Country or Branch Admin would; other roles see only their own view.
  const activeView: BoardViewer = viewer === "super" ? (viewAs ?? "super") : viewer;
  // The one role + country/branch dropdown narrows the rows already loaded (the server still scopes them).
  const sf = useScopeFilter(rows, (r) => r.countryName, (r) => r.branchName);
  const chosen = useMemo(() => filterRows(sf.filtered, filter, search).filter((r) => inDateRange(r.date, dateFrom, dateTo) && (!fCountry || r.countryName === fCountry) && (!fBranch || r.branchName === fBranch) && inCurrency(r, fCurrency)), [sf.filtered, filter, search, dateFrom, dateTo, fCountry, fBranch, fCurrency]);
  // The chosen currency keeps only the bills bought in it, in the table and in the cards; a tile of the status card narrows the table alone.
  const visible = useMemo(() => (payState === "all" ? chosen : chosen.filter((r) => billPayState(r) === payState)), [chosen, payState]);
  const gp = useGmailPage(visible);
  const cardsLikeBooking = kind === "purchase_booking";
  const totals = useMemo(() => boardTotals(cardsLikeBooking ? chosen : rows), [cardsLikeBooking, chosen, rows]);
  const groups = useMemo(() => groupRows(rows, activeView), [rows, activeView]);
  const counts = useMemo(() => ({ all: rows.length, outstanding: rows.filter((r) => !isFullyPaid(r)).length, paid: rows.filter((r) => isFullyPaid(r)).length }), [rows]);
  const currencies = useMemo(() => billCurrencies(rows), [rows]);
  // Cards of the Purchase Booking register: USD at the latest daily rate for the Super Admin, the local currency for a country or branch.
  const cardView = registerViewLevel(activeView, fCountry, fBranch);
  const usdRates = useUsdRates(cardsLikeBooking && (cardView === "super" || Boolean(fCurrency)));
  const regLines = useMemo(() => chosen.map((r) => boardRegLine(r)), [chosen]);
  const summary = useMemo(() => {
    const local = registerMoney(regLines);
    if (!fCurrency) return cardView === "super" ? usdSummary(local, usdRates).lines : local;
    // one purchase currency: its own total first, then the same bills in USD
    const own = registerMoney(chosen.map((r) => boardRegLine(r, true))), usd = usdTotals(local, usdRates);
    return fCurrency !== "USD" && usd.line && !usd.missing.length ? [...own, usd.line] : own;
  }, [regLines, chosen, cardView, usdRates, fCurrency]);
  const payCounts = useMemo(() => ({ pending: chosen.filter((r) => billPayState(r) === "pending").length, partial: chosen.filter((r) => billPayState(r) === "partial").length, completed: chosen.filter((r) => billPayState(r) === "completed").length }), [chosen]);
  const breakdown = useMemo(() => registerBreakdown(fCurrency ? chosen.map((r) => boardRegLine(r, true)) : regLines, cardView), [regLines, chosen, cardView, fCurrency]);
  const cardsBack = cardView === "branch" && activeView !== "branch" ? { label: s.t("all_branches", "All branches"), run: () => setFBranch("") } : cardView === "country" && activeView === "super" ? { label: s.t("all_countries", "All countries"), run: () => { setFCountry(""); setFBranch(""); } } : null;
  const roleLabel = (v: BoardViewer) => v === "super" ? s.t("role_super", "Super Admin") : v === "country" ? s.t("role_country", "Country Admin") : s.t("role_branch", "Branch Admin");
  const groupTitle = activeView === "super" ? s.t("panel2_country", "Country-wise bills") : activeView === "country" ? s.t("panel2_branch", "Branch-wise bills") : s.t("panel2_user", "User-wise bills");
  const groupCol = activeView === "super" ? s.t("col_country", "Country") : activeView === "country" ? s.t("col_branch", "Branch") : s.t("col_user", "User");


  const exportCsv = () => {
    const head = [s.t("h_booking", "Booking no"), s.t("h_bill", "Bill / Invoice"), s.t("h_date", "Date"), s.t("col_country", "Country"), s.t("col_branch", "Branch"), s.t("col_user", "User"),
      s.t("h_account", "Relevant account"), s.t("h_goods", "Goods"), s.t("qty", "Qty"), s.t("currency", "Currency"), s.t("bill_total", "Bill total"), s.t("total_paid", "Total paid"), s.t("remaining", "Remaining"),
      s.t("t_payable", "Transport payable"), s.t("t_remaining", "Transport remaining"), s.t("balance", "Balance")];
    const lines = visible.map((r) => [r.bookingNo, r.billNo, r.date, r.countryName, r.branchName, r.userName, r.purchaseAccount.name, r.goodsName, r.qty, r.bill.currency,
      r.bill.total, r.bill.paid, r.bill.remaining, r.transport?.payable ?? "", r.transport?.remaining ?? "", r.goods.balance]);
    const csv = [head, ...lines].map((l) => l.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${kind}-transfer-payment.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const printRow = (r: BoardRow) => {
    const line = (k: string, v: unknown) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`;
    const money = (cur: string, n: number) => `${cur} ${fmt(n, lang)}`;
    const html = `<html dir="${s.dir}"><head><meta charset="utf-8"><title>${esc(r.bookingNo)}</title><style>
      body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a} h1{font-size:18px;margin:0 0 4px} p{margin:0 0 16px;color:#64748b;font-size:12px}
      table{width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px} th,td{border:1px solid #e2e8f0;padding:6px 8px;text-align:start} th{background:#f8fafc;width:38%}
      </style></head><body><h1>${esc(s.t(KIND_TITLE[kind][0], KIND_TITLE[kind][1]))}</h1><p>${esc(r.bookingNo)} · ${esc(r.date)}</p><table>
      ${line(s.t("h_bill", "Bill / Invoice"), r.billNo)}${line(s.t("serials", "Serials"), [r.superSerial, r.countrySerial, r.branchSerial].filter(Boolean).join(" / "))}
      ${line(s.t("col_country", "Country") + " / " + s.t("col_branch", "Branch"), `${r.countryName} / ${r.branchName}`)}${line(s.t("col_user", "User"), r.userName)}
      ${line(isSales ? s.t("acc_customer", "Customer account") : s.t("acc_purchase", "Purchase account"), `${r.purchaseAccount.name} ${r.purchaseAccount.code}`)}
      ${line(isSales ? s.t("acc_sales", "Sales account") : s.t("acc_supplier", "Supplier / sales account"), `${r.salesAccount.name} ${r.salesAccount.code}`)}
      ${line(s.t("h_goods", "Goods"), `${r.goodsName} · ${fmt(r.qty, lang)} ${r.unit} · ${s.t("gross", "Gross")} ${fmt(r.grossKg, lang)} kg · ${s.t("net", "Net")} ${fmt(r.netKg, lang)} kg`)}
      ${line(s.t("bill_total", "Bill total"), money(r.bill.currency, r.bill.total))}${line(isSales ? s.t("total_received", "Total received") : s.t("total_paid", "Total paid"), money(r.bill.currency, r.bill.paid))}
      ${line(s.t("remaining", "Remaining"), money(r.bill.currency, r.bill.remaining))}
      ${r.transport ? line(s.t("h_transport", "Transporter & mode"), [r.transport.company, r.transport.mode, r.transport.container, r.transport.driver, r.transport.mobile].filter(Boolean).join(" · ")) + line(s.t("t_payable", "Transport payable"), money(r.transport.currency, r.transport.payable)) + line(s.t("t_remaining", "Transport remaining"), money(r.transport.currency, r.transport.remaining)) : ""}
      ${line(s.t("h_goods_pos", "Goods position — live"), `${s.t(STAGE[r.goods.stage][0], STAGE[r.goods.stage][1])} · ${s.t("bill_qty", "Bill quantity")} ${fmt(r.goods.billQty, lang)} · ${s.t("balance", "Balance")} ${fmt(r.goods.balance, lang)}`)}
      </table></body></html>`;
    printStore.openPrint(html, `${kind}-${r.bookingNo}`);
  };

  const colDefs: ColumnDef[] = [
    { key: "booking", label: s.t("h_booking", "Booking no") },
    { key: "bill", label: s.t("h_bill_date", "Bill / Invoice & date") },
    { key: "account", label: s.t("h_account", "Relevant account") },
    { key: "goods", label: s.t("h_goods", "Goods") },
    { key: "transport", label: s.t("h_transport", "Transporter & mode") },
    { key: "tstatus", label: s.t("h_transport_status", "Transport payment status") },
    { key: "billpos", label: isSales ? s.t("h_sales_bill", "Sales bill position") : s.t("h_purchase_bill", "Purchase bill position") },
    { key: "goodspos", label: s.t("h_goods_pos", "Goods position — live") },
    { key: "actions", label: s.t("h_actions", "Actions"), locked: true },
  ];
  const cols = useColumnPrefs(`tpb:${kind}`, colDefs);
  const colSpan = Math.max(1, cols.shownCount);
  const filters: { id: BoardFilter; label: string }[] = [
    { id: "all", label: s.t("f_all", "All bookings") },
    { id: "outstanding", label: s.t("f_outstanding", "Outstanding") },
    { id: "paid", label: s.t("f_paid", "Fully paid") },
  ];

  // Classic view and Export go into the ONE ⋮ Actions menu of the top bar.
  useErpPageMenu([
    ...(classicHref ? [{ key: "classic", label: s.t("classic", "Classic view"), onSelect: () => { window.location.href = classicHref; } }] : []),
    { key: "export", label: s.t("export_csv", "Export CSV"), icon: <Download className="h-4 w-4" aria-hidden />, onSelect: exportCsv }
  ], { hideDefaults: ["edit"] });

  const groupRowsForCard: Array<[string, string]> = groups.map((g) => [g.label, `${fmt(g.bills, lang)} ${s.t("bills", "Bills")} · ${g.totals.map((m) => `${m.currency} ${fmt(m.amount, lang)}`).join(" · ") || "—"}`]);

  return (
    <section dir={s.dir} className="space-y-3" data-testid="transfer-payment-board">
      {/* Demo kit: thin blue top bar (role + country · search · Refresh) · three page cards · list bar with the status chips */}
      <DemoTopBar
        testId="tpb-top"
        title={<span data-testid="tpb-title">{s.t(KIND_TITLE[kind][0], KIND_TITLE[kind][1])}</span>}
        icon={<Truck />}
        chips={[s.t(KIND_MODULE[kind][0], KIND_MODULE[kind][1])]}
      >
        <ScopeFilter
          scope={sf.scope}
          choices={sf.choices}
          value={sf.value}
          onChange={sf.setValue}
          roleText={roleLabel(activeView)}
          viewAs={viewer === "super" ? {
            value: activeView,
            onChange: (v) => setViewAs(v as BoardViewer),
            options: (["super", "country", "branch"] as BoardViewer[]).map((v) => ({ key: v, label: roleLabel(v), enabled: !loading }))
          } : undefined}
        />
        <label className="relative block w-full sm:w-64">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} data-testid="tpb-search"
            placeholder={s.t("search", "Search booking, bill, account, goods, transporter, container…")}
            className={`${demoInput} w-full ps-8`} />
        </label>
        <SearchFilters testId="tpb-filters" level={activeView}
          activeCount={(dateFrom || dateTo ? 1 : 0) + (filter !== "all" ? 1 : 0) + (search ? 1 : 0) + (fCountry ? 1 : 0) + (fBranch ? 1 : 0) + (fCurrency ? 1 : 0) + (payState !== "all" ? 1 : 0)}
          country={fCountry} onCountryChange={(v) => { setFCountry(v); setFBranch(""); }} countryOptions={optionsOf(rows, (r) => r.countryName)}
          branch={fBranch} onBranchChange={setFBranch} branchOptions={optionsOf(rows.filter((r) => !fCountry || r.countryName === fCountry), (r) => r.branchName)}
          status={filter === "all" ? "" : filter} onStatusChange={(v) => setFilter((v || "all") as BoardFilter)}
          statuses={filters.map((f) => ({ value: f.id === "all" ? "" : f.id, label: f.label, count: counts[f.id], tone: f.id === "paid" ? "emerald" as const : f.id === "outstanding" ? "rose" as const : "slate" as const }))}
          dateRange={{ from: dateFrom, to: dateTo }} onDateRangeChange={(a, b) => { setDateFrom(a); setDateTo(b); }}
          searchQuery={search} onSearchQueryChange={setSearch} searchPlaceholder={s.t("search", "Search booking, bill, account, goods, transporter, container…")}
          onReset={() => { setDateFrom(""); setDateTo(""); setFilter("all"); setSearch(""); setFCountry(""); setFBranch(""); setFCurrency(""); setPayState("all"); }}
          saveKey={`erp_filter_preset:tpb:${kind}`} preset={{ dateFrom, dateTo, filter, search, fCountry, fBranch, fCurrency }}>
          <SearchFilterField label={isSales ? s.t("currency", "Currency") : s.t("purchase_currency", "Purchase Currency")}>
            <select value={fCurrency} onChange={(e) => setFCurrency(e.target.value)} className={sfControl} data-testid="sf-currency">
              <option value="">{s.t("all_currencies", "All currencies")}</option>
              {currencies.map((c) => <option key={c.currency} value={c.currency}>{c.currency} ({fmt(c.bills, lang)})</option>)}
            </select>
          </SearchFilterField>
        </SearchFilters>
        <button type="button" onClick={() => void load()} data-testid="tpb-refresh" className={demoGhostBtn}>
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />{s.t("refresh", "Refresh")}
        </button>
      </DemoTopBar>

      {/* Three page cards, as in the demo: 1 · branch & user · 2 · bills per group · 3 · totals now (tiles on one level) */}
      {/* Purchase Booking transport payment: the same three cards as the Purchase Booking register (owner, 27-Dec), with the transport and goods figures of this page */}
      {cardsLikeBooking ? (
      <RegisterCards>
        <RegisterSummaryCard lang={lang} view={cardView} title={s.t("summary_purchase", "Purchase Booking Summary")} amountLabel={s.t("total_purchase", "Total Purchase")} lines={summary} sub={fCurrency ? `${s.t("purchase_currency", "Purchase Currency")}: ${fCurrency}` : undefined} testId="tpb-summary">
          <DemoTileRow cols={2}>
            <DemoTile color="#d97706" label={s.t("transport_payable", "Total transport payable")} value={<MoneyLines list={totals.transportPayable} lang={lang} className="text-xs" />} />
            <DemoTile color="#e11d48" label={s.t("transport_due", "Transport balance due")} value={<MoneyLines list={totals.transportDue} lang={lang} className="text-xs" />} />
          </DemoTileRow>
        </RegisterSummaryCard>
        <RegisterStatusCard lang={lang} view={cardView} {...registerStatus(regLines)} extra={payCounts} onPick={setPayState} testId="tpb-status">
          <DemoTileRow cols={2} flushTop>
            <DemoTile color="#059669" label={s.t("goods_balance", "Goods in purchase balance")} value={<MoneyLines list={totals.goodsBalance} lang={lang} className="text-xs" />} />
            <DemoTile color="#0284c7" label={s.t("goods_transit", "Goods in transit")} value={<MoneyLines list={totals.goodsInTransit} lang={lang} className="text-xs" />} />
          </DemoTileRow>
        </RegisterStatusCard>
        <RegisterBreakdownCard lang={lang} view={cardView} rows={breakdown} testId="tpb-breakdown"
          title={cardView === "super" ? s.t("panel2_country", "Country-wise bills") : cardView === "country" ? s.t("panel2_branch", "Branch-wise bills") : s.t("panel2_user", "User-wise bills")}
          firstCol={cardView === "branch" ? s.t("col_user", "User") : undefined}
          onPick={cardView === "super" ? setFCountry : cardView === "country" ? setFBranch : undefined} onBack={cardsBack?.run} backLabel={cardsBack?.label} />
      </RegisterCards>
      ) : (
      <DemoCards>
        <DemoCard title={s.t("panel3", "Totals now")} sub={s.t("totals_sub", "Bills, goods and transport")} icon={<Wallet />} color={DEMO_CARD_COLORS[0]}>
          <DemoTileRow cols={2}>
            <DemoTile color="#334155" label={s.t("total_bills", "Total bills")} value={fmt(totals.bills, lang)} />
            <DemoTile color="#334155" label={s.t("total_bill_amount", "Total bill amount")} value={<MoneyLines list={totals.billAmount} lang={lang} className="text-xs" />} />
          </DemoTileRow>
          <DemoTileRow cols={2} flushTop>
            <DemoTile color="#059669" label={isSales ? s.t("goods_to_load", "Goods still to load") : s.t("goods_balance", "Goods in purchase balance")} value={<MoneyLines list={totals.goodsBalance} lang={lang} className="text-xs" />} />
            <DemoTile color="#0284c7" label={s.t("goods_transit", "Goods in transit")} value={<MoneyLines list={totals.goodsInTransit} lang={lang} className="text-xs" />} />
          </DemoTileRow>
          <DemoTileRow cols={2} flushTop>
            <DemoTile color="#d97706" label={s.t("transport_payable", "Total transport payable")} value={<MoneyLines list={totals.transportPayable} lang={lang} className="text-xs" />} />
            <DemoTile color="#e11d48" label={s.t("transport_due", "Transport balance due")} value={<MoneyLines list={totals.transportDue} lang={lang} className="text-xs" />} />
          </DemoTileRow>
        </DemoCard>
        <DemoCard title={s.t("panel1", "Branch & user")} sub={roleLabel(activeView)} icon={<Users />} color={DEMO_CARD_COLORS[1]}>
          <div className="mb-2 break-words text-sm font-extrabold text-slate-900 dark:text-slate-100">{me?.name || "—"}</div>
          <DemoTileRow cols={2}>
            <DemoTile color={DEMO_CARD_COLORS[0]} label={s.t("countries", "Countries")} value={fmt(me?.countries ?? 0, lang)} />
            <DemoTile color={DEMO_CARD_COLORS[1]} label={s.t("branches", "Branches")} value={fmt(me?.branches ?? 0, lang)} />
          </DemoTileRow>
          <DemoTileRow cols={2} flushTop>
            <DemoTile color={DEMO_CARD_COLORS[2]} label={s.t("users_active", "Users active")} value={fmt(me?.usersActive ?? 0, lang)} />
            <DemoTile color={DEMO_CARD_COLORS[3]} label={s.t("open_bookings", "Open bookings")} value={fmt(totals.open, lang)} />
          </DemoTileRow>
          <div className="mt-2 text-[11px] font-semibold text-slate-500">{s.t("last_login", "Last login")}: <span dir="ltr" className="font-mono">{me?.lastLogin ? me.lastLogin.slice(0, 16).replace("T", " ") : "—"}</span></div>
        </DemoCard>
        <DemoCard title={groupTitle} sub={s.t("bills_and_totals", "Bills and totals")} icon={<Globe2 />} color={DEMO_CARD_COLORS[2]}>
          <DemoRows rows={groupRowsForCard.length ? groupRowsForCard : [["—", s.t("empty", "No transferred bills yet.")]]} />
        </DemoCard>
      </DemoCards>
      )}

      {/* Table: list bar (with the status chips) on top, pager at the bottom */}
      <DemoTablePanel>
        <DemoListBar title={s.t(KIND_TITLE[kind][0], KIND_TITLE[kind][1])} count={visible.length} testId="tpb-list-bar">
          <ColumnsButton prefs={cols} testId="tpb-columns" buttonClassName={demoListBtn} />
          {filters.map((f) => (
            <DemoChip key={f.id} on={filter === f.id} onClick={() => setFilter(f.id)} testId={`tpb-filter-${f.id}`}>
              {f.label} <span className="opacity-70">{fmt(counts[f.id], lang)}</span>
            </DemoChip>
          ))}
        </DemoListBar>
        <div className="overflow-x-auto">
        {regDesign ? (
        <table className="w-max min-w-full border-collapse text-xs" data-testid="tpb-register">
          <thead>
            <tr>
              <th colSpan={4} className={cn(rgGroupTh, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{s.t("rg_g_general", "General")}</th>
              <th colSpan={3} className={cn(rgGroupTh, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{s.t("rg_g_goods", "Goods")}</th>
              <th colSpan={4} className={cn(rgGroupTh, "bg-[#dbeafe] text-[#1d4ed8]")}>{isSales ? s.t("h_sales_bill", "Sales bill position") : s.t("h_purchase_bill", "Purchase bill position")}</th>
              <th colSpan={2} className={cn(rgGroupTh, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{s.t("rg_g_transport", "Transport")}</th>
              <th colSpan={2} className={cn(rgGroupTh, "bg-[#fee2e2] text-[#b91c1c]")}>{s.t("h_goods_pos", "Goods position — live")}</th>
            </tr>
            <tr>
              <RgHead label={s.t("h_booking", "Booking no")} sub={s.t("h_date", "Date")} />
              <RgHead label={s.t("rg_bill", "Bill / invoice no.")} sub={s.t("rg_invoice_date", "Invoice date")} />
              {activeView === "branch" ? <RgHead label={s.t("col_user", "User")} sub={s.t("rg_code_name", "Code · Name")} /> : <RgHead label={s.t("col_branch", "Branch")} />}
              <RgHead label={s.t("rg_accounts", "Relevant accounts")} sub={isSales ? s.t("rg_acc_cs", "C: Customer · S: Sales") : s.t("rg_acc_pv", "P: Purchase · V: Supplier")} />
              <RgHead label={s.t("rg_goods", "Goods name")} sub={s.t("rg_brand_size", "Brand · Size")} />
              <RgHead numeric label={s.t("qty", "Qty")} sub={s.t("rg_unit", "Unit")} />
              <RgHead numeric label={s.t("gross", "Gross")} sub={s.t("rg_net_kg", "Net weight (kg)")} />
              <RgHead numeric label={s.t("bill_total", "Bill total")} sub={s.t("rg_final_rate", "Final · exchange rate")} />
              <RgHead numeric label={isSales ? s.t("advance_received", "Advance received") : s.t("advance_paid", "Advance paid")} sub={isSales ? s.t("total_received", "Total received") : s.t("total_paid", "Total paid")} />
              <RgHead numeric label={s.t("remaining", "Remaining")} />
              <RgHead label={s.t("rg_stage", "Bill stage")} sub={s.t("rg_stage_sub", "Where the bill is now")} />
              <RgHead label={s.t("rg_transporter", "Transporter")} sub={s.t("rg_mode", "Mode")} />
              <RgHead numeric label={s.t("h_transport_status", "Transport payment status")} sub={s.t("rg_tpay_sub", "Payable · paid · remaining")} />
              <RgHead label={s.t("rg_goods_pos", "Goods position")} sub={s.t("rg_goods_pos_sub", "Bill · in · out · balance")} />
              <RgHead label={s.t("h_actions", "Actions")} />
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={15} className="px-3 py-10 text-center text-slate-400">{s.t("loading", "Loading…")}</td></tr>}
            {!loading && error && <tr><td colSpan={15} className="px-3 py-10 text-center text-rose-600" data-testid="tpb-error">{s.t("load_error", "Could not load the bills.")} {error}</td></tr>}
            {!loading && !error && visible.length === 0 && <tr><td colSpan={15} className="px-3 py-10 text-center text-slate-400" data-testid="tpb-empty">{s.t("empty", "No transferred bills yet.")}</td></tr>}
            {!loading && !error && gp.pageRows.map((r) => {
              const t = r.transport;
              const tState = !t || t.payable <= 0 ? "none" : t.remaining <= 0.005 ? "paid" : t.paid > 0 ? "partial" : "unpaid";
              const serials = [`${s.t("rg_serial_super", "Super admin serial")}: ${r.superSerial || "—"}`, `${s.t("rg_serial_country", "Country serial")}: ${r.countrySerial || "—"}`,
                `${s.t("rg_serial_branch", "Branch serial")}: ${r.branchSerial || "—"}`, `${s.t("h_booking", "Booking no")}: ${r.bookingNo || "—"}`];
              const stage = billStage(r);
              const stageTone = stage === "out" || stage === "received" ? "bg-[#d1fae5] text-[#047857] border-[#6ee7b7]" : stage === "transit" ? "bg-[#dbeafe] text-[#1d4ed8] border-[#93c5fd]" : stage === "invoice" ? "bg-[#fee2e2] text-[#b91c1c] border-[#fca5a5]" : "bg-[#fef3c7] text-[#92400e] border-[#fcd34d]";
              const stepIdx = STAGE_ORDER.indexOf(stage);
              return (
                <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40" data-testid="tpb-row">
                  <td className={cn(rgTd, "whitespace-nowrap")}><RgSerial no={r.bookingNo} serials={serials} date={r.date} /></td>
                  <td className={cn(rgTd, "whitespace-nowrap")}><RgSerial tone="slate" no={r.billNo} serials={serials} date={r.date} /></td>
                  <td className={cn(rgTd, "whitespace-nowrap")}>
                    <RgBranchOrUser level={activeView} code={r.branchCode} name={r.branchName} path={[r.countryName, r.mainBranchName, r.branchName].filter(Boolean).join(" › ")} userCode={r.userCode} userName={r.userName} />
                  </td>
                  <td className={rgTd}>
                    <RgAccounts lines={isSales
                      ? [{ tag: "C", tone: "green", code: r.purchaseAccount.code, name: r.purchaseAccount.name }, { tag: "S", tone: "amber", code: r.salesAccount.code, name: r.salesAccount.name }]
                      : [{ tag: "P", tone: "amber", code: r.purchaseAccount.code, name: r.purchaseAccount.name }, { tag: "V", tone: "green", code: r.salesAccount.code, name: r.salesAccount.name }]} />
                  </td>
                  <td className={cn(rgTd, "whitespace-nowrap")}><b>{r.goodsName || "—"}</b><RgSub>{[r.brand, r.size].filter(Boolean).join(" · ") || "—"}</RgSub></td>
                  <td className={cn(rgTd, rgNum)}><b className="text-[13px]" dir="ltr">{fmt(r.qty, lang)}</b><RgSub>{r.unit || "—"}</RgSub></td>
                  <td className={cn(rgTd, rgNum)}><span dir="ltr">{fmt(r.grossKg, lang)}</span><RgSub><span dir="ltr">{fmt(r.netKg, lang)}</span></RgSub></td>
                  <td className={cn(rgTd, rgNum)}>
                    <RgMoney value={fmt(r.bill.total, lang)} cur={r.bill.currency}
                      sub={r.final ? `${fmt(r.final.total, lang)} ${r.final.currency}${r.final.rate ? ` · ${s.t("rg_rate", "rate")} ${r.final.rate}` : ""}` : undefined} />
                  </td>
                  <td className={cn(rgTd, rgNum)}>
                    {r.bill.advance > 0 ? <RgMoney tone="green" value={fmt(r.bill.advance, lang)} cur={r.bill.currency} sub={`${fmt(r.bill.paid, lang)} ${r.bill.currency}`} /> : <><span className="text-slate-400">—</span>{r.bill.paid > 0 ? <RgSub><span dir="ltr">{fmt(r.bill.paid, lang)} {r.bill.currency}</span></RgSub> : null}</>}
                  </td>
                  <td className={cn(rgTd, rgNum)}><RgMoney tone="red" value={fmt(r.bill.remaining, lang)} cur={r.bill.currency} /></td>
                  <td className={cn(rgTd, "min-w-[150px]")}>
                    <span className={cn("inline-block whitespace-nowrap rounded-md border px-2 py-0.5 text-[10.5px] font-black", stageTone)} data-testid="tpb-stage">{s.t("now", "Now")}: {s.t(STAGE_LABEL[stage][0], STAGE_LABEL[stage][1])}</span>
                    <div className="mt-1 flex gap-0.5">{STAGE_ORDER.map((k, i) => <i key={k} className={cn("block h-1.5 flex-1 rounded", i < stepIdx ? "bg-emerald-500" : i === stepIdx ? "bg-amber-500" : "bg-slate-200 dark:bg-slate-700")} />)}</div>
                    {r.goods.eta ? <RgSub>{s.t("eta", "ETA")} <span dir="ltr">{r.goods.eta}</span></RgSub> : null}
                  </td>
                  <td className={cn(rgTd, "whitespace-nowrap")}>
                    {t ? <>
                      <span>{t.mode ? <span className="me-1 rounded bg-violet-50 px-1 text-[10px] font-black text-violet-700">{t.mode}</span> : null}<b>{t.company || "—"}</b></span>
                      {(t.container || t.driver) ? <RgSub><span dir="ltr">{[t.container, t.driver, t.mobile].filter(Boolean).join(" · ")}</span></RgSub> : null}
                    </> : <span className="text-slate-400">—</span>}
                  </td>
                  <td className={cn(rgTd, rgNum, "whitespace-nowrap")}>
                    {t && t.payable > 0 ? <>
                      <RgMoney value={fmt(t.payable, lang)} cur={t.currency} sub={`${s.t("paid", "Paid")} ${fmt(t.paid, lang)} · ${s.t("remaining", "Remaining")} ${fmt(t.remaining, lang)}`} />
                      <span className={cn("mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10.5px] font-black", tState === "paid" ? "bg-emerald-100 text-emerald-700" : tState === "partial" ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700")}>
                        {tState === "paid" ? s.t("st_paid", "Paid") : tState === "partial" ? s.t("st_partial", "Partial") : s.t("st_unpaid", "Unpaid")}
                      </span>
                    </> : <span className="text-[11px] text-slate-400">{s.t("no_transport_charge", "No transport charge")}</span>}
                  </td>
                  <td className={cn(rgTd, "whitespace-nowrap")}>
                    <div className="grid grid-cols-[auto_auto] gap-x-2.5 text-[11px]">
                      <span className="text-slate-500">{s.t("bill_qty", "Bill quantity")}</span><b className="text-end font-mono" dir="ltr">{fmt(r.goods.billQty, lang)}</b>
                      <span className="text-slate-500">{s.t("rg_in_out", "In · out")}</span><b className="text-end font-mono" dir="ltr">{fmt(r.goods.entered, lang)} · {fmt(r.goods.goneOut, lang)}</b>
                      <span className="text-slate-500">{s.t("balance", "Balance")}</span><b className="text-end font-mono" dir="ltr">{fmt(r.goods.balance, lang)}</b>
                    </div>
                    <div className="mt-1"><Bar parts={[{ value: r.goods.goneOut, color: "bg-violet-500" }, { value: r.goods.balance, color: "bg-emerald-500" }, { value: r.goods.pending, color: "bg-amber-400" }]} /></div>
                  </td>
                  <td className={cn(rgTd, "relative text-center")}>
                    <button type="button" aria-label={s.t("h_actions", "Actions")} onClick={() => setMenuId((m) => (m === r.id ? null : r.id))} data-testid="tpb-menu"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                      <MoreVertical className="h-4 w-4" />
                    </button>
                    {menuId === r.id && (
                      <div ref={menuRef} className="absolute end-3 top-12 z-30 w-44 rounded-xl border border-slate-200 bg-white p-1 text-start shadow-xl dark:border-slate-700 dark:bg-slate-900">
                        <Link href={r.editHref as any} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800" data-testid="tpb-edit"><Pencil className="h-3.5 w-3.5" />{s.t("edit", "Edit")}</Link>
                        <button type="button" onClick={() => { setHistoryRow(r); setMenuId(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800" data-testid="tpb-history"><History className="h-3.5 w-3.5" />{s.t("payment_history", "Payment history")}</button>
                        <button type="button" onClick={() => { printRow(r); setMenuId(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800" data-testid="tpb-print"><Printer className="h-3.5 w-3.5" />{s.t("print", "Print")}</button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        ) : (
        <table className="min-w-[1500px] w-full text-[12.5px]">
          <thead className="bg-slate-50 text-[11px] font-extrabold uppercase tracking-wide text-slate-500 dark:bg-slate-800">
            <tr>
              {colDefs.filter((c) => cols.isOn(c.key)).map((c) => <th key={c.key} className={`px-3 py-3 ${s.textStart} whitespace-nowrap`}>{c.label}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading && <tr><td colSpan={colSpan} className="px-3 py-10 text-center text-slate-400">{s.t("loading", "Loading…")}</td></tr>}
            {!loading && error && <tr><td colSpan={colSpan} className="px-3 py-10 text-center text-rose-600" data-testid="tpb-error">{s.t("load_error", "Could not load the bills.")} {error}</td></tr>}
            {!loading && !error && visible.length === 0 && <tr><td colSpan={colSpan} className="px-3 py-10 text-center text-slate-400" data-testid="tpb-empty">{s.t("empty", "No transferred bills yet.")}</td></tr>}
            {!loading && !error && gp.pageRows.map((r) => {
              const t = r.transport;
              const tState = !t || t.payable <= 0 ? "none" : t.remaining <= 0.005 ? "paid" : t.paid > 0 ? "partial" : "unpaid";
              const billPct = r.bill.total > 0 ? Math.min(100, Math.round((r.bill.paid / r.bill.total) * 100)) : 0;
              return (
                <tr key={r.id} className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/40" data-testid="tpb-row">
                  {cols.isOn("booking") && <td className="px-3 py-3">
                    <div className="whitespace-nowrap font-mono text-sm font-black text-indigo-700 dark:text-indigo-300" dir="ltr">{r.bookingNo || "—"}</div>
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200">{r.branchName || "—"}</div>
                    <div className="text-xs text-slate-500">{r.userName || "—"}</div>
                  </td>}
                  {cols.isOn("bill") && <td className="px-3 py-3">
                    <div className="font-mono font-bold" dir="ltr">{r.billNo || "—"}</div>
                    <div className="text-xs text-slate-500" dir="ltr">{[r.superSerial, r.countrySerial, r.branchSerial].filter(Boolean).join(" · ") || "—"}</div>
                    <div className="text-xs text-slate-500" dir="ltr">{r.date}</div>
                    <div className="text-xs text-slate-400">{r.countryName}</div>
                  </td>}
                  {cols.isOn("account") && <td className="px-3 py-3">
                    <div className="text-xs font-black uppercase text-slate-400">{isSales ? s.t("acc_customer", "Customer account") : s.t("acc_purchase", "Purchase account")}</div>
                    <div className="font-bold">{r.purchaseAccount.name || "—"} <span className="font-mono text-xs text-slate-400" dir="ltr">{r.purchaseAccount.code}</span></div>
                    <div className="mt-1 text-xs font-black uppercase text-slate-400">{isSales ? s.t("acc_sales", "Sales account") : s.t("acc_supplier", "Supplier / sales account")}</div>
                    <div className="font-bold">{r.salesAccount.name || "—"} <span className="font-mono text-xs text-slate-400" dir="ltr">{r.salesAccount.code}</span></div>
                  </td>}
                  {cols.isOn("goods") && <td className="px-3 py-3">
                    <div className="font-bold">{r.goodsName || "—"}</div>
                    <GoodsLine qty={r.qty} unit={r.unit} gross={r.grossKg} net={r.netKg} className="whitespace-nowrap" />
                  </td>}
                  {cols.isOn("transport") && <td className="px-3 py-3">
                    {t ? <>
                      <div className="font-bold">{t.company || "—"}</div>
                      <div className="text-xs text-indigo-600">{t.mode || "—"}</div>
                      <div className="font-mono text-xs" dir="ltr">{t.container || "—"}</div>
                      <div className="text-xs text-slate-500">{t.driver || "—"} <span className="font-mono" dir="ltr">{t.mobile}</span></div>
                    </> : <span className="text-slate-400">—</span>}
                  </td>}
                  {cols.isOn("tstatus") && <td className="px-3 py-3">
                    {t && t.payable > 0 ? <>
                      <div className="grid grid-cols-[auto_1fr] gap-x-2 text-xs [&>span:nth-child(odd)]:whitespace-nowrap">
                        <span className="text-slate-500">{s.t("payable", "Payable")}</span><span className="font-mono font-bold" dir="ltr">{t.currency} {fmt(t.payable, lang)}</span>
                        <span className="text-slate-500">{s.t("paid", "Paid")}</span><span className="font-mono text-emerald-700" dir="ltr">{fmt(t.paid, lang)}</span>
                        <span className="text-slate-500">{s.t("remaining", "Remaining")}</span><span className="font-mono font-bold text-rose-600" dir="ltr">{fmt(t.remaining, lang)}</span>
                      </div>
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-black uppercase ${tState === "paid" ? "bg-emerald-100 text-emerald-700" : tState === "partial" ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700"}`}>
                        {tState === "paid" ? s.t("st_paid", "Paid") : tState === "partial" ? s.t("st_partial", "Partial") : s.t("st_unpaid", "Unpaid")}
                      </span>
                      {t.due && <div className="text-xs text-slate-400">{s.t("due", "Due")} <span dir="ltr">{t.due}</span></div>}
                    </> : <span className="text-xs text-slate-400">{s.t("no_transport_charge", "No transport charge")}</span>}
                  </td>}
                  {cols.isOn("billpos") && <td className="px-3 py-3">
                    <div className="grid grid-cols-[auto_1fr] gap-x-2 text-xs [&>span:nth-child(odd)]:whitespace-nowrap">
                      <span className="text-slate-500">{s.t("bill_total", "Bill total")}</span><span className="font-mono font-bold" dir="ltr">{r.bill.currency} {fmt(r.bill.total, lang)}</span>
                      <span className="text-slate-500">{isSales ? s.t("advance_received", "Advance received") : s.t("advance_paid", "Advance paid")}</span><span className="font-mono" dir="ltr">{fmt(r.bill.advance, lang)}</span>
                      <span className="text-slate-500">{isSales ? s.t("total_received", "Total received") : s.t("total_paid", "Total paid")}</span><span className="font-mono text-emerald-700" dir="ltr">{fmt(r.bill.paid, lang)}</span>
                      <span className="text-slate-500">{s.t("remaining", "Remaining")}</span><span className="font-mono font-bold text-rose-600" dir="ltr">{fmt(r.bill.remaining, lang)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2"><Bar parts={[{ value: r.bill.paid, color: "bg-emerald-500" }, { value: r.bill.remaining, color: "bg-rose-400" }]} /><span className="font-mono text-xs text-slate-500">{billPct}%</span></div>
                  </td>}
                  {cols.isOn("goodspos") && <td className="px-3 py-3">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-black uppercase ${STAGE[r.goods.stage][2]}`} data-testid="tpb-stage">{s.t("now", "Now")}: {s.t(STAGE[r.goods.stage][0], STAGE[r.goods.stage][1])}</span>
                    {r.goods.eta && <div className="text-xs text-slate-400">{s.t("eta", "ETA")} <span dir="ltr">{r.goods.eta}</span></div>}
                    <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-xs [&>span:nth-child(odd)]:whitespace-nowrap">
                      <span className="text-slate-500">{s.t("bill_qty", "Bill quantity")}</span><span className="font-mono" dir="ltr">{fmt(r.goods.billQty, lang)}</span>
                      <span className="text-slate-500">{isSales ? s.t("for_bill", "Taken for bill") : s.t("entered", "Entered / received")}</span><span className="font-mono" dir="ltr">{fmt(r.goods.entered, lang)}</span>
                      <span className="text-slate-500">{isSales ? s.t("loaded_out", "Loaded / out") : s.t("gone_out", "Gone out")}</span><span className="font-mono" dir="ltr">{fmt(r.goods.goneOut, lang)}</span>
                      <span className="text-slate-500">{s.t("balance", "Balance")}</span><span className="font-mono font-bold" dir="ltr">{fmt(r.goods.balance, lang)}</span>
                    </div>
                    <div className="mt-1.5"><Bar parts={[{ value: r.goods.goneOut, color: "bg-violet-500" }, { value: r.goods.balance, color: "bg-emerald-500" }, { value: r.goods.pending, color: "bg-amber-400" }]} /></div>
                    <div className="mt-0.5 flex gap-2 whitespace-nowrap text-xs text-slate-400"><span>■ {s.t("legend_out", "Out")}</span><span className="text-emerald-600">■ {s.t("legend_store", "In store")}</span><span className="text-amber-500">■ {s.t("legend_pending", "Pending")}</span></div>
                  </td>}
                  {cols.isOn("actions") && <td className="relative px-3 py-3 text-center">
                    <button type="button" aria-label={s.t("h_actions", "Actions")} onClick={() => setMenuId((m) => (m === r.id ? null : r.id))} data-testid="tpb-menu"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                      <MoreVertical className="h-4 w-4" />
                    </button>
                    {menuId === r.id && (
                      <div ref={menuRef} className="absolute end-3 top-12 z-30 w-44 rounded-xl border border-slate-200 bg-white p-1 text-start shadow-xl dark:border-slate-700 dark:bg-slate-900">
                        <Link href={r.editHref as any} className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800" data-testid="tpb-edit"><Pencil className="h-3.5 w-3.5" />{s.t("edit", "Edit")}</Link>
                        <button type="button" onClick={() => { setHistoryRow(r); setMenuId(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800" data-testid="tpb-history"><History className="h-3.5 w-3.5" />{s.t("payment_history", "Payment history")}</button>
                        <button type="button" onClick={() => { printRow(r); setMenuId(null); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800" data-testid="tpb-print"><Printer className="h-3.5 w-3.5" />{s.t("print", "Print")}</button>
                      </div>
                    )}
                  </td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        )}
        </div>
        {!loading && visible.length > 0 ? (
          <div className="flex justify-end border-t border-slate-100 px-3 py-2 dark:border-slate-800">
            <GmailPagination total={visible.length} {...gp.pager} />
          </div>
        ) : null}
      </DemoTablePanel>

      {historyRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" data-testid="tpb-history-modal">
          <div dir={s.dir} className="max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <div className="text-sm font-black">{s.t("payment_history", "Payment history")}</div>
                <div className="font-mono text-xs text-slate-500" dir="ltr">{historyRow.bookingNo}</div>
              </div>
              <button type="button" onClick={() => setHistoryRow(null)} aria-label={s.t("close", "Close")} className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
            </div>
            {historyRow.payments.length === 0 ? <div className="py-6 text-center text-xs text-slate-400">{s.t("no_payments", "No payments recorded yet.")}</div> : (
              <table className="w-full text-xs">
                <thead className="text-[10px] uppercase text-slate-400"><tr><th className={s.textStart}>{s.t("h_date", "Date")}</th><th className={s.textStart}>{s.t("type", "Type")}</th><th className={s.textStart}>{s.t("ref", "Reference")}</th><th className={s.textEnd}>{s.t("amount", "Amount")}</th></tr></thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {historyRow.payments.map((p, i) => (
                    <tr key={i}><td className="py-1.5 font-mono" dir="ltr">{p.date}</td><td>{PAY_KIND[p.kind] ? s.t(PAY_KIND[p.kind][0], PAY_KIND[p.kind][1]) : p.kind}</td><td className="font-mono" dir="ltr">{p.ref || "—"}</td><td className={`font-mono font-bold ${s.textEnd}`} dir="ltr">{p.currency} {fmt(p.amount, lang)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
