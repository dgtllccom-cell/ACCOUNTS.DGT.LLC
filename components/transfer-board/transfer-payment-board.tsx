"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keepRows, lastRows } from "@/lib/api/last-rows";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { ArrowRightLeft, ClipboardCheck, Download, History, Pencil, Plus, Printer, RefreshCw, Search, Truck, X } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { ScopeFilter, useScopeFilter } from "@/components/layout/top-bar-tools";
import { DemoTopBar, demoGhostBtn, demoInput, demoNewBtn, demoSelect } from "@/components/design/demo-kit";
import { CheckTable, RowMenu, TableSettings, useCheckTable } from "@/components/bill-check/check-table";
import { JournalBillCheck } from "@/components/bill-check/journal-bill-check";
import { boardColumns, boardRow } from "@/lib/bill-check/board-rows";
import { CHECK_CSS, CHECK_PHONE_CSS } from "@/lib/bill-check/style";
import { translateValue } from "@/lib/i18n/table-values";
import { BoardCards } from "./board-cards";
import { SearchFilterField, SearchFilters, inDateRange, optionsOf, sfControl } from "@/components/filters/search-filters-modal";
import { GmailPagination } from "@/components/ui/gmail-pagination";
import { useGmailPage } from "@/components/ui/use-gmail-page";
import { useErpPageMenu } from "@/components/layout/erp-page-menu";
import { printStore } from "@/lib/store/print-store";
import { registerBreakdown, registerMoney, registerViewLevel, usdSummary, usdTotals, useUsdRates } from "@/components/registers/register-chrome";
import {
  billCurrencies, billPayState, boardRegLine, transferPageOf, filterRows, inCurrency, isFullyPaid,
  type BoardFilter, type BoardKind, type BoardRow, type BoardViewer, type GoodsStage,
} from "@/lib/transfer-board/model";

/**
 * Transfer Payment board — the one design shared by the four transferred-bill pages.
 * Every figure comes from GET /api/erp/transfer-board (the original bills, scoped to the user). Payments are made from
 * Payment Management, so the board has no Pay button: the ⋮ menu offers Edit · Payment history · Print · Journal Bill Checking.
 * With `transfer` it is the transfer page of the menu: every bill, not transferred ones too, and each opens its transfer page (DR, CR, Transfer now).
 */

const KIND_TITLE: Record<BoardKind, [string, string]> = {
  purchase_booking: ["title_purchase_booking", "Transport Payment Booking"],
  local_purchase: ["title_local_purchase", "Local Purchase Transfer Payment"],
  sales_booking: ["title_sales_booking", "Sales Transfer Payment"],
  local_sales: ["title_local_sales", "Local Sales Transfer Payment"],
};
const STAGE: Record<GoodsStage, [string, string]> = {
  pending: ["stage_pending", "Pending"],
  loading: ["stage_loading", "At loading"],
  at_sea: ["stage_at_sea", "At sea"],
  on_road: ["stage_on_road", "On road"],
  in_transit: ["stage_in_transit", "In transit"],
  in_store: ["stage_in_store", "In store"],
  out: ["stage_out", "Gone out"],
};

const STAGE_DOT = { pending: "amber", loading: "amber", at_sea: "blue", on_road: "blue", in_transit: "blue", in_store: "green", out: "violet" } as const;

const PAY_KIND: Record<string, [string, string]> = {
  advance: ["pk_advance", "Advance"], remaining: ["pk_remaining", "Remaining"], final: ["pk_final", "Final"], credit: ["pk_credit", "Credit"],
  transport: ["pk_transport", "Transport"], payment: ["pk_payment", "Payment"], receipt: ["pk_receipt", "Receipt"],
};

