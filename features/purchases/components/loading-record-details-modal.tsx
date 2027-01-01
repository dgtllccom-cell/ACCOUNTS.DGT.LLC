"use client";

/**
 * Loading Record Details (the eye / VIEW FULL DETAILS on Purchase Loading Booking) — owner-approved demo 26-Dec-2026:
 * 5 report cards, the bill's goods with Total / Loaded / Balance (quantity · gross/net · ① full amount ② advance ③ remaining),
 * the container statement with B/L no. and vessel on every container row, ⚙ columns on/off (the print follows them) and an
 * A4 landscape print with our own logo. Display only: every figure comes from the statement row the list already computed.
 */
import { withPaperFonts } from "@/lib/print-templates/paper-fonts";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, MoreVertical, Pencil, Printer, Trash2, Truck, X } from "lucide-react";
import { ViewportActionMenu } from "@/components/ui/viewport-action-menu";
import { LoadingPapers } from "@/components/bill-check/loading-papers";
import { useErpScope } from "@/lib/hooks/use-erp-scope";
import { scopeLevel } from "@/components/layout/top-bar-tools";
import { ColumnsButton, useColumnPrefs, type ColumnDef } from "@/components/design/table-tools";
import { fetchBranding, brandingName, type Branding } from "@/lib/branding/client";
import { printStore } from "@/lib/store/print-store";
import { t } from "@/lib/i18n/ui";
import { cn } from "@/lib/utils";
import { readableAccountNo } from "@/lib/accounts/account-ref";
import { billDetailMoney, groupLoadingEntries } from "@/lib/purchases/loading-bill-detail";
import { loadingPaidAmounts, useLoadingPay } from "@/lib/purchases/loading-pay";
import { LoadingDocumentsDialog, LoadingDocumentsMenuItems, type LoadingDocRequest } from "@/components/invoices/loading-documents";
import { purchaseLoadingRequest } from "@/lib/purchases/purchase-loading-document";
import { LsHead, LsMoney3, LsMoney3Head, LsQty, LsSub, LsWeight, fmt2, fmtN, lsBtn, lsG1, lsGroupTh, lsTable, lsTd, lsTdN } from "./loading-statement-chrome";

type Amt = { p: number | null; f: number | null };
type Three = { full: Amt; advance: Amt; remaining: Amt };
export type LoadingRecordDetailsData = {
  poNo: string; loadingRef: string; billDate: string; loadingStatus: string; mainBranch: string; cityBranch: string; countryName: string; countryDisplay: string;
  contractQty: number; loadedQty: number; remainingQty: number; unit: string;
  grossWeight: number; netWeight: number; tareWeight: number; loadedGrossWeight: number; loadedNetWeight: number; remainingGrossWeight: number; remainingNetWeight: number;
  purchaseTotal: number; purchasePaid: number; purchaseRemaining: number; purchaseCurrency: string; exRate: number; rateLabel?: string;
  financeTotal: number; financePaid: number; financeRemaining: number; financeCurrency: string;
  supplierName: string; buyerName: string; goodsName: string; brand: string; size: string;
  form: any; goods: any[]; realRecords: any[]; primaryRecord: any;
  /** the bill itself, for the money of each loading */ poRow?: any;
};
export type LoadingRecordDetailsMoney = { purchaseCurrency: string; finalCurrency: string; whole: Three; loaded: Three; balance: Three };

const nr = (v: unknown) => {
  const s = v == null ? "" : String(v).trim();
  return s === "" || s === "-" || s === "—" ? "" : s;
};
const dmy = (d: unknown) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d ?? "")); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(d ?? ""); };
const loadingDay = (rec: any) => String(rec?.report_payload?.loadingDate || rec?.loaded_at || rec?.created_at || "").slice(0, 10);
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

// two values that belong together share a column (owner, 1 Jan 2027), so the whole table stands on the screen
const COLS = ["no", "entry", "bl", "goods", "qty", "amount", "paid", "left", "date", "port", "status"] as const;
type ColKey = (typeof COLS)[number];
/** sub = one or more lines under the main value */
type Cell = [main: string, sub: string];
type Cells = Record<ColKey, Cell>;
type Entry = { key: string; no: number; whole: Cells; rows: { key: string; v: Cells }[] };
const MONEY: ColKey[] = ["amount", "paid", "left"];
const NUMERIC: ColKey[] = ["qty", "amount", "paid", "left"];

