"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { Download, MoreVertical, RefreshCw, Search, X, Pencil, History, Printer } from "lucide-react";
import { useErpScreen } from "@/lib/i18n/use-erp-screen";
import { printStore } from "@/lib/store/print-store";
import {
  boardTotals, filterRows, groupRows, isFullyPaid,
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
  const [rows, setRows] = useState<BoardRow[]>([]);
  const [viewer, setViewer] = useState<BoardViewer>("branch");
  const [viewAs, setViewAs] = useState<BoardViewer | null>(null);
  const [me, setMe] = useState<Me>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<BoardFilter>("all");
  const [search, setSearch] = useState("");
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
  const visible = useMemo(() => filterRows(rows, filter, search), [rows, filter, search]);
  const totals = useMemo(() => boardTotals(rows), [rows]);
  const groups = useMemo(() => groupRows(rows, activeView), [rows, activeView]);
  const counts = useMemo(() => ({ all: rows.length, outstanding: rows.filter((r) => !isFullyPaid(r)).length, paid: rows.filter((r) => isFullyPaid(r)).length }), [rows]);
  const roleLabel = (v: BoardViewer) => v === "super" ? s.t("role_super", "Super Admin") : v === "country" ? s.t("role_country", "Country Admin") : s.t("role_branch", "Branch Admin");
  const groupTitle = activeView === "super" ? s.t("panel2_country", "Country-wise bills") : activeView === "country" ? s.t("panel2_branch", "Branch-wise bills") : s.t("panel2_user", "User-wise bills");
  const groupCol = activeView === "super" ? s.t("col_country", "Country") : activeView === "country" ? s.t("col_branch", "Branch") : s.t("col_user", "User");

  const [topBarSlot, setTopBarSlot] = useState<HTMLElement | null>(null);
  useEffect(() => { setTopBarSlot(document.getElementById("erp-page-actions-slot")); }, []);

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

  const btn = "inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200";
  const actions = (
    <div className="flex flex-wrap items-center gap-1.5">
      {classicHref && <Link href={classicHref as any} className={btn} data-testid="tpb-classic">{s.t("classic", "Classic view")}</Link>}
      <button type="button" onClick={exportCsv} className={btn} data-testid="tpb-export"><Download className="h-3.5 w-3.5" />{s.t("export_csv", "Export CSV")}</button>
      <button type="button" onClick={() => void load()} className={btn} data-testid="tpb-refresh"><RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />{s.t("refresh", "Refresh")}</button>
    </div>
  );

  return (
    <section dir={s.dir} className="space-y-3" data-testid="transfer-payment-board">
      {/* Compact top line: small title + role chips; actions go to the page's top bar when it has one */}
      <div className="flex flex-wrap items-center justify-between gap-2" data-testid="tpb-topline">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-sm font-black text-slate-900 dark:text-white" data-testid="tpb-title">{s.t(KIND_TITLE[kind][0], KIND_TITLE[kind][1])}</h1>
          <span className="text-[11px] text-slate-400">· {s.t(KIND_MODULE[kind][0], KIND_MODULE[kind][1])}</span>
          <span className="ms-2 text-[10px] font-black uppercase tracking-widest text-slate-400">{s.t("view_as", "View as")}</span>
          {(["super", "country", "branch"] as BoardViewer[]).map((v) => {
            const enabled = viewer === "super" || v === viewer;
            return (
              <button key={v} type="button" disabled={!enabled || loading} onClick={() => setViewAs(v)} data-testid={`tpb-view-${v}`}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold transition ${!loading && activeView === v ? "bg-indigo-600 text-white" : enabled ? "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300" : "cursor-not-allowed bg-slate-50 text-slate-300 dark:bg-slate-900 dark:text-slate-600"}`}>
                {roleLabel(v)}
              </button>
            );
          })}
        </div>
        {topBarSlot ? createPortal(actions, topBarSlot) : actions}
      </div>

      {/* Three panels */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900" data-testid="tpb-panel-1">
          <div className="mb-3 text-[11px] font-black uppercase tracking-widest text-indigo-600">1 · {s.t("panel1", "Branch & user")}</div>
          <div className="text-sm font-black text-slate-900 dark:text-white">{me?.name || "—"}</div>
          <div className="mb-3 text-[11px] text-slate-500">{roleLabel(activeView)}</div>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            {[
              [s.t("countries", "Countries"), me?.countries ?? 0],
              [s.t("branches", "Branches"), me?.branches ?? 0],
              [s.t("users_active", "Users active"), me?.usersActive ?? 0],
              [s.t("open_bookings", "Open bookings"), totals.open],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800">
                <dt className="text-[10px] font-bold uppercase text-slate-500">{k}</dt>
                <dd className="font-mono text-base font-black tabular-nums text-slate-900 dark:text-white">{fmt(Number(v), lang)}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-2 text-[11px] text-slate-500">{s.t("last_login", "Last login")}: <span dir="ltr" className="font-mono">{me?.lastLogin ? me.lastLogin.slice(0, 16).replace("T", " ") : "—"}</span></div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900" data-testid="tpb-panel-2">
          <div className="mb-3 text-[11px] font-black uppercase tracking-widest text-indigo-600">2 · {groupTitle}</div>
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 border-b border-slate-100 pb-1 text-[10px] font-black uppercase text-slate-400 dark:border-slate-800">
            <span>{groupCol}</span><span>{s.t("bills", "Bills")}</span><span className={s.textEnd}>{s.t("total", "Total")}</span>
          </div>
          <div className="max-h-48 space-y-2 overflow-y-auto pt-2">
            {groups.length === 0 && <div className="py-4 text-center text-xs text-slate-400">{s.t("empty", "No transferred bills yet.")}</div>}
            {groups.map((g) => (
              <div key={g.key} data-testid="tpb-group">
                <div className="grid grid-cols-[1fr_auto_auto] items-start gap-x-3 text-xs">
                  <span className="truncate font-bold text-slate-800 dark:text-slate-100">{g.label}</span>
                  <span className="font-mono font-black tabular-nums">{fmt(g.bills, lang)}</span>
                  <MoneyLines list={g.totals} lang={lang} className={`text-[11px] font-bold text-slate-600 dark:text-slate-300 ${s.textEnd}`} />
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${Math.round(g.share * 100)}%` }} /></div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900" data-testid="tpb-panel-3">
          <div className="mb-3 text-[11px] font-black uppercase tracking-widest text-indigo-600">3 · {s.t("panel3", "Totals now")}</div>
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800"><dt className="text-[10px] font-bold uppercase text-slate-500">{s.t("total_bills", "Total bills")}</dt><dd className="font-mono text-base font-black tabular-nums">{fmt(totals.bills, lang)}</dd></div>
            <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800"><dt className="text-[10px] font-bold uppercase text-slate-500">{s.t("total_bill_amount", "Total bill amount")}</dt><dd><MoneyLines list={totals.billAmount} lang={lang} className="text-[11px] font-black" /></dd></div>
            <div className="rounded-lg bg-emerald-50 px-3 py-2 dark:bg-emerald-950/40"><dt className="text-[10px] font-bold uppercase text-emerald-700">{isSales ? s.t("goods_to_load", "Goods still to load") : s.t("goods_balance", "Goods in purchase balance")}</dt><dd><MoneyLines list={totals.goodsBalance} lang={lang} className="text-[11px] font-black" /></dd></div>
            <div className="rounded-lg bg-sky-50 px-3 py-2 dark:bg-sky-950/40"><dt className="text-[10px] font-bold uppercase text-sky-700">{s.t("goods_transit", "Goods in transit")}</dt><dd><MoneyLines list={totals.goodsInTransit} lang={lang} className="text-[11px] font-black" /></dd></div>
            <div className="rounded-lg bg-amber-50 px-3 py-2 dark:bg-amber-950/40"><dt className="text-[10px] font-bold uppercase text-amber-700">{s.t("transport_payable", "Total transport payable")}</dt><dd><MoneyLines list={totals.transportPayable} lang={lang} className="text-[11px] font-black" /></dd></div>
            <div className="rounded-lg bg-rose-50 px-3 py-2 dark:bg-rose-950/40"><dt className="text-[10px] font-bold uppercase text-rose-700">{s.t("transport_due", "Transport balance due")}</dt><dd><MoneyLines list={totals.transportDue} lang={lang} className="text-[11px] font-black" /></dd></div>
          </dl>
        </div>
      </div>

      {/* Search + filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} data-testid="tpb-search"
            placeholder={s.t("search", "Search booking, bill, account, goods, transporter, container…")}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pe-3 ps-9 text-sm outline-none focus:border-indigo-400 dark:border-slate-700 dark:bg-slate-800" />
        </div>
        {filters.map((f) => (
          <button key={f.id} type="button" onClick={() => setFilter(f.id)} data-testid={`tpb-filter-${f.id}`}
            className={`rounded-xl px-3 py-2 text-xs font-bold ${filter === f.id ? "bg-slate-900 text-white dark:bg-indigo-500" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"}`}>
            {f.label} <span className="ms-1 font-mono opacity-70">{fmt(counts[f.id], lang)}</span>
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="min-w-[1500px] w-full text-xs">
          <thead className="bg-slate-50 text-[10px] font-black uppercase tracking-wide text-slate-500 dark:bg-slate-800">
            <tr>
              {[s.t("h_booking", "Booking no"), s.t("h_bill_date", "Bill / Invoice & date"), s.t("h_account", "Relevant account"), s.t("h_goods", "Goods"),
                s.t("h_transport", "Transporter & mode"), s.t("h_transport_status", "Transport payment status"),
                isSales ? s.t("h_sales_bill", "Sales bill position") : s.t("h_purchase_bill", "Purchase bill position"), s.t("h_goods_pos", "Goods position — live"), s.t("h_actions", "Actions")]
                .map((h) => <th key={h} className={`px-3 py-3 ${s.textStart} whitespace-nowrap`}>{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {loading && <tr><td colSpan={9} className="px-3 py-10 text-center text-slate-400">{s.t("loading", "Loading…")}</td></tr>}
            {!loading && error && <tr><td colSpan={9} className="px-3 py-10 text-center text-rose-600" data-testid="tpb-error">{s.t("load_error", "Could not load the bills.")} {error}</td></tr>}
            {!loading && !error && visible.length === 0 && <tr><td colSpan={9} className="px-3 py-10 text-center text-slate-400" data-testid="tpb-empty">{s.t("empty", "No transferred bills yet.")}</td></tr>}
            {!loading && !error && visible.map((r) => {
              const t = r.transport;
              const tState = !t || t.payable <= 0 ? "none" : t.remaining <= 0.005 ? "paid" : t.paid > 0 ? "partial" : "unpaid";
              const billPct = r.bill.total > 0 ? Math.min(100, Math.round((r.bill.paid / r.bill.total) * 100)) : 0;
              return (
                <tr key={r.id} className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/40" data-testid="tpb-row">
                  <td className="px-3 py-3">
                    <div className="font-mono text-sm font-black text-indigo-700 dark:text-indigo-300" dir="ltr">{r.bookingNo || "—"}</div>
                    <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">{r.branchName || "—"}</div>
                    <div className="text-[11px] text-slate-500">{r.userName || "—"}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-mono font-bold" dir="ltr">{r.billNo || "—"}</div>
                    <div className="text-[10px] text-slate-500" dir="ltr">{[r.superSerial, r.countrySerial, r.branchSerial].filter(Boolean).join(" · ") || "—"}</div>
                    <div className="text-[11px] text-slate-500" dir="ltr">{r.date}</div>
                    <div className="text-[10px] text-slate-400">{r.countryName}</div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="text-[10px] font-black uppercase text-slate-400">{isSales ? s.t("acc_customer", "Customer account") : s.t("acc_purchase", "Purchase account")}</div>
                    <div className="font-bold">{r.purchaseAccount.name || "—"} <span className="font-mono text-[10px] text-slate-400" dir="ltr">{r.purchaseAccount.code}</span></div>
                    <div className="mt-1 text-[10px] font-black uppercase text-slate-400">{isSales ? s.t("acc_sales", "Sales account") : s.t("acc_supplier", "Supplier / sales account")}</div>
                    <div className="font-bold">{r.salesAccount.name || "—"} <span className="font-mono text-[10px] text-slate-400" dir="ltr">{r.salesAccount.code}</span></div>
                  </td>
                  <td className="px-3 py-3">
                    <div className="font-bold">{r.goodsName || "—"}</div>
                    <div className="font-mono" dir="ltr">{fmt(r.qty, lang)} {r.unit}</div>
                    <div className="text-[11px] text-slate-500">{s.t("gross", "Gross")} <span className="font-mono" dir="ltr">{fmt(r.grossKg, lang)} kg</span></div>
                    <div className="text-[11px] text-slate-500">{s.t("net", "Net")} <span className="font-mono" dir="ltr">{fmt(r.netKg, lang)} kg</span></div>
                  </td>
                  <td className="px-3 py-3">
                    {t ? <>
                      <div className="font-bold">{t.company || "—"}</div>
                      <div className="text-[11px] text-indigo-600">{t.mode || "—"}</div>
                      <div className="font-mono text-[11px]" dir="ltr">{t.container || "—"}</div>
                      <div className="text-[11px] text-slate-500">{t.driver || "—"} <span className="font-mono" dir="ltr">{t.mobile}</span></div>
                    </> : <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-3 py-3">
                    {t && t.payable > 0 ? <>
                      <div className="grid grid-cols-[auto_1fr] gap-x-2 text-[11px] [&>span:nth-child(odd)]:whitespace-nowrap">
                        <span className="text-slate-500">{s.t("payable", "Payable")}</span><span className="font-mono font-bold" dir="ltr">{t.currency} {fmt(t.payable, lang)}</span>
                        <span className="text-slate-500">{s.t("paid", "Paid")}</span><span className="font-mono text-emerald-700" dir="ltr">{fmt(t.paid, lang)}</span>
                        <span className="text-slate-500">{s.t("remaining", "Remaining")}</span><span className="font-mono font-bold text-rose-600" dir="ltr">{fmt(t.remaining, lang)}</span>
                      </div>
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${tState === "paid" ? "bg-emerald-100 text-emerald-700" : tState === "partial" ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700"}`}>
                        {tState === "paid" ? s.t("st_paid", "Paid") : tState === "partial" ? s.t("st_partial", "Partial") : s.t("st_unpaid", "Unpaid")}
                      </span>
                      {t.due && <div className="text-[10px] text-slate-400">{s.t("due", "Due")} <span dir="ltr">{t.due}</span></div>}
                    </> : <span className="text-[11px] text-slate-400">{s.t("no_transport_charge", "No transport charge")}</span>}
                  </td>
                  <td className="px-3 py-3">
                    <div className="grid grid-cols-[auto_1fr] gap-x-2 text-[11px] [&>span:nth-child(odd)]:whitespace-nowrap">
                      <span className="text-slate-500">{s.t("bill_total", "Bill total")}</span><span className="font-mono font-bold" dir="ltr">{r.bill.currency} {fmt(r.bill.total, lang)}</span>
                      <span className="text-slate-500">{isSales ? s.t("advance_received", "Advance received") : s.t("advance_paid", "Advance paid")}</span><span className="font-mono" dir="ltr">{fmt(r.bill.advance, lang)}</span>
                      <span className="text-slate-500">{isSales ? s.t("total_received", "Total received") : s.t("total_paid", "Total paid")}</span><span className="font-mono text-emerald-700" dir="ltr">{fmt(r.bill.paid, lang)}</span>
                      <span className="text-slate-500">{s.t("remaining", "Remaining")}</span><span className="font-mono font-bold text-rose-600" dir="ltr">{fmt(r.bill.remaining, lang)}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2"><Bar parts={[{ value: r.bill.paid, color: "bg-emerald-500" }, { value: r.bill.remaining, color: "bg-rose-400" }]} /><span className="font-mono text-[10px] text-slate-500">{billPct}%</span></div>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${STAGE[r.goods.stage][2]}`} data-testid="tpb-stage">{s.t("now", "Now")}: {s.t(STAGE[r.goods.stage][0], STAGE[r.goods.stage][1])}</span>
                    {r.goods.eta && <div className="text-[10px] text-slate-400">{s.t("eta", "ETA")} <span dir="ltr">{r.goods.eta}</span></div>}
                    <div className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-[11px] [&>span:nth-child(odd)]:whitespace-nowrap">
                      <span className="text-slate-500">{s.t("bill_qty", "Bill quantity")}</span><span className="font-mono" dir="ltr">{fmt(r.goods.billQty, lang)}</span>
                      <span className="text-slate-500">{isSales ? s.t("for_bill", "Taken for bill") : s.t("entered", "Entered / received")}</span><span className="font-mono" dir="ltr">{fmt(r.goods.entered, lang)}</span>
                      <span className="text-slate-500">{isSales ? s.t("loaded_out", "Loaded / out") : s.t("gone_out", "Gone out")}</span><span className="font-mono" dir="ltr">{fmt(r.goods.goneOut, lang)}</span>
                      <span className="text-slate-500">{s.t("balance", "Balance")}</span><span className="font-mono font-bold" dir="ltr">{fmt(r.goods.balance, lang)}</span>
                    </div>
                    <div className="mt-1.5"><Bar parts={[{ value: r.goods.goneOut, color: "bg-violet-500" }, { value: r.goods.balance, color: "bg-emerald-500" }, { value: r.goods.pending, color: "bg-amber-400" }]} /></div>
                    <div className="mt-0.5 flex gap-2 whitespace-nowrap text-[9px] text-slate-400"><span>■ {s.t("legend_out", "Out")}</span><span className="text-emerald-600">■ {s.t("legend_store", "In store")}</span><span className="text-amber-500">■ {s.t("legend_pending", "Pending")}</span></div>
                  </td>
                  <td className="relative px-3 py-3 text-center">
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
      </div>

      {historyRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" data-testid="tpb-history-modal">
          <div dir={s.dir} className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900">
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
