"use client";

/**
 * Purchase General Stock — row click opens the FULL life of that purchase in one centered, A4-wide panel (owner, 27 Dec 2026):
 *   Purchase (bill no. with all serials, type, accounts, goods, weights, payment) → How it came (each loading, or the Local Purchase's
 *   own movements) → Stock now (booked → loaded → received → confirmed → available, damage / shortage / outstanding) → How it was sold.
 *
 * READ ONLY. Data: the scoped Stock Journal list (/api/erp/inventory/journal-stock, all stages, this bill only) + the bill's history
 * (/api/erp/inventory/journal-stock/history), regrouped by lib/stock-journal/purchase-life.ts. No quantity, stage or payment is
 * calculated here. Every label is in lib/i18n/ui.ts (namespace sj.*, all five languages); business data is shown as stored.
 * The panel never locks the page scroll (no body overflow change): the page, and the side menu, stay exactly where they are.
 */
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardCheck, ExternalLink, History, Loader2, Pencil, Printer, ShieldCheck, X } from "lucide-react";
import { printStore } from "@/lib/store/print-store";
import type { useErpScreen } from "@/lib/i18n/use-erp-screen";
import type { HistoryEvent, StockJournalRow } from "@/lib/services/stock-journal-service";
import { buildPurchaseLife, type LifeLoading, type LifeSale, type PurchaseLife } from "@/lib/stock-journal/purchase-life";

type S = ReturnType<typeof useErpScreen>;

const fmt = (v: number | null | undefined, d = 3) => (v == null ? "" : new Intl.NumberFormat("en-US", { maximumFractionDigits: d }).format(Number(v) || 0));
const fmtDate = (d: string | null | undefined) => {
  if (!d) return "";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d).slice(0, 10);
  return `${String(dt.getDate()).padStart(2, "0")}/${String(dt.getMonth() + 1).padStart(2, "0")}/${dt.getFullYear()}`;
};
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

async function getJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  try {
    const r = await fetch(url, { cache: "no-store", signal });
    const j = await r.json().catch(() => null);
    if (!r.ok || j?.ok === false) return null;
    return (j?.data ?? j) as T;
  } catch {
    return null;
  }
}

/* grid-line table pieces (full borders, numbers right-aligned, nothing truncated) */
const tbl = "w-full border-collapse text-[12.5px]";
const th = "border border-slate-300 bg-slate-100 px-2 py-1.5 text-start text-[11px] font-black uppercase tracking-wide text-slate-600 whitespace-nowrap dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300";
const thNum = `${th} text-end`;
const td = "border border-slate-300 px-2 py-1.5 align-top text-slate-800 [overflow-wrap:anywhere] dark:border-slate-600 dark:text-slate-100";
const tdNum = `${td} text-end font-bold tabular-nums whitespace-nowrap`;
const tdLabel = `${td} bg-slate-50 text-[11px] font-black uppercase tracking-wide text-slate-500 whitespace-nowrap dark:bg-slate-800/60 dark:text-slate-400`;

function Section({ n, title, tone, children, testId }: { n: number; title: string; tone: string; children: React.ReactNode; testId: string }) {
  return (
    <section data-testid={testId} className="space-y-2">
      <h3 className="flex items-center gap-2 border-b-2 pb-1 text-[13px] font-black uppercase tracking-wide text-slate-800 dark:text-slate-100" style={{ borderColor: tone }}>
        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] text-white" style={{ background: tone }}>{n}</span>
        {title}
      </h3>
      {children}
    </section>
  );
}

const Scroll = ({ children }: { children: React.ReactNode }) => <div className="overflow-x-auto">{children}</div>;