const fmt = (n: number, lang: string) => new Intl.NumberFormat(lang === "en" ? "en-US" : lang, { maximumFractionDigits: 2 }).format(n || 0);
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function TransferPaymentBoard({ kind, classicHref, transfer = false }: { kind: BoardKind; classicHref?: string; transfer?: boolean }) {
  const s = useErpScreen("tpb"), j = useErpScreen("jbc");
  const lang = s.lang;
  const router = useRouter();
  const title = transfer && kind === "purchase_booking" ? j.t("list_purchase_transfer", "Purchase Booking Transfer") : s.t(KIND_TITLE[kind][0], KIND_TITLE[kind][1]);
  const [moved, setMoved] = useState<"all" | "no" | "yes">("all");
  const isSales = kind === "sales_booking" || kind === "local_sales";
  const [rows, setRows] = useState<BoardRow[]>([]);
  const [viewer, setViewer] = useState<BoardViewer>("branch");
  const [viewAs, setViewAs] = useState<BoardViewer | null>(null);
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
  const [stage, setStage] = useState<GoodsStage | "">("");
  const [historyRow, setHistoryRow] = useState<BoardRow | null>(null);

  const rowsKey = `transfer-board:${kind}:${lang}:${transfer ? 1 : 0}`;
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/erp/transfer-board?kind=${kind}&lang=${lang}${transfer ? "&all=1" : ""}`, { cache: "no-store", headers: { "x-erp-lang": lang } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error?.message || body?.message || String(res.status));
      const data = body?.data ?? body;
      const fresh = { rows: (Array.isArray(data.rows) ? data.rows : []) as BoardRow[], viewer: (data.viewer ?? "branch") as BoardViewer };
      keepRows(rowsKey, fresh);
      setRows(fresh.rows);
      setViewer(fresh.viewer);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [kind, lang, transfer, rowsKey]);

  useEffect(() => {
    const kept = lastRows<{ rows: BoardRow[]; viewer: BoardViewer }>(rowsKey);
    if (kept) { setRows(kept.rows); setViewer(kept.viewer); setLoading(false); }
    void load(Boolean(kept));
  }, [load, rowsKey]);

  // Super Admin may look at the panels as a Country or Branch Admin would; other roles see only their own view.
  const activeView: BoardViewer = viewer === "super" ? (viewAs ?? "super") : viewer;
  // The one role + country/branch dropdown narrows the rows already loaded (the server still scopes them).
  const sf = useScopeFilter(rows, (r) => r.countryName, (r) => r.branchName);
  const chosen = useMemo(() => filterRows(sf.filtered, filter, search).filter((r) => (moved === "all" || Boolean(r.posted) === (moved === "yes")) && inDateRange(r.date, dateFrom, dateTo) && (!fCountry || r.countryName === fCountry) && (!fBranch || r.branchName === fBranch) && inCurrency(r, fCurrency)), [sf.filtered, filter, search, moved, dateFrom, dateTo, fCountry, fBranch, fCurrency]);
  // The chosen currency keeps only the bills bought in it, in the table and in the cards; a tile of the status card narrows the table alone.
  const visible = useMemo(() => chosen.filter((r) => (payState === "all" || billPayState(r) === payState) && (!stage || r.goods.stage === stage)), [chosen, payState, stage]);
  const gp = useGmailPage(visible);
  const counts = useMemo(() => ({ all: rows.length, outstanding: rows.filter((r) => !isFullyPaid(r)).length, paid: rows.filter((r) => isFullyPaid(r)).length }), [rows]);
  const currencies = useMemo(() => billCurrencies(rows), [rows]);
  // Cards of the Purchase Booking register: USD at the latest daily rate for the Super Admin, the local currency for a country or branch.
  const cardView = registerViewLevel(activeView, fCountry, fBranch);
  const usdRates = useUsdRates((cardView === "super" || Boolean(fCurrency)));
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

  const filters: { id: BoardFilter; label: string }[] = [
    { id: "all", label: s.t("f_all", "All bookings") },
    { id: "outstanding", label: s.t("f_outstanding", "Outstanding") },
    { id: "paid", label: s.t("f_paid", "Fully paid") },
  ];

  // Classic view and Export go into the ONE ⋮ Actions menu of the top bar.
  useErpPageMenu([
    ...(classicHref ? [{ key: "classic", label: s.t("classic", "Classic view"), onSelect: () => { window.location.href = classicHref; } }] : []),
    { key: "export", label: s.t("export_csv", "Export CSV"), icon: <Download className="h-4 w-4" aria-hidden />, onSelect: exportCsv },
    { key: "refresh-bills", label: s.t("refresh", "Refresh"), icon: <RefreshCw className="h-4 w-4" aria-hidden />, onSelect: () => { void load(); } }
  ], { hideDefaults: ["edit"] });

  // The table: the same full-line table as Journal Bill Checking, one look for the four lists.
  const columns = useMemo(() => { const c = boardColumns(kind, j.t); return transfer ? [...c, { key: "moved", label: j.t("transfer", "Transfer"), w: 10 }] : c; }, [kind, j.t, transfer]);
  const table = useCheckTable(`${transfer ? "transfer" : "list"}:${kind}`, columns);
  const say = useMemo(() => ({ tr: j.t, lang, value: (v: string) => translateValue(lang, v) }), [j.t, lang]);
  const tableRows = gp.pageRows.map((r, i) => { const row = boardRow(r, i, activeView, say); return { ...row, edit: r.editHref, cells: transfer ? [...row.cells, [r.posted ? { t: j.t("transferred", "Transferred"), tone: "green" as const } : { t: j.t("not_transferred", "Not transferred"), tone: "yellow" as const }]] : row.cells }; });
  const rowOf = (id?: string) => visible.find((r) => r.id === id);

  // Journal Bill Checking opens in the address (?check=<bill>), so Back returns to this same list as it was left.
  const [checkId, setCheckId] = useState<string | null>(null);
  const opened = useRef(false), listAt = useRef(0);
  useEffect(() => {
    const read = () => { const id = new URLSearchParams(window.location.search).get("check"); setCheckId(id); if (!id && opened.current) { opened.current = false; requestAnimationFrame(() => window.scrollTo(0, listAt.current)); } };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const openCheck = (id: string) => {
    listAt.current = window.scrollY; opened.current = true;
    const q = new URLSearchParams(window.location.search); q.set("check", id);
    window.history.pushState(null, "", `${window.location.pathname}?${q}`);
    setCheckId(id);
  };
  const closeCheck = useCallback(() => {
    if (opened.current || window.history.length > 1) { window.history.back(); return; }
    const q = new URLSearchParams(window.location.search); q.delete("check");
    window.history.replaceState(null, "", `${window.location.pathname}${q.size ? `?${q}` : ""}`); setCheckId(null);
  }, []);
  if (checkId) return <JournalBillCheck kind={kind} id={checkId} onBack={closeCheck} />;

  const stages = (Object.keys(STAGE) as GoodsStage[]).map((g) => ({ key: g, label: s.t(STAGE[g][0], STAGE[g][1]), count: chosen.filter((r) => r.goods.stage === g).length, dot: STAGE_DOT[g], on: stage === g, pick: () => setStage(stage === g ? "" : g) })).filter((x) => x.count > 0);
  const paidCounts = [
    { key: "paid", label: j.t("paid_bills", "Paid bills"), count: payCounts.completed, dot: "green" as const, on: payState === "completed", pick: () => setPayState(payState === "completed" ? "all" : "completed") },
    { key: "partial", label: j.t("part_bills", "Partly paid"), count: payCounts.partial, dot: "amber" as const, on: payState === "partial", pick: () => setPayState(payState === "partial" ? "all" : "partial") },
    { key: "pending", label: j.t("unpaid_bills", "Unpaid bills"), count: payCounts.pending, dot: "red" as const, on: payState === "pending", pick: () => setPayState(payState === "pending" ? "all" : "pending") },
  ];

  return (
    <section dir={s.dir} className="space-y-2.5" data-testid="transfer-payment-board">
      <style dangerouslySetInnerHTML={{ __html: CHECK_CSS + CHECK_PHONE_CSS }} />
      {/* One bar: role + country/branch, search, filters, status, table settings */}
      <DemoTopBar testId="tpb-top" title={<span data-testid="tpb-title">{title}</span>} icon={<Truck />}>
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
          onReset={() => { setDateFrom(""); setDateTo(""); setFilter("all"); setSearch(""); setFCountry(""); setFBranch(""); setFCurrency(""); setPayState("all"); setStage(""); setMoved("all"); }}
          saveKey={`erp_filter_preset:tpb:${kind}`} preset={{ dateFrom, dateTo, filter, search, fCountry, fBranch, fCurrency }}>
          <SearchFilterField label={isSales ? s.t("currency", "Currency") : s.t("purchase_currency", "Purchase Currency")}>
            <select value={fCurrency} onChange={(e) => setFCurrency(e.target.value)} className={sfControl} data-testid="sf-currency">
              <option value="">{s.t("all_currencies", "All currencies")}</option>
              {currencies.map((c) => <option key={c.currency} value={c.currency}>{c.currency} ({fmt(c.bills, lang)})</option>)}
            </select>
          </SearchFilterField>
        </SearchFilters>
        <select value={filter} onChange={(e) => setFilter(e.target.value as BoardFilter)} aria-label={j.t("status", "Status")} className={demoSelect} data-testid="tpb-status-select">
          {filters.map((f) => <option key={f.id} value={f.id}>{f.label} ({fmt(counts[f.id], lang)})</option>)}
        </select>
        {transfer ? <select value={moved} onChange={(e) => setMoved(e.target.value as typeof moved)} aria-label={j.t("transfer", "Transfer")} className={demoSelect} data-testid="tpb-moved">
          <option value="all">{j.t("transfer_all", "All transfers")} ({fmt(rows.length, lang)})</option><option value="no">{j.t("not_transferred", "Not transferred")} ({fmt(rows.filter((r) => !r.posted).length, lang)})</option><option value="yes">{j.t("transferred", "Transferred")} ({fmt(rows.filter((r) => r.posted).length, lang)})</option>
        </select> : null}
        <TableSettings prefs={table} title={title} className={demoGhostBtn} testId="tpb-settings" />
        {kind === "sales_booking" ? <Link href="/dashboard/sales/new-sales-booking-order" className={demoNewBtn}><Plus className="h-3.5 w-3.5" aria-hidden />{j.t("new_booking", "New Booking")}</Link> : null}
      </DemoTopBar>

      <BoardCards bills={chosen.length} lines={summary} stages={stages} netKg={chosen.reduce((n, r) => n + r.netKg, 0)} paid={paidCounts} view={cardView} rows={breakdown}
        title={cardView === "super" ? s.t("countries", "Countries") : cardView === "country" ? s.t("branches", "Branches") : s.t("panel2_user", "User-wise bills")}
        onPick={cardView === "super" ? setFCountry : cardView === "country" ? setFBranch : undefined} onBack={cardsBack?.run} backLabel={cardsBack?.label} />

      <div className="jbc" data-testid="tpb-register">
        <CheckTable prefs={table} head="#1f2f7a" rows={loading || error ? [] : tableRows} rowTestId="tpb-row" onOpen={(r) => { const row = rowOf(r.id); if (!row) return; if (transfer) router.push(transferPageOf(row) as Route); else openCheck(row.id); }}
          empty={loading ? s.t("loading", "Loading…") : error ? <span role="alert" className="font-semibold text-rose-700" data-testid="tpb-error">{s.t("load_error", "Could not load the bills.")} {error}</span> : <span data-testid="tpb-empty">{transfer ? j.t("no_bills", "No bill found.") : s.t("empty", "No transferred bills yet.")}</span>}
          actions={(r) => {
            const row = rowOf(r.id);
            if (!row) return null;
            return <RowMenu label={row.bookingNo} testId="tpb-menu" items={[
              ...(transfer ? [{ label: row.posted ? j.t("transfer_page", "Transfer page") : j.t("transfer", "Transfer"), href: transferPageOf(row), icon: <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden />, strong: true, testId: "tpb-transfer" }] : []),
              { label: s.t("edit", "Edit"), href: row.editHref, icon: <Pencil className="h-3.5 w-3.5" aria-hidden />, testId: "tpb-edit" },
              { label: s.t("payment_history", "Payment history"), onSelect: () => setHistoryRow(row), icon: <History className="h-3.5 w-3.5" aria-hidden />, testId: "tpb-history" },
              { label: s.t("print", "Print"), onSelect: () => printRow(row), icon: <Printer className="h-3.5 w-3.5" aria-hidden />, testId: "tpb-print" },
              { label: j.t("title", "Journal Bill Checking"), onSelect: () => openCheck(row.id), icon: <ClipboardCheck className="h-3.5 w-3.5" aria-hidden />, strong: true, testId: "tpb-check" },
            ]} />;
          }} />
      </div>
      {!loading && visible.length > 0 ? <div className="flex justify-end px-1"><GmailPagination total={visible.length} {...gp.pager} /></div> : null}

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