export function LoadingRecordDetailsModal({ lang, row, money, onClose, onEdit, onOpenEntry }: {
  lang: string; row: LoadingRecordDetailsData; money: LoadingRecordDetailsMoney; onClose: () => void; onEdit?: () => void;
  /** opens the bill's loading page; with a loading record its Edit Entry form is open there */ onOpenEntry?: (rec: any, edit: boolean) => void;
}) {
  const tt = (k: string, fb: string) => t((lang || "en") as never, k as never, fb);
  const dir = ["ur", "ar", "fa", "ps"].includes(lang) ? "rtl" : "ltr";
  const [printing, setPrinting] = useState(false);
  const [docReq, setDocReq] = useState<LoadingDocRequest | null>(null);
  // ⋮ of each loading entry and container, and + for an entry of several containers (the menu this page had before the cards of 31 Dec)
  const [papers, setPapers] = useState<any[] | null>(null), [open, setOpen] = useState<Record<string, boolean>>({}), [busy, setBusy] = useState(false), [failed, setFailed] = useState("");
  const erpScope = useErpScope(), mayChange = !erpScope.loading && scopeLevel(erpScope) !== "branch"; // showing only; the API decides
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !printing && !docReq && !papers && !document.querySelector('[role="menu"]')) onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose, printing, docReq, papers]);

  const head: Record<ColKey, Cell> = {
    no: ["#", ""], entry: [tt("lrd.c_loading_no", "Loading no."), `${tt("lrd.c_container", "Container no.")} · ${tt("lrd.c_seal", "Seal no.")}`], bl: [tt("lrd.c_bl", "B/L no."), tt("lrd.c_vessel", "Vessel")],
    goods: [tt("lrd.c_goods", "Goods name"), tt("lrd.size_brand", "Size · Brand")], qty: [tt("lrd.c_loaded_qty", "Loaded qty"), tt("lrd.gross_net_tare", "Gross · Net · Tare (kg)")],
    amount: [tt("lrd.c_amount", "Amount of this loading"), tt("lsx.col_amt3_sub", "Purchase · Final")], paid: [tt("lrd.c_paid", "Paid"), tt("lsx.col_amt3_sub", "Purchase · Final")], left: [tt("lsx.col_remaining", "Remaining"), tt("lsx.col_amt3_sub", "Purchase · Final")],
    date: [tt("lrd.c_loading_date", "Loading date"), tt("jbc.receiving_date", "Receiving date")], port: [tt("lrd.c_loading_port", "Loading port"), tt("lrd.c_warehouse", "Warehouse")], status: [tt("common.status", "Status"), ""],
  };
  const defs: ColumnDef[] = COLS.map((k) => ({ key: k, label: head[k].filter(Boolean).join(" / "), locked: k === "no" || k === "entry" }));
  const cols = useColumnPrefs("loading-record-details-money", defs);
  const shown = COLS.filter((k) => cols.isOn(k));

  const form = row.form || {};
  const g0 = row.goods?.[0] || {};
  const pr = row.primaryRecord || {};
  const records = useMemo(() => [...(row.realRecords || [])].sort((a: any, b: any) => String(a.created_at || "").localeCompare(String(b.created_at || ""))), [row.realRecords]);
  /** one entry per loading (its containers share a loading no. / B/L and date), oldest first */
  const loadings = useMemo(() => groupLoadingEntries(records)
    .sort((a, b) => loadingDay(a.rows[0]).localeCompare(loadingDay(b.rows[0]))), [records]);
  // the money of each loading and of each container, with the figures of the loading history (quantity share; paid and left as really paid)
  const pay = useLoadingPay(row.poNo), po = row.poRow ?? (Array.isArray(pr.purchase_orders) ? pr.purchase_orders[0] : pr.purchase_orders);
  const billMoney = billDetailMoney(po, { purchaseCurrencyFallback: row.purchaseCurrency, finalCurrencyFallback: row.financeCurrency, totalQty: row.contractQty });
  const both = (a: number | null, b: number | null): Cell => (a == null ? ["", ""] : [`${fmt2(a)} ${billMoney.purchaseCurrency}`, b == null || !billMoney.finalCurrency || billMoney.finalCurrency === billMoney.purchaseCurrency ? "" : `${fmt2(b)} ${billMoney.finalCurrency}`]);
  const moneyOf = (ids: string[], qty: number) => { const a = loadingPaidAmounts(billMoney, pay, ids, qty); return { amount: both(a.purchase, a.final), paid: both(a.paid, a.paidFinal), left: both(a.remaining, a.remainingFinal) }; };
  const entries = loadings.map((g, gi): Entry => {
    const list = g.rows.map((rec: any) => {
      const p = rec.report_payload || {}, gross = Number(rec.gross_weight || p.grossWeight || 0), tare = Number(rec.tare_weight || p.tareWeight || 0);
      return { rec, p, gross, tare, net: Number(rec.net_weight || p.netWeight || Math.max(0, gross - tare)), qty: Number(p.loadedQuantity || rec.loaded_quantity || 0) };
    });
    type One = (typeof list)[number];
    /** every different value once: one container gives its own value, the entry the values of all its containers */
    const all = (xs: One[], f: (x: One) => unknown) => Array.from(new Set(xs.map((x) => nr(f(x))).filter(Boolean))).join(", ");
    const sum = (xs: One[], k: "gross" | "tare" | "net" | "qty") => fmtN(xs.reduce((n, x) => n + x[k], 0));
    const cells = (xs: One[], no: string, entry: Cell): Cells => ({
      no: [no, ""], entry, bl: [all(xs, (x) => x.rec.bl_number || x.p.blNumber), all(xs, (x) => x.rec.vessel_name || x.p.vesselName)],
      goods: [all(xs, (x) => x.p.goodsName || x.rec.goods_name || row.goodsName), all(xs, (x) => [nr(x.p.size || row.size), nr(x.p.brand || row.brand)].filter(Boolean).join(" · "))],
      qty: [`${sum(xs, "qty")} ${nr(row.unit)}`.trim(), `${tt("lrd.w_gross", "Gross")} ${sum(xs, "gross")} · ${tt("lrd.w_net", "Net")} ${sum(xs, "net")}${xs.some((x) => x.tare > 0) ? `\n${tt("lrd.w_tare", "Tare")} ${sum(xs, "tare")}` : ""}`],
      ...moneyOf(xs.map((x) => String(x.rec.id)), xs.reduce((n, x) => n + x.qty, 0)),
      date: [all(xs, (x) => dmy(loadingDay(x.rec))), all(xs, (x) => dmy(String(x.p.receivingDate || x.rec.expected_arrival_date || row.form?.receivedDate || "").slice(0, 10)))],
      port: [all(xs, (x) => x.rec.loading_location || x.p.loadingPort), all(xs, (x) => x.rec.receiving_location || x.p.warehouse)],
      status: [all(xs, (x) => String(x.rec.loading_status || "").replace(/_/g, " ").toUpperCase()), ""],
    });
    return {
      key: g.key, no: gi + 1, whole: cells(list, String(gi + 1), [all(list, (x) => x.rec.loading_record_no), `${list.length} ${tt("lrd.containers", "containers")}`]),
      rows: list.map((x: One, i: number) => ({ key: String(x.rec.id || i), v: cells([x], `${gi + 1}.${i + 1}`, [nr(x.rec.container_number || x.p.containerNumber), nr(x.rec.seal_number || x.p.sealNumber)]) })),
    };
  });
  const containers = entries.reduce((n, e) => n + e.rows.length, 0);

  async function removeEntry(list: any[]) {
    const first = list[0], no = Array.from(new Set(list.map((x) => String(x.loading_record_no || "—")))).join(", ");
    const ask = list.length > 1 ? tt("pd.confirm_delete_entry", "Delete loading {serial} with all {n} containers? This cannot be undone.").replace("{n}", String(list.length))
      : tt("pd.confirm_delete_named", "Delete loading {serial} · container {container}? This cannot be undone.").replace("{container}", nr(first.container_number || first.report_payload?.containerNumber) || "—");
    if (!window.confirm(ask.replace("{serial}", no))) return;
    setBusy(true); setFailed("");
    try {
      for (const x of list) {
        const res = await fetch(`/api/erp/purchases/loading-records/${x.id}`, { method: "DELETE" }), body = await res.json().catch(() => ({}));
        if (!res.ok || !body.ok) throw new Error(body.error?.message || tt("lrd.delete_failed", "The loading could not be deleted."));
      }
      onClose(); // the figures of this window belong to the loadings as they were
    } catch (e) { setFailed(e instanceof Error ? e.message : tt("lrd.delete_failed", "The loading could not be deleted.")); }
    finally { setBusy(false); window.dispatchEvent(new CustomEvent("erp:purchase-loading-saved")); }
  }
  const item = "flex w-full items-center gap-2 px-4 py-2 text-start text-[13px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-200 dark:hover:bg-slate-800";
  const menu = (list: any[], testId: string) => (
    <ViewportActionMenu ariaLabel={tt("plr.row_actions", "Loading actions")} buttonClassName="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200" trigger={<MoreVertical className="h-4 w-4" />}>
      {(close) => (
        <div className="w-64 py-1" data-testid={testId}>
          <button type="button" data-testid="lrd-print-loading" className={item} onClick={() => { close(); setPapers(list); }}><Printer className="h-4 w-4 text-blue-700" />{list.length > 1 ? `${tt("lrd.print_loading", "Print this loading")} (${list.length} ${tt("lrd.containers", "containers")})` : tt("lrd.print_loading", "Print this loading")}</button>
          {onOpenEntry && mayChange ? <button type="button" data-testid="lrd-entry-edit" className={item} onClick={() => { close(); onOpenEntry(list[0], true); }}><Pencil className="h-4 w-4 text-blue-600" />{tt("plr.a_edit_entry", "Edit Entry")}</button> : null}
          {onOpenEntry ? <button type="button" data-testid="lrd-entry-history" className={item} onClick={() => { close(); onOpenEntry(list[0], false); }}><FileText className="h-4 w-4 text-slate-600" />{tt("plr.history_title", "Loading History")}</button> : null}
          {mayChange ? <button type="button" data-testid="lrd-entry-delete" disabled={busy} className={cn(item, "text-rose-600")} onClick={() => { close(); void removeEntry(list); }}><Trash2 className="h-4 w-4" />{tt("plr.a_delete_entry", "Delete Entry")}</button> : null}
          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
          <LoadingDocumentsMenuItems onPick={(docType) => { close(); setDocReq(purchaseLoadingRequest(row.poNo, list, docType)); }} />
        </div>
      )}
    </ViewportActionMenu>
  );

  const payStatus = row.purchaseRemaining <= 0.05 ? tt("lrd.fully_paid", "Fully paid") : row.purchasePaid > 0 ? tt("lrd.partially_paid", "Partially paid") : tt("lrd.unpaid", "Unpaid");
  const statusText = row.loadingStatus === "Fully Loaded" ? tt("plrf.st_loaded", "Fully loaded") : row.loadingStatus === "Partially Loaded" ? tt("plrf.st_partial", "Partly loaded") : tt("lsx.st_pending_loading", "Pending loading");
  const statusPill = row.loadingStatus === "Fully Loaded" ? "bg-[#d1fae5] text-[#047857]" : row.loadingStatus === "Partially Loaded" ? "bg-[#fef3c7] text-[#b45309]" : "bg-[#fee2e2] text-[#b91c1c]";
  const q = (n: number) => `${fmtN(n)} ${row.unit}`;
  const m = (n: number, c: string) => `${fmt2(n)} ${c}`;
  type Line = [string, string, ("g" | "r" | "b")?];
  const cards: Array<{ n: string; title: string; color: string; lines: Line[] }> = [
    { n: "01", title: tt("lrd.card_contract", "Contract details"), color: "#1e3a8a", lines: [
      [tt("lrd.bill_no", "Bill no."), row.poNo, "b"], [tt("lrd.contract_no", "Contract no."), nr(form.contractNo) || row.poNo], [tt("lrd.loading_ref", "Loading ref"), row.loadingRef],
      [tt("lrd.bl_no", "BL no."), nr(pr.bl_number || form.blNo)], [tt("lrd.bill_date", "Bill date"), dmy(row.billDate)], [tt("lrd.location", "Location"), row.countryDisplay],
      [tt("lrd.contract_qty", "Contract qty"), q(row.contractQty)], [tt("lrd.loaded_qty", "Loaded qty"), q(row.loadedQty), "g"], [tt("lrd.remaining_qty", "Remaining"), q(row.remainingQty), "r"],
      [tt("lrd.gross_net", "Gross / Net"), `${fmtN(row.grossWeight)} / ${fmtN(row.netWeight)} kg`]] },
    { n: "02", title: tt("lrd.card_payment", "Payment summary"), color: "#0f766e", lines: [
      [tt("lrd.purchase_total", "Purchase total"), m(row.purchaseTotal, row.purchaseCurrency)], [tt("lrd.purchase_paid", "Purchase paid"), m(row.purchasePaid, row.purchaseCurrency), "g"],
      [tt("lrd.purchase_rem", "Purchase remaining"), m(row.purchaseRemaining, row.purchaseCurrency), "r"], [tt("lrd.ex_rate", "Exchange rate"), row.rateLabel || String(row.exRate)],
      [tt("lrd.finance_total", "Final total"), m(row.financeTotal, row.financeCurrency)], [tt("lrd.finance_paid", "Final paid"), m(row.financePaid, row.financeCurrency), "g"],
      [tt("lrd.finance_rem", "Final remaining"), m(row.financeRemaining, row.financeCurrency), "r"], [tt("lrd.pay_status", "Pay status"), payStatus, "b"]] },
    { n: "03", title: tt("lrd.card_goods", "Goods details"), color: "#7c3aed", lines: [
      [tt("lrd.goods", "Goods"), nr(row.goodsName)], [tt("lrd.category", "Category"), nr(form.category || g0.category)], [tt("lrd.brand", "Brand"), nr(row.brand)],
      [tt("lrd.size", "Size"), nr(row.size)], [tt("lrd.pack_unit", "Pack unit"), row.unit], [tt("lrd.contract_qty", "Contract qty"), fmtN(row.contractQty)],
      [tt("lrd.loaded_qty", "Loaded qty"), fmtN(row.loadedQty)], [tt("lrd.tare", "Tare weight"), `${fmtN(row.tareWeight)} kg`],
      [tt("lrd.quality", "Quality / Lab"), nr(pr.report_payload?.qualityReportRef || form.qualityReportRef)]] },
    { n: "04", title: tt("lrd.card_purchase", "Purchase account / Exporter"), color: "#b45309", lines: [
      [tt("lrd.account_id", "Account ID"), readableAccountNo(form.purchaseAccountNumber, form.purchaseAccountNo)], [tt("lrd.supplier", "Supplier"), nr(row.supplierName)],
      [tt("lrd.country", "Country"), row.countryName], [tt("lrd.branch", "Branch"), row.mainBranch], [tt("lrd.address", "Address"), nr(form.supplierAddress || form.companyAddress)],
      [tt("lrd.contact", "Contact"), nr(form.supplierPhone || form.contactPhone)], [tt("lrd.currency", "Currency"), row.purchaseCurrency],
      [tt("lrd.bill_total", "Bill total"), fmt2(row.purchaseTotal)], [tt("lrd.outstanding", "Outstanding"), fmt2(row.purchaseRemaining), "r"]] },
    { n: "05", title: tt("lrd.card_sales", "Sales account / Importer"), color: "#047857", lines: [
      [tt("lrd.account_id", "Account ID"), readableAccountNo(form.salesAccountNumber, form.salesAccountNo)], [tt("lrd.buyer", "Buyer"), nr(row.buyerName)],
      [tt("lrd.country", "Country"), row.countryName], [tt("lrd.branch", "Branch"), row.cityBranch], [tt("lrd.address", "Address"), nr(form.buyerAddress)],
      [tt("lrd.contact", "Contact"), nr(form.buyerPhone)], [tt("lrd.currency", "Currency"), row.financeCurrency],
      [tt("lrd.finance_total", "Final total"), fmt2(row.financeTotal)], [tt("lrd.outstanding", "Outstanding"), fmt2(row.financeRemaining), "r"]] },
  ];
  const tone = { g: "text-[#047857]", r: "text-[#b91c1c]", b: "text-[#1d4ed8]" };
  const hs = nr(g0.hsCode || g0.hs_code || form.hsCode);
  const origin = nr(g0.origin || g0.countryOfOrigin || form.originCountry || form.loadingCountry);
  const goodsSub = [nr(row.size), nr(row.brand)].filter(Boolean).join(" · ");
  const amtSub = tt("lsx.col_amt3_sub", "Purchase · Final");

  if (typeof document === "undefined") return null;
  return createPortal(
    <div dir={dir} className="fixed inset-0 z-50 flex bg-black/60" data-testid="loading-record-details-full">
      <div className="flex h-full w-full flex-col overflow-hidden bg-slate-50 dark:bg-slate-950">
        <div className="shrink-0 p-3 pb-0">
          <div data-erp-page-actions className="flex flex-wrap items-center gap-2 rounded-xl bg-[linear-gradient(90deg,#312e81,#1d4ed8)] px-2.5 py-2 text-white">
            <h1 className="m-0 flex items-center gap-2 text-[15px] font-extrabold"><Truck className="h-4 w-4" />{tt("lrd.title", "Loading Record Details")} — <span dir="ltr">{row.poNo}</span></h1>
            <span className={cn("whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11px] font-extrabold", statusPill)}>{statusText}</span>
            <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-800">{tt("lrd.loading_ref", "Loading ref")} <span dir="ltr">{row.loadingRef}</span> · {row.cityBranch || row.mainBranch}</span>
            <span className="flex-1" />
            <ColumnsButton prefs={cols} testId="lrd-columns" buttonClassName={lsBtn} />
            <button type="button" className={lsBtn} data-testid="lrd-print" onClick={() => setPrinting(true)}><Printer className="h-3.5 w-3.5" />{tt("common.print", "Print")}</button>
            {onEdit && <button type="button" className={lsBtn} data-testid="lrd-edit" onClick={onEdit}><Pencil className="h-3.5 w-3.5" />{tt("common.edit", "Edit")}</button>}
            <button type="button" aria-label={tt("common.close", "Close")} onClick={onClose} className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-lg bg-white text-[#b91c1c]"><X className="h-4 w-4" /></button>
          </div>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(230px,1fr))]">
            {cards.map((c) => (
              <div key={c.n} className="overflow-hidden rounded-xl border border-slate-200 border-t-[3px] bg-white dark:border-slate-800 dark:bg-slate-900" style={{ borderTopColor: c.color }} data-testid={`lrd-card-${c.n}`}>
                <h3 className="m-0 flex justify-between gap-2 border-b border-slate-200 px-3 py-[7px] text-[11.5px] font-black uppercase tracking-[0.3px] dark:border-slate-800" style={{ color: c.color }}><span>{c.title}</span><i className="not-italic text-slate-400">{c.n}</i></h3>
                {c.lines.map(([k, val, tn], i) => (
                  <div key={i} className="flex justify-between gap-2 border-b border-slate-100 px-3 py-1 text-xs last:border-0 dark:border-slate-800">
                    <span className="text-slate-500">{k}</span><b className={cn("text-end break-words", tn ? tone[tn] : undefined)}>{val || "—"}</b>
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2 border-b-[3px] border-[#4f46e5] bg-[#f8faff] px-4 py-2.5 dark:bg-slate-900">
              <h2 className="m-0 text-[15px] font-extrabold text-[#1e40af] dark:text-blue-300">{tt("lrd.goods_title", "Bill goods — total, loaded and balance")}</h2>
            </div>
            <div className="overflow-x-auto">
              <table className={lsTable}>
                <thead>
                  <tr>
                    <th colSpan={3} className={cn(lsGroupTh, "bg-[#e0e7ff] dark:bg-slate-800")} />
                    <th colSpan={5} className={cn(lsGroupTh, lsG1, "bg-[#e0e7ff] text-slate-800 dark:bg-slate-800 dark:text-slate-100")}>{tt("lsx.g_total_whole", "Total (whole bill)")}</th>
                    <th colSpan={5} className={cn(lsGroupTh, lsG1, "bg-[#dbeafe] text-[#1d4ed8]")}>{tt("lsx.g_loaded", "Loaded")}</th>
                    <th colSpan={5} className={cn(lsGroupTh, lsG1, "bg-[#fee2e2] text-[#b91c1c]")}>{tt("lsx.g_balance", "Balance")}</th>
                  </tr>
                  <tr>
                    <LsHead label={tt("lsx.col_sr", "SR#")} />
                    <LsHead label={tt("lrd.c_goods", "Goods name")} sub={tt("lrd.size_brand", "Size · Brand")} />
                    <LsHead label={tt("lrd.hs_code", "HS code")} sub={tt("lrd.origin", "Origin")} />
                    {[0, 1, 2].map((k) => (
                      <React.Fragment key={k}>
                        <LsHead numeric className={lsG1} label={tt("lsx.col_quantity", "Quantity")} sub={tt("lsx.col_packing", "Packing")} />
                        <LsHead numeric label={tt("lsx.col_gross", "Gross weight")} sub={tt("lsx.col_net_kg", "Net weight (kg)")} />
                        <LsMoney3Head lang={lang} sub={amtSub} />
                      </React.Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className={lsTd}><b>01</b></td>
                    <td className={cn(lsTd, "min-w-[150px]")}><b>{nr(row.goodsName) || "—"}</b>{goodsSub ? <LsSub>{goodsSub}</LsSub> : null}</td>
                    <td className={cn(lsTd, "whitespace-nowrap")}><b dir="ltr">{hs || "—"}</b><LsSub>{origin || "—"}</LsSub></td>
                    <LsQty className={lsG1} qty={row.contractQty} unit={row.unit} /><LsWeight gross={row.grossWeight} net={row.netWeight} />
                    <LsMoney3 {...money.whole} purchaseCur={money.purchaseCurrency} finalCur={money.finalCurrency} />
                    <LsQty className={lsG1} tone="blue" qty={row.loadedQty} unit={row.unit} /><LsWeight tone="blue" gross={row.loadedGrossWeight} net={row.loadedNetWeight} />
                    <LsMoney3 {...money.loaded} fullTone="blue" purchaseCur={money.purchaseCurrency} finalCur={money.finalCurrency} />
                    <LsQty className={lsG1} tone="red" qty={row.remainingQty} unit={row.unit} /><LsWeight tone="red" gross={row.remainingGrossWeight} net={row.remainingNetWeight} />
                    <LsMoney3 {...money.balance} fullTone="red" purchaseCur={money.purchaseCurrency} finalCur={money.finalCurrency} />
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-2 border-b-[3px] border-[#4f46e5] bg-[#f8faff] px-4 py-2.5 dark:bg-slate-900">
              <h2 className="m-0 text-[15px] font-extrabold text-[#1e40af] dark:text-blue-300">{tt("lrd.loadings_title", "Loadings: one entry each")}</h2>
              <span className="rounded-full bg-[#4f46e5] px-2.5 py-0.5 text-xs font-extrabold text-white">{containers} {tt("lrd.containers", "containers")}</span>
              <span className="ms-auto rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-xs dark:bg-slate-900">{tt("lrd.loaded_qty", "Loaded qty")} <b dir="ltr">{q(row.loadedQty)}</b></span>
              <span className="rounded-full border border-indigo-200 bg-white px-2.5 py-0.5 text-xs dark:bg-slate-900">{tt("lrd.gross_net", "Gross / Net")} <b dir="ltr">{fmtN(row.loadedGrossWeight)} / {fmtN(row.loadedNetWeight)} kg</b></span>
            </div>
            <div className="overflow-x-auto">
              {failed ? <p role="alert" className="m-0 bg-rose-50 px-4 py-2 text-[13px] font-semibold text-rose-700">{failed}</p> : null}
              <table className={lsTable}>
                <thead><tr>{shown.map((k) => <LsHead key={k} numeric={NUMERIC.includes(k)} label={head[k][0]} sub={head[k][1] || undefined} />)}<LsHead className="sticky end-0 z-[1] bg-[#eef4ff] text-center dark:bg-slate-800" label={tt("common.actions", "Actions")} /></tr></thead>
                <tbody>
                  {containers === 0 ? (
                    <tr><td colSpan={shown.length + 1} className="py-6 text-center text-slate-400">{tt("lrd.no_containers", "No container loading entries recorded yet.")}</td></tr>
                  ) : entries.map((e, gi) => {
                    const recs = loadings[gi].rows, isOpen = Boolean(open[e.key]), act = "sticky end-0 z-[1] text-center align-middle";
                    const cell = (k: ColKey, [main, sub]: Cell, whole: boolean) => (
                      <td key={k} className={cn(NUMERIC.includes(k) ? lsTdN : lsTd, k === "entry" || k === "date" || k === "qty" ? "whitespace-nowrap" : "")}>
                        {k === "no" ? <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", !whole && "ps-8 text-slate-500")}>{whole ? <button type="button" data-testid="lrd-expand" aria-expanded={isOpen} title={isOpen ? tt("pd.hide_containers", "Hide containers") : tt("pd.show_containers", "Show containers")} aria-label={isOpen ? tt("pd.hide_containers", "Hide containers") : tt("pd.show_containers", "Show containers")}
                            onClick={() => setOpen((o) => ({ ...o, [e.key]: !o[e.key] }))} className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-[7px] border border-slate-300 bg-white font-black text-[#1d4ed8] hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-900">{isOpen ? "−" : "+"}</button> : null}<b dir="ltr">{main}</b></span>
                          : k === "entry" ? <>{(main || "—").split(", ").map((x) => <b key={x} className="block font-mono text-[#1d4ed8]" dir="ltr">{x}</b>)}<LsSub>{whole ? sub : <>{tt("lrd.c_seal", "Seal no.")} <bdi dir="ltr">{sub || "—"}</bdi></>}</LsSub></>
                          : k === "status" ? <span className="whitespace-nowrap rounded-full bg-[#d1fae5] px-2 py-0.5 text-[11px] font-extrabold text-[#047857]">{main || "—"}</span>
                          : <><b className={cn("block", k === "paid" ? "text-[#047857]" : k === "left" ? "text-[#b91c1c]" : "")}><bdi dir={MONEY.includes(k) ? "ltr" : undefined}>{main || "—"}</bdi></b>{sub ? sub.split("\n").map((x) => <LsSub key={x}><bdi dir={MONEY.includes(k) ? "ltr" : undefined}>{x}</bdi></LsSub>) : head[k][1] && !MONEY.includes(k) ? <LsSub>—</LsSub> : null}</>}
                      </td>);
                    return (
                      <React.Fragment key={e.key}>
                        <tr data-testid="lrd-loading-entry" className="bg-[#f5f8ff] dark:bg-slate-800/60">
                          {shown.map((k) => cell(k, e.whole[k], true))}
                          <td className={cn(lsTd, act, "bg-[#f5f8ff] dark:bg-slate-800")}>{menu(recs, "lrd-entry-menu")}</td>
                        </tr>
                        {isOpen ? e.rows.map((x, ci) => (
                          <tr key={x.key} data-testid="lrd-container-row" className="bg-white dark:bg-slate-900">
                            {shown.map((k) => cell(k, x.v[k], false))}
                            <td className={cn(lsTd, act, "bg-white dark:bg-slate-900")}>{menu([recs[ci]], "lrd-container-menu")}</td>
                          </tr>
                        )) : null}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      {printing && <LoadingRecordPrint lang={lang} dir={dir} tt={tt} row={row} money={money} cards={cards} shown={shown} head={head} entries={entries}
        hs={hs} origin={origin} goodsSub={goodsSub} countryId={pr.country_id ?? null} onClose={() => setPrinting(false)} />}
      {papers && (papers[0]?.purchase_order_id ? <LoadingPapers request={{ kind: "purchase_booking", billId: String(papers[0].purchase_order_id), ids: papers.map((x) => String(x.id)) }} onClose={() => setPapers(null)}
        fallback={<LoadingDocumentsDialog request={purchaseLoadingRequest(row.poNo, papers, "commercial_invoice")} onClose={() => setPapers(null)} />}
        more={<LoadingDocumentsMenuItems onPick={(docType) => { const list = papers; setPapers(null); setDocReq(purchaseLoadingRequest(row.poNo, list, docType)); }} />} />
        : <LoadingDocumentsDialog request={purchaseLoadingRequest(row.poNo, papers, "commercial_invoice")} onClose={() => setPapers(null)} />)}
      <LoadingDocumentsDialog request={docReq} onClose={() => setDocReq(null)} />
    </div>, document.body);
}

/** A4 landscape print: our logo + company header, the 5 boxes, the goods totals and the container table (the columns chosen on screen). */
function LoadingRecordPrint({ lang, dir, tt, row, money, cards, shown, head, entries, hs, origin, goodsSub, countryId, onClose }: {
  lang: string; dir: "rtl" | "ltr"; tt: (k: string, fb: string) => string; row: LoadingRecordDetailsData; money: LoadingRecordDetailsMoney;
  cards: Array<{ n: string; title: string; lines: Array<[string, string, ("g" | "r" | "b")?]> }>; shown: ColKey[]; head: Record<ColKey, Cell>; entries: Entry[];
  hs: string; origin: string; goodsSub: string; countryId: string | null; onClose: () => void;
}) {
  const [brand, setBrand] = useState<Branding | null>(null);
  useEffect(() => { let live = true; fetchBranding(countryId).then((b) => { if (live) setBrand(b); }).catch(() => {}); return () => { live = false; }; }, [countryId]);
  const html = useMemo(() => {
    const logo = brand?.logoUrl || `${window.location.origin}/damaan-logo.png`;
    const name = brandingName(brand, lang) || brand?.legalName || "DAMAAN GENERAL TRADING L.L.C.";
    const contact = [row.cityBranch || row.mainBranch, brand?.address, brand?.taxNumber ? `TRN ${brand.taxNumber}` : "", brand?.phone, brand?.email].filter(Boolean).join(" · ");
    const a = (x: Amt, c: string) => (x.p == null ? "—" : `${fmt2(x.p)} ${c}`);
    const af = (x: Amt) => (x.f == null || !money.finalCurrency || money.finalCurrency === money.purchaseCurrency ? "" : `<small>${fmt2(x.f)} ${esc(money.finalCurrency)}</small>`);
    const three = (t3: Three) => [t3.full, t3.advance, t3.remaining].map((x) => `<td class="n">${esc(a(x, money.purchaseCurrency))}${af(x)}</td>`).join("");
    const boxes = cards.map((c) => `<div class="bx"><h3>${esc(c.title)}</h3>${c.lines.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v || "—")}</b></div>`).join("")}</div>`).join("");
    const grp = (tx: string) => `<th colspan="5" class="g">${esc(tx)}</th>`;
    const sub = `<th class="n">${esc(tt("lsx.col_quantity", "Quantity"))}</th><th class="n">${esc(tt("lrd.gross_net", "Gross / Net"))}</th><th class="n">① ${esc(tt("lsx.col_full_amount", "Full amount"))}</th><th class="n">② ${esc(tt("lsx.col_advance_paid", "Advance paid"))}</th><th class="n">③ ${esc(tt("lsx.col_remaining", "Remaining"))}</th>`;
    const goods = `<table class="t"><thead><tr><th colspan="2"></th>${grp(tt("lsx.g_total_whole", "Total (whole bill)"))}${grp(tt("lsx.g_loaded", "Loaded"))}${grp(tt("lsx.g_balance", "Balance"))}</tr>`
      + `<tr><th>${esc(tt("lrd.c_goods", "Goods name"))}</th><th>${esc(tt("lrd.hs_code", "HS code"))} · ${esc(tt("lrd.origin", "Origin"))}</th>${sub}${sub}${sub}</tr></thead><tbody><tr>`
      + `<td><b>${esc(nr(row.goodsName) || "—")}</b>${goodsSub ? `<small>${esc(goodsSub)}</small>` : ""}</td><td>${esc(hs || "—")}<small>${esc(origin || "—")}</small></td>`
      + `<td class="n">${esc(fmtN(row.contractQty))} ${esc(row.unit)}</td><td class="n">${esc(fmtN(row.grossWeight))} / ${esc(fmtN(row.netWeight))}</td>${three(money.whole)}`
      + `<td class="n">${esc(fmtN(row.loadedQty))} ${esc(row.unit)}</td><td class="n">${esc(fmtN(row.loadedGrossWeight))} / ${esc(fmtN(row.loadedNetWeight))}</td>${three(money.loaded)}`
      + `<td class="n">${esc(fmtN(row.remainingQty))} ${esc(row.unit)}</td><td class="n">${esc(fmtN(row.remainingGrossWeight))} / ${esc(fmtN(row.remainingNetWeight))}</td>${three(money.balance)}`
      + `</tr></tbody></table>`;
    // the loading entry first, then each of its containers with its number, as on the screen after +
    const line = (v: Cells, whole: boolean) => `<tr${whole ? ' class="w"' : ""}>${shown.map((k) => `<td${NUMERIC.includes(k) ? ' class="n"' : ""}>${whole || k === "entry" ? `<b>${esc(v[k][0] || "—")}</b>` : esc(v[k][0] || "—")}${v[k][1] ? v[k][1].split("\n").map((x) => `<small>${esc(x)}</small>`).join("") : ""}</td>`).join("")}</tr>`;
    const wide: Partial<Record<ColKey, number>> = { no: 4, entry: 13, goods: 12, qty: 11, amount: 12, paid: 12, left: 12, date: 9, port: 11, bl: 9, status: 8 }, total = shown.reduce((n, k) => n + (wide[k] ?? 10), 0);
    const cont = `<table class="t"><colgroup>${shown.map((k) => `<col style="width:${(((wide[k] ?? 10) / total) * 100).toFixed(2)}%">`).join("")}</colgroup><thead><tr>${shown.map((k) => `<th${NUMERIC.includes(k) ? ' class="n"' : ""}>${esc(head[k][0])}${head[k][1] ? `<small>${esc(head[k][1])}</small>` : ""}</th>`).join("")}</tr></thead><tbody>`
      + (entries.length ? entries.map((e) => line(e.whole, true) + e.rows.map((x) => line(x.v, false)).join("")).join("")
        : `<tr><td colspan="${shown.length}">${esc(tt("lrd.no_containers", "No container loading entries recorded yet."))}</td></tr>`) + `</tbody></table>`;
    const css = `*{box-sizing:border-box}html,body{margin:0;background:#fff;color:#0f172a;font-family:Inter,'Noto Naskh Arabic',Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html[lang="ur"] body{font-family:'Noto Nastaliq Urdu','Noto Naskh Arabic',Inter,serif}
@page{size:A4 landscape;margin:8mm}
.sheet{width:297mm;min-height:210mm;margin:0 auto;padding:8mm 9mm;font-size:9px;display:flex;flex-direction:column;gap:3mm;position:relative;overflow:hidden}
.hd{display:flex;align-items:center;gap:4mm;border-bottom:1.6px solid #c9a227;padding-bottom:2.5mm}
.hd img{width:18mm;height:18mm;border-radius:50%;object-fit:contain;background:#fff}.hd h1{margin:0;font-size:15px;font-weight:900}.hd p{margin:.6mm 0 0;font-size:8.5px;color:#475569}
.ttl{margin-inline-start:auto;text-align:end}.ttl h2{margin:0;display:inline-block;font-size:13px;font-weight:900;border:1.6px solid #c9a227;padding:1.2mm 3mm;border-radius:2mm;background:#fdf8ec;text-transform:uppercase}.ttl p{margin:1mm 0 0;font-size:8.5px;color:#334155}
.wm{position:absolute;left:50%;top:55%;width:100mm;height:100mm;transform:translate(-50%,-50%);opacity:.05;pointer-events:none}.wm img{width:100%;height:100%;object-fit:contain}
.k5{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:2mm}.bx{border:1.2px solid #0f172a}.bx h3{margin:0;background:#fdf8ec;color:#7a5a00;font-size:8px;font-weight:900;padding:1mm 1.8mm;border-bottom:1px solid #0f172a;text-transform:uppercase}
.bx div{display:flex;justify-content:space-between;gap:2mm;padding:.6mm 1.8mm;border-bottom:1px solid #e2e8f0;font-size:7.8px}.bx div:last-child{border:0}.bx b{text-align:end;word-break:break-word}
.t{width:100%;border-collapse:collapse;border:1.2px solid #0f172a;table-layout:fixed}.t th{background:#fdf8ec;color:#5b4300;font-size:7.4px;font-weight:900;text-align:start;padding:1mm 1.2mm;border:1px solid #0f172a;vertical-align:bottom}
.t th.g{text-align:center;text-transform:uppercase}.t td{font-size:8px;padding:1mm 1.2mm;border:1px solid #64748b;vertical-align:top;word-break:break-word}.t td small{display:block;font-size:7.2px;color:#64748b}.t .n{text-align:end}.t th small{display:block;font-size:6.8px;font-weight:600}.t .w td{background:#f3f6fb}
.sig{margin-top:auto;display:grid;grid-template-columns:repeat(3,1fr);gap:8mm;padding-top:8mm}.sig div{border-top:1px solid #c9a227;padding-top:1mm;text-align:center;font-weight:700}
.wrap{position:relative;z-index:1;display:flex;flex-direction:column;gap:3mm}
@media print{.sheet{width:auto;min-height:0;padding:0;margin:0}}`;
    return `<!doctype html><html lang="${esc(lang)}" dir="${dir}"><head><meta charset="utf-8"><title>${esc(row.poNo)}</title><style>${css}</style></head><body><div class="sheet">`
      + `<div class="wm"><img src="${esc(logo)}" alt=""></div>`
      + `<div class="hd"><img src="${esc(logo)}" alt=""><div><h1>${esc(name)}</h1><p>${esc(contact)}</p></div><div class="ttl"><h2>${esc(tt("lrd.print_title", "Loading record"))} — <bdi>${esc(row.poNo)}</bdi></h2><p>${esc(tt("lrd.loading_ref", "Loading ref"))} <b><bdi>${esc(row.loadingRef)}</bdi></b> · ${esc(tt("lrd.bill_date", "Bill date"))} <b><bdi>${esc(dmy(row.billDate))}</bdi></b></p></div></div>`
      + `<div class="wrap"><div class="k5">${boxes}</div>${goods}${cont}</div>`
      + `<div class="sig"><div>${esc(tt("acct.apv_prepared_by", "Prepared By"))}</div><div>${esc(tt("lp.checked_by", "Checked By"))}</div><div>${esc(tt("acctprof.approved", "Approved By"))}</div></div>`
      + `</div></body></html>`;
  }, [brand, lang, dir, tt, row, money, cards, shown, head, entries, hs, origin, goodsSub]);

  const natural = 1123;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(natural);
  const [height, setHeight] = useState(794);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const scale = Math.min(1, width / natural);
  const title = `${tt("lrd.print_title", "Loading record")} · ${row.poNo}`;
  return (
    <div className="fixed inset-0 z-[9500] overflow-auto bg-slate-700 px-3 py-4" data-testid="lrd-print-viewer">
      <div className="mx-auto mb-3 flex max-w-[297mm] flex-wrap items-center gap-2">
        <b className="me-auto break-words text-base text-white">{title}</b>
        <button type="button" onClick={onClose} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-400 bg-white px-4 text-sm font-extrabold text-slate-900"><X className="h-4 w-4" />{tt("common.close", "Close")}</button>
        <button type="button" data-testid="lrd-print-go" onClick={() => printStore.openPrint(html, title, { lang })}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-extrabold text-white hover:bg-blue-800"><Printer className="h-4 w-4" />{tt("common.print", "Print")}</button>
      </div>
      <div ref={box} className="mx-auto w-full" style={{ maxWidth: natural }}>
        <div style={{ height: height * scale, overflow: "hidden" }}>
          <iframe title={title} srcDoc={withPaperFonts(html)} style={{ width: natural, height, border: 0, background: "#fff", transform: `scale(${scale})`, transformOrigin: dir === "rtl" ? "top right" : "top left" }}
            onLoad={(e) => { const doc = e.currentTarget.contentDocument; if (doc) setHeight(Math.max(794, doc.documentElement.scrollHeight)); }} />
        </div>
      </div>
    </div>
  );
}