export function PurchaseLifePanel({
  s,
  row,
  unitLabel,
  onClose,
  onOpenHistory,
  onOpenConfirm,
  onOpenCustoms,
}: {
  s: S;
  row: StockJournalRow;
  unitLabel: (u: string) => string;
  onClose: () => void;
  onOpenHistory: () => void;
  onOpenConfirm?: () => void;
  onOpenCustoms?: () => void;
}) {
  const [state, setState] = useState<{ loading: boolean; failed: boolean; rows: StockJournalRow[]; events: HistoryEvent[] }>({ loading: true, failed: false, rows: [], events: [] });

  useEffect(() => {
    const ac = new AbortController();
    const listQ = new URLSearchParams({ purchaseOrderNo: row.systemBillNumber || row.billNumber, sourceType: row.sourceType, limit: "2000", lang: s.lang });
    const histQ = new URLSearchParams({ sourceType: row.sourceType, sourceId: row.sourceId });
    void Promise.all([
      getJson<{ rows: StockJournalRow[] }>(`/api/erp/inventory/journal-stock?${listQ}`, ac.signal),
      getJson<{ events: HistoryEvent[] }>(`/api/erp/inventory/journal-stock/history?${histQ}`, ac.signal),
    ]).then(([list, hist]) => {
      if (ac.signal.aborted) return;
      setState({ loading: false, failed: !list, rows: list?.rows ?? [], events: hist?.events ?? [] });
    });
    return () => ac.abort();
  }, [row.sourceId, row.sourceType, row.systemBillNumber, row.billNumber, s.lang]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // the clicked row is always part of its own bill, even before (or without) the full list
  const life: PurchaseLife = useMemo(() => {
    const rows = state.rows.some((r) => r.id === row.id) ? state.rows : [row, ...state.rows];
    return buildPurchaseLife(rows, row.sourceId, state.events);
  }, [state.rows, state.events, row]);

  const h = life.head ?? row;
  const isLocal = h.sourceType === "local_purchase";
  const typeText = isLocal ? s.t("type_local", "Local Purchase") : s.t("type_booking", "Purchase Booking");
  const u = (x: string) => (x ? unitLabel(x) : "");

  const statusText = (st: LifeLoading["status"]) =>
    st === "received" ? s.t("pgs_st_received", "Received") : st === "on_the_way" ? s.t("pgs_st_on_way", "On the way") : s.t("pgs_st_not_loaded", "Not loaded yet");
  const statusCls = (st: LifeLoading["status"]) =>
    st === "received" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : st === "on_the_way" ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-300 bg-slate-100 text-slate-700";
  const kindText = (k: string) =>
    ({
      goods_issue: s.t("issue_goods_issue", "Goods Issue"),
      dispatch: s.t("issue_dispatch", "Dispatch"),
      delivery: s.t("issue_delivery", "Delivery"),
      warehouse: s.t("dest_warehouse", "Warehouse Storage"),
      local_sales: s.t("dest_local", "Local Market Stock"),
      export: s.t("dest_export", "Export Stock"),
      direct_sale: s.t("dest_direct", "Direct Sale / Delivery"),
    }[k] || k);
  const saleStatus = (st: LifeSale["status"]) =>
    st === "issued" ? s.t("pgs_st_issued", "Issued") : st === "reserved" ? s.t("stage_reserved", "Reserved") : st === "sold" ? s.t("stage_sold", "Sold / Exported") : s.t("pgs_st_confirmed", "Confirmed");
  const moveTitle = (e: HistoryEvent) =>
    e.title === "booking_created" ? s.t("pgs_mv_bought", "Bought") : e.title.startsWith("lot_") ? `${s.t("ev_lot", "Goods Transfer Journal")}: ${e.title.slice(4)}` : e.title;
  const payState = h.paymentStatus === "paid" ? s.t("ind_paid", "Paid") : h.paymentStatus === "partial" ? s.t("ind_partial", "Part paid") : s.t("ind_unpaid", "Unpaid");

  const serials = [
    { k: s.t("pgs_serial_global", "Global"), v: h.serials?.superAdmin },
    { k: s.t("pgs_serial_country", "Country"), v: h.serials?.country },
    { k: s.t("pgs_serial_branch", "Branch"), v: h.serials?.branch },
    { k: s.t("pgs_serial_entry", "Entry"), v: h.serials?.entry || h.systemBillNumber },
  ].filter((x) => x.v);

  const kv: { k: string; v: React.ReactNode; ltr?: boolean }[] = [
    { k: s.t("col_bill", "Purchase No."), v: h.billNumber, ltr: true },
    { k: s.t("col_date", "Date"), v: fmtDate(h.date), ltr: true },
    { k: s.t("col_type", "Type"), v: typeText },
    { k: s.t("col_country_branch", "Country / Branch"), v: [h.countryName, h.branchName].filter(Boolean).join(" · ") },
    ...(h.purchaseAccountName || h.purchaseAccountNo ? [{ k: s.t("pgs_purchase_account", "Purchase account"), v: [h.purchaseAccountNo, h.purchaseAccountName].filter(Boolean).join(" · ") }] : []),
    { k: isLocal ? s.t("pgs_seller", "Seller") : s.t("pgs_supplier_shipper", "Supplier / Shipper"), v: [h.salesAccountNo, h.supplierName].filter(Boolean).join(" · ") },
    { k: s.t("col_booking_no", "Booking No."), v: h.bookingNo, ltr: true },
    { k: s.t("col_invoice_no", "Invoice No."), v: h.invoiceNo, ltr: true },
  ].filter((x) => x.v !== "" && x.v != null);

  const stageChips = [
    { k: s.t("pgs_stage_booked", "Booked"), v: life.stock.booked, cls: "border-blue-300 bg-blue-50 text-blue-900" },
    ...(isLocal ? [] : [{ k: s.t("col_loaded", "Loaded"), v: life.stock.loaded, cls: "border-amber-300 bg-amber-50 text-amber-900" }]),
    { k: s.t("col_received", "Received"), v: life.stock.received, cls: "border-orange-300 bg-orange-50 text-orange-900" },
    { k: s.t("pgs_st_confirmed", "Confirmed"), v: life.stock.confirmed, cls: "border-cyan-300 bg-cyan-50 text-cyan-900" },
    { k: s.t("stage_available", "Available"), v: life.stock.available, cls: "border-emerald-300 bg-emerald-50 text-emerald-900" },
  ];
  const mainUnit = u(h.unit);

  const firstMove = life.movements.find((e) => e.type === "lot_move");

  const print = () => {
    const tr = (cells: string[]) => `<tr>${cells.join("")}</tr>`;
    const c = (v: unknown, num = false) => `<td class="${num ? "num" : ""}">${esc(v)}</td>`;
    const hd = (v: string, num = false) => `<th class="${num ? "num" : ""}">${esc(v)}</th>`;
    const kvHtml = kv.map((x) => tr([`<td class="lbl">${esc(x.k)}</td>`, `<td>${esc(typeof x.v === "string" ? x.v : "")}</td>`])).join("");
    const goodsHtml = life.goods.map((g) => tr([c(g.name), c(g.size), c(g.brand), c(g.origin), c(u(g.unit)), c(fmt(g.booked), true), c(fmt(g.gross, 2), true), c(fmt(g.net, 2), true)])).join("");
    const loadHtml = life.loadings.map((l) => tr([c(l.loadingNo), c(fmtDate(l.date)), c(l.blNumber), c(l.containers.join(", ")), c(fmt(l.quantity), true), c(fmt(l.gross, 2), true), c(fmt(l.net, 2), true), c(l.loadingPlace), c(l.receivingPlace), c(fmtDate(l.reachedAt)), c(statusText(l.status))])).join("");
    const moveHtml = life.movements.map((e) => tr([c(fmtDate(e.at)), c(moveTitle(e)), c(fmt(e.quantity ?? null), true), c(e.warehouse || ""), c(e.reference || "")])).join("");
    const saleHtml = life.sales.map((x) => tr([c(x.entry), c(fmtDate(x.date)), c(x.customer), c(fmt(x.quantity), true), c(fmt(x.gross, 2), true), c(fmt(x.net, 2), true), c(kindText(x.kind)), c(saleStatus(x.status))])).join("");
    const p = h.payment;
    const html = `<!DOCTYPE html><html lang="${s.lang}" dir="${s.dir}"><head><meta charset="utf-8"><title>${esc(h.billNumber)}</title>
<style>@page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;font-size:10px;color:#0f172a;margin:0}
h1{font-size:16px;margin:0 0 2px}h2{font-size:11px;text-transform:uppercase;margin:12px 0 4px;border-bottom:2px solid #1d4ed8;padding-bottom:2px}
table{width:100%;border-collapse:collapse;margin-bottom:4px}th,td{border:1px solid #94a3b8;padding:3px 4px;text-align:start;vertical-align:top}th{background:#f1f5f9;font-size:9px;text-transform:uppercase}
.num{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}.lbl{background:#f8fafc;font-weight:700;width:28%}.sub{color:#64748b}</style></head><body>
<h1>${esc(s.t("title_purchase_general_stock", "Purchase General Stock"))} · ${esc(h.billNumber)}</h1>
<div class="sub">${esc(typeText)} · ${esc(h.productName)} · ${esc(s.t("print_printed", "Printed"))}: ${esc(new Date().toLocaleString())}</div>
<h2>1. ${esc(s.t("pgs_sec_purchase", "Purchase"))}</h2><table>${kvHtml}</table>
${serials.length ? `<table><tr>${serials.map((x) => hd(x.k)).join("")}</tr><tr>${serials.map((x) => c(x.v)).join("")}</tr></table>` : ""}
<table><tr>${[s.t("col_goods_name", "Goods Name"), s.t("pgs_size", "Size"), s.t("pgs_brand", "Brand"), s.t("col_origin", "Origin"), s.t("col_unit", "Unit")].map((x) => hd(x)).join("")}${hd(s.t("col_qty", "Quantity"), true)}${hd(s.t("col_gross_weight", "Gross Weight (Kg)"), true)}${hd(s.t("col_net_weight", "Net Weight (Kg)"), true)}</tr>${goodsHtml}</table>
${p ? `<table><tr>${hd(s.t("pay_bill_total", "Bill total"), true)}${hd(s.t("pay_advance_required", "Advance required"), true)}${hd(s.t("pay_advance_paid", "Advance paid"), true)}${hd(s.t("pay_remaining_paid", "Remaining payments"), true)}${hd(s.t("pay_total_paid", "Total paid"), true)}${hd(s.t("pay_balance", "Balance"), true)}${hd(s.t("col_currency", "Currency"))}</tr>${tr([c(fmt(p.billTotal, 2), true), c(`${fmt(p.advanceRequired, 2)} (${p.advancePercent}%)`, true), c(fmt(p.advancePaid, 2), true), c(fmt(p.remainingPaid, 2), true), c(fmt(p.totalPaid, 2), true), c(fmt(p.outstanding, 2), true), c(p.currency)])}</table>` : `<table><tr><td class="lbl">${esc(s.t("col_payment", "Payment"))}</td><td>${esc(payState)}</td></tr></table>`}
<h2>2. ${esc(s.t("pgs_sec_came", "How it came"))}</h2>
${isLocal
  ? `<table>${tr([`<td class="lbl">${esc(s.t("pgs_seller", "Seller"))}</td>`, c(h.supplierName)])}${tr([`<td class="lbl">${esc(s.t("col_warehouse", "Warehouse"))}</td>`, c(life.stock.warehouses.join(", "))])}${h.truckOrContainer ? tr([`<td class="lbl">${esc(s.t("pgs_truck", "Truck"))}</td>`, c(h.truckOrContainer)]) : ""}${firstMove ? tr([`<td class="lbl">${esc(s.t("pgs_received_date", "Received / confirmed date"))}</td>`, c(fmtDate(firstMove.at))]) : ""}</table>
     ${moveHtml ? `<table><tr>${hd(s.t("col_date", "Date"))}${hd(s.t("pgs_movement", "Movement"))}${hd(s.t("col_qty", "Quantity"), true)}${hd(s.t("col_warehouse", "Warehouse"))}${hd(s.t("pgs_reference", "Reference"))}</tr>${moveHtml}</table>` : ""}`
  : loadHtml
    ? `<table><tr>${[s.t("pgs_loading_no", "Loading no."), s.t("pgs_loading_date", "Loading date"), s.t("pgs_bl_no", "B/L no."), s.t("pgs_containers", "Container no(s).")].map((x) => hd(x)).join("")}${hd(s.t("col_qty", "Quantity"), true)}${hd(s.t("col_gross_weight", "Gross Weight (Kg)"), true)}${hd(s.t("col_net_weight", "Net Weight (Kg)"), true)}${[s.t("pgs_loading_place", "Loading place"), s.t("pgs_receiving_place", "Receiving place"), s.t("pgs_reached", "Reached us"), s.t("col_status", "Status")].map((x) => hd(x)).join("")}</tr>${loadHtml}</table>`
    : `<div>${esc(s.t("pgs_no_loadings", "No loading recorded yet."))}</div>`}
<h2>3. ${esc(s.t("pgs_sec_stock", "Stock now"))}</h2>
<table><tr>${stageChips.map((x) => hd(x.k, true)).join("")}${isLocal ? "" : `${hd(s.t("col_damage", "Damage"), true)}${hd(s.t("col_shortage", "Shortage"), true)}`}${hd(s.t("col_outstanding", "Outstanding"), true)}${hd(s.t("col_warehouse", "Warehouse"))}</tr>
${tr([...stageChips.map((x) => c(fmt(x.v), true)), ...(isLocal ? [] : [c(fmt(life.stock.damage), true), c(fmt(life.stock.shortage), true)]), c(fmt(life.stock.outstanding), true), c(life.stock.warehouses.join(", "))])}</table>
<h2>4. ${esc(s.t("pgs_sec_sold", "How it was sold"))}</h2>
${saleHtml ? `<table><tr>${hd(s.t("pgs_entry", "Entry"))}${hd(s.t("col_date", "Date"))}${hd(s.t("col_customer", "Customer"))}${hd(s.t("pgs_qty_out", "Qty out"), true)}${hd(s.t("col_gross_weight", "Gross Weight (Kg)"), true)}${hd(s.t("col_net_weight", "Net Weight (Kg)"), true)}${hd(s.t("pgs_invoice_type", "Invoice type"))}${hd(s.t("col_status", "Status"))}</tr>${saleHtml}</table>` : `<div>${esc(s.t("pgs_no_sales", "Nothing has been sold or issued from this purchase yet."))}</div>`}
</body></html>`;
    printStore.openPrint(html, `${h.billNumber} — ${h.productName}`, { lang: s.lang as never, templateKey: "stock-journal-purchase-life" });
  };

  const btn = "inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[12.5px] font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100";
  const editHref = isLocal ? `/dashboard/purchase/local-purchase/${h.sourceId}` : `/dashboard/purchase/purchase-order?id=${h.sourceId}`;

  const panel = (
    <div data-erp-dialog className="fixed inset-0 z-[9999] flex items-stretch justify-center bg-slate-950/60 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${h.billNumber} — ${h.productName}`}
        dir={s.dir}
        data-testid="sj-life-panel"
        className="flex h-[100dvh] w-full flex-col bg-white shadow-2xl dark:bg-slate-900 sm:h-auto sm:max-h-[94dvh] sm:w-[min(1120px,96vw)] sm:rounded-2xl"
      >
        <header className="flex shrink-0 flex-wrap items-center gap-2 bg-[linear-gradient(120deg,#1e1b4b,#2563eb)] px-3 py-2 text-white sm:rounded-t-2xl">
          <span className="text-[15px] font-black" dir="ltr">{h.billNumber}</span>
          <span className="text-[13px] font-bold text-white/90">{h.productName}</span>
          <span className="rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-bold">{typeText}</span>
          <span className="text-[11px] font-semibold text-white/75">{s.t("pgs_detail_title", "Full purchase details")}</span>
          <button type="button" onClick={onClose} aria-label={s.t("close", "Close")} title={s.t("close", "Close")} className="ms-auto inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 hover:bg-white/25">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-3 sm:p-4">
          {state.loading ? (
            <div className="flex items-center gap-2 text-[12px] font-semibold text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{s.t("loading", "Loading…")}</div>
          ) : state.failed ? (
            <div role="alert" className="text-[12px] font-semibold text-red-700">{s.t("load_failed", "The stock could not be loaded.")}</div>
          ) : null}

          {/* 1. Purchase */}
          <Section n={1} title={s.t("pgs_sec_purchase", "Purchase")} tone="#1d4ed8" testId="sj-life-purchase">
            <Scroll>
              <table className={`${tbl} min-w-[520px]`}>
                <tbody>
                  {Array.from({ length: Math.ceil(kv.length / 2) }, (_, i) => kv.slice(i * 2, i * 2 + 2)).map((pair, i) => (
                    <tr key={i}>
                      {pair.map((x) => (
                        <React.Fragment key={x.k}>
                          <td className={tdLabel}>{x.k}</td>
                          <td className={`${td} font-bold`} dir={x.ltr ? "ltr" : undefined}>{x.v}</td>
                        </React.Fragment>
                      ))}
                      {pair.length === 1 ? <td className={td} colSpan={2} /> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </Scroll>
            {serials.length ? (
              <Scroll>
                <table className={tbl} data-testid="sj-life-serials">
                  <thead><tr>{serials.map((x) => <th key={x.k} className={th}>{s.t("pgs_serials", "Serials")} · {x.k}</th>)}</tr></thead>
                  <tbody><tr>{serials.map((x) => <td key={x.k} className={`${td} font-mono font-bold`} dir="ltr">{x.v}</td>)}</tr></tbody>
                </table>
              </Scroll>
            ) : null}
            <Scroll>
              <table className={`${tbl} min-w-[720px]`}>
                <thead>
                  <tr>
                    <th className={th}>{s.t("col_goods_name", "Goods Name")}</th>
                    <th className={th}>{s.t("pgs_size", "Size")}</th>
                    <th className={th}>{s.t("pgs_brand", "Brand")}</th>
                    <th className={th}>{s.t("col_origin", "Origin")}</th>
                    <th className={th}>{s.t("col_unit", "Unit")}</th>
                    <th className={thNum}>{s.t("col_qty", "Quantity")}</th>
                    <th className={thNum}>{s.t("col_gross_weight", "Gross Weight (Kg)")}</th>
                    <th className={thNum}>{s.t("col_net_weight", "Net Weight (Kg)")}</th>
                  </tr>
                </thead>
                <tbody>
                  {life.goods.map((g) => (
                    <tr key={g.lineKey}>
                      <td className={`${td} font-bold`}>{g.name || s.t("goods_not_entered", "Goods not entered")}</td>
                      <td className={td}>{g.size}</td>
                      <td className={td}>{g.brand}</td>
                      <td className={td}>{g.origin}</td>
                      <td className={td}>{u(g.unit)}</td>
                      <td className={tdNum} dir="ltr">{fmt(g.booked)}</td>
                      <td className={tdNum} dir="ltr">{fmt(g.gross, 2)}</td>
                      <td className={tdNum} dir="ltr">{fmt(g.net, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Scroll>
            <Scroll>
              {h.payment ? (
                <table className={`${tbl} min-w-[720px]`} data-testid="sj-life-payment">
                  <thead>
                    <tr>
                      <th className={thNum}>{s.t("pay_bill_total", "Bill total")}</th>
                      <th className={thNum}>{s.t("pay_advance_required", "Advance required")}</th>
                      <th className={thNum}>{s.t("pay_advance_paid", "Advance paid")}</th>
                      <th className={thNum}>{s.t("pay_remaining_paid", "Remaining payments")}</th>
                      <th className={thNum}>{s.t("pay_total_paid", "Total paid")}</th>
                      <th className={thNum}>{s.t("pay_balance", "Balance")}</th>
                      <th className={th}>{s.t("col_currency", "Currency")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className={tdNum} dir="ltr">{fmt(h.payment.billTotal, 2)}</td>
                      <td className={tdNum} dir="ltr">{fmt(h.payment.advanceRequired, 2)} ({h.payment.advancePercent}%)</td>
                      <td className={tdNum} dir="ltr">{fmt(h.payment.advancePaid, 2)}</td>
                      <td className={tdNum} dir="ltr">{fmt(h.payment.remainingPaid, 2)}</td>
                      <td className={tdNum} dir="ltr">{fmt(h.payment.totalPaid, 2)}</td>
                      <td className={`${tdNum} ${h.payment.outstanding > 0.05 ? "text-amber-700" : "text-emerald-700"}`} dir="ltr">{fmt(h.payment.outstanding, 2)}</td>
                      <td className={`${td} font-bold`} dir="ltr">{h.payment.currency}</td>
                    </tr>
                  </tbody>
                </table>
              ) : (
                <table className={tbl}>
                  <tbody>
                    <tr>
                      <td className={tdLabel}>{s.t("col_payment", "Payment")}</td>
                      <td className={`${td} font-bold`}>{payState}{h.currencyCode ? <span className="ms-2 text-slate-500" dir="ltr">{h.currencyCode}</span> : null}</td>
                    </tr>
                  </tbody>
                </table>
              )}
            </Scroll>
          </Section>

          {/* 2. How it came */}
          <Section n={2} title={s.t("pgs_sec_came", "How it came")} tone="#d97706" testId="sj-life-came">
            {isLocal ? (
              <>
                <Scroll>
                  <table className={tbl}>
                    <tbody>
                      <tr><td className={tdLabel}>{s.t("pgs_seller", "Seller")}</td><td className={`${td} font-bold`}>{h.supplierName}</td></tr>
                      {life.stock.warehouses.length ? <tr><td className={tdLabel}>{s.t("col_warehouse", "Warehouse")}</td><td className={`${td} font-bold`}>{life.stock.warehouses.join(" · ")}</td></tr> : null}
                      {h.truckOrContainer ? <tr><td className={tdLabel}>{s.t("pgs_truck", "Truck")}</td><td className={`${td} font-bold`} dir="ltr">{h.truckOrContainer}</td></tr> : null}
                      {firstMove ? <tr><td className={tdLabel}>{s.t("pgs_received_date", "Received / confirmed date")}</td><td className={`${td} font-bold`} dir="ltr">{fmtDate(firstMove.at)}</td></tr> : null}
                    </tbody>
                  </table>
                </Scroll>
                {life.movements.length ? (
                  <Scroll>
                    <table className={`${tbl} min-w-[640px]`} data-testid="sj-life-movements">
                      <thead>
                        <tr>
                          <th className={th}>{s.t("col_date", "Date")}</th>
                          <th className={th}>{s.t("pgs_movement", "Movement")}</th>
                          <th className={thNum}>{s.t("col_qty", "Quantity")}</th>
                          <th className={th}>{s.t("col_warehouse", "Warehouse")}</th>
                          <th className={th}>{s.t("pgs_reference", "Reference")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {life.movements.map((e, i) => (
                          <tr key={i}>
                            <td className={td} dir="ltr">{fmtDate(e.at)}</td>
                            <td className={`${td} font-bold`}>{moveTitle(e)}</td>
                            <td className={tdNum} dir="ltr">{fmt(e.quantity ?? null)} {e.unit ? u(e.unit) : ""}</td>
                            <td className={td}>{e.warehouse || ""}</td>
                            <td className={td} dir="ltr">{e.reference || ""}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </Scroll>
                ) : null}
              </>
            ) : life.loadings.length === 0 ? (
              <p className="text-[12.5px] font-semibold text-slate-500">{s.t("pgs_no_loadings", "No loading recorded yet.")}</p>
            ) : (
              <Scroll>
                <table className={`${tbl} min-w-[1000px]`} data-testid="sj-life-loadings">
                  <thead>
                    <tr>
                      <th className={th}>{s.t("pgs_loading_no", "Loading no.")}</th>
                      <th className={th}>{s.t("pgs_loading_date", "Loading date")}</th>
                      <th className={th}>{s.t("pgs_bl_no", "B/L no.")}</th>
                      <th className={th}>{s.t("pgs_containers", "Container no(s).")}</th>
                      <th className={thNum}>{s.t("col_qty", "Quantity")}</th>
                      <th className={thNum}>{s.t("col_gross_weight", "Gross Weight (Kg)")}</th>
                      <th className={thNum}>{s.t("col_net_weight", "Net Weight (Kg)")}</th>
                      <th className={th}>{s.t("pgs_loading_place", "Loading place")}</th>
                      <th className={th}>{s.t("pgs_receiving_place", "Receiving place")}</th>
                      <th className={th}>{s.t("pgs_reached", "Reached us")}</th>
                      <th className={th}>{s.t("col_status", "Status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {life.loadings.map((l) =>
                      l.status === "not_loaded" ? (
                        <tr key={l.key} data-testid="sj-life-loading" data-status={l.status}>
                          <td className={`${td} text-slate-500`} colSpan={4}>{s.t("pgs_not_loaded_note", "Booked, waiting to be loaded")}</td>
                          <td className={tdNum} dir="ltr">{fmt(l.quantity)} {u(l.unit)}</td>
                          <td className={td} colSpan={5} />
                          <td className={td}><span className={`inline-flex whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-bold ${statusCls(l.status)}`}>{statusText(l.status)}</span></td>
                        </tr>
                      ) : (
                        <tr key={l.key} data-testid="sj-life-loading" data-status={l.status}>
                          <td className={`${td} font-bold text-blue-700`} dir="ltr">{l.loadingNo}</td>
                          <td className={td} dir="ltr">{fmtDate(l.date)}</td>
                          <td className={td} dir="ltr">{l.blNumber}</td>
                          <td className={td}>
                            <div className="flex flex-wrap gap-1">
                              {l.containers.map((cn) => <span key={cn} className="rounded border border-slate-400 px-1.5 py-0.5 font-mono text-[11.5px] font-bold" dir="ltr">{cn}</span>)}
                            </div>
                          </td>
                          <td className={tdNum} dir="ltr">{fmt(l.quantity)} {u(l.unit)}</td>
                          <td className={tdNum} dir="ltr">{fmt(l.gross, 2)}</td>
                          <td className={tdNum} dir="ltr">{fmt(l.net, 2)}</td>
                          <td className={td}>{l.loadingPlace}</td>
                          <td className={td}>{l.receivingPlace}{l.warehouse ? <div className="text-[11px] text-slate-500">{l.warehouse}</div> : null}</td>
                          <td className={td} dir="ltr">{fmtDate(l.reachedAt)}</td>
                          <td className={td}><span className={`inline-flex whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-bold ${statusCls(l.status)}`}>{statusText(l.status)}</span></td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </Scroll>
            )}
          </Section>

          {/* 3. Stock now */}
          <Section n={3} title={s.t("pgs_sec_stock", "Stock now")} tone="#059669" testId="sj-life-stock">
            <div className="flex flex-wrap items-center gap-1.5">
              {stageChips.map((x, i) => (
                <React.Fragment key={x.k}>
                  {i > 0 ? <span className="text-slate-400 rtl:rotate-180" aria-hidden>→</span> : null}
                  <span className={`inline-flex items-baseline gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[12px] font-bold ${x.cls}`}>
                    {x.k} <b className="tabular-nums" dir="ltr">{fmt(x.v)}</b> <small className="font-semibold opacity-70">{mainUnit}</small>
                  </span>
                </React.Fragment>
              ))}
            </div>
            <Scroll>
              <table className={`${tbl} min-w-[520px]`}>
                <thead>
                  <tr>
                    <th className={th}>{s.t("col_warehouse", "Warehouse")}</th>
                    {!isLocal ? <th className={thNum}>{s.t("col_damage", "Damage")}</th> : null}
                    {!isLocal ? <th className={thNum}>{s.t("col_shortage", "Shortage")}</th> : null}
                    <th className={thNum}>{s.t("col_outstanding", "Outstanding")}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className={`${td} font-bold`}>{life.stock.warehouses.join(" · ") || s.t("pgs_not_in_warehouse", "Not in a warehouse yet")}</td>
                    {!isLocal ? <td className={`${tdNum} ${life.stock.damage > 0 ? "text-red-700" : ""}`} dir="ltr">{fmt(life.stock.damage)}</td> : null}
                    {!isLocal ? <td className={`${tdNum} ${life.stock.shortage > 0 ? "text-red-700" : ""}`} dir="ltr">{fmt(life.stock.shortage)}</td> : null}
                    <td className={`${tdNum} ${life.stock.outstanding > 0 ? "text-amber-700" : ""}`} dir="ltr">{fmt(life.stock.outstanding)}</td>
                  </tr>
                </tbody>
              </table>
            </Scroll>
          </Section>

          {/* 4. How it was sold */}
          <Section n={4} title={s.t("pgs_sec_sold", "How it was sold")} tone="#475569" testId="sj-life-sold">
            {life.sales.length === 0 ? (
              <p className="text-[12.5px] font-semibold text-slate-500">{s.t("pgs_no_sales", "Nothing has been sold or issued from this purchase yet.")}</p>
            ) : (
              <Scroll>
                <table className={`${tbl} min-w-[820px]`} data-testid="sj-life-sales">
                  <thead>
                    <tr>
                      <th className={th}>{s.t("pgs_entry", "Entry")}</th>
                      <th className={th}>{s.t("col_date", "Date")}</th>
                      <th className={th}>{s.t("col_customer", "Customer")}</th>
                      <th className={thNum}>{s.t("pgs_qty_out", "Qty out")}</th>
                      <th className={thNum}>{s.t("col_gross_weight", "Gross Weight (Kg)")}</th>
                      <th className={thNum}>{s.t("col_net_weight", "Net Weight (Kg)")}</th>
                      <th className={th}>{s.t("pgs_invoice_type", "Invoice type")}</th>
                      <th className={th}>{s.t("col_status", "Status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {life.sales.map((x) => (
                      <tr key={x.key}>
                        <td className={`${td} font-bold`} dir="ltr">{x.entry}</td>
                        <td className={td} dir="ltr">{fmtDate(x.date)}</td>
                        <td className={td}>{x.customer}</td>
                        <td className={tdNum} dir="ltr">{fmt(x.quantity)} {u(x.unit)}</td>
                        <td className={tdNum} dir="ltr">{fmt(x.gross, 2)}</td>
                        <td className={tdNum} dir="ltr">{fmt(x.net, 2)}</td>
                        <td className={td}>{kindText(x.kind)}</td>
                        <td className={`${td} font-bold`}>{saleStatus(x.status)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Scroll>
            )}
          </Section>
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-3 py-2 dark:border-slate-700">
          <button type="button" onClick={onOpenHistory} className={btn} data-testid="sj-life-history"><History className="h-4 w-4" />{s.t("act_history", "History")}</button>
          <button type="button" onClick={print} className={btn} data-testid="sj-life-print"><Printer className="h-4 w-4" />{s.t("act_print", "Print")}</button>
          <a href={editHref} className={btn}><Pencil className="h-4 w-4 text-amber-600" />{s.t("act_edit", "Edit")}</a>
          {h.goodsTransferHref ? <a href={h.goodsTransferHref} className={btn}><ExternalLink className="h-4 w-4 text-emerald-600" />{s.t("act_goods_journal", "Goods Transfer Journal")}</a> : null}
          {row.stage === "ready" && row.canConfirm && onOpenConfirm ? (
            <button type="button" onClick={onOpenConfirm} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-[12.5px] font-bold text-white hover:bg-emerald-700"><ClipboardCheck className="h-4 w-4" />{s.t("act_confirm", "Confirm Stock")}</button>
          ) : null}
          {row.loadingRecordId && onOpenCustoms ? (
            <button type="button" onClick={onOpenCustoms} className={btn}><ShieldCheck className="h-4 w-4 text-orange-600" />{s.t("act_customs", "Customs")}</button>
          ) : null}
          <button type="button" onClick={onClose} className={btn}>{s.t("close", "Close")}</button>
        </footer>
      </div>
    </div>
  );
  if (typeof document === "undefined") return panel;
  return createPortal(panel, document.body);
}
