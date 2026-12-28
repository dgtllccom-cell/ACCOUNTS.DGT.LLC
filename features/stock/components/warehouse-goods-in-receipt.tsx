"use client";

import { printElement } from "@/lib/reports/print-dom-fragment";
import React, { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Printer, X } from "lucide-react";
import type { ReceiptTraceability } from "@/lib/stock/warehouse-charges";
import type { WarehouseDetailApiPayload } from "./warehouse-register-modals";

type Translate = (key: string, fallback: string) => string;
export type PrintFormat = "A4" | "A5" | "80mm";
export const WAREHOUSE_PRINT_FORMATS = ["A4", "A5", "80mm"] as const;
const DASH = "—";

// New receipt-only print labels; all existing register labels still come from the active ERP translator.
const RECEIPT_LABELS = {
  wh_received_weights: ["Received gross / net", "وصول شدہ مجموعی / خالص وزن", "الوزن الإجمالي / الصافي عند الاستلام", "وزن ناخالص / خالص دریافتی", "ترلاسه شوی ناخالص / خالص وزن"],
  wh_goods_lot: ["GOODS / LOT", "سامان / لاٹ", "البضاعة / الدفعة", "کالا / بچ", "توکي / لاټ"],
  wh_thermal_80mm: ["Thermal 80mm", "تھرمل 80 ملی میٹر", "حراري 80 مم", "حرارتی ۸۰ میلی‌متر", "حرارتي ۸۰ ملي‌متر"],
  wh_print_popup_blocked: ["Allow pop-ups to print this receipt.", "یہ رسید پرنٹ کرنے کے لیے پاپ اَپ ونڈوز کی اجازت دیں۔", "اسمح بالنوافذ المنبثقة لطباعة هذا الإيصال.", "برای چاپ این رسید پنجره‌های بازشو را مجاز کنید.", "د دې رسید د چاپ لپاره راڅرګندېدونکو کړکیو ته اجازه ورکړئ."],
  wh_still_in_warehouse: ["Still in warehouse", "ابھی گودام میں", "لا يزال في المستودع", "هنوز در انبار", "لا هم په ګودام کې"],
} as const;
const RECEIPT_LANGUAGES: readonly string[] = ["en", "ur", "ar", "fa", "ps"];


export function warehouseReceiptLabel(lang: string | undefined, key: keyof typeof RECEIPT_LABELS) {
  return RECEIPT_LABELS[key][Math.max(0, RECEIPT_LANGUAGES.indexOf(lang ?? "en"))];
}

const text = (value?: string | null) => value?.trim() ? value : DASH;
const quantity = (value?: number | null) =>
  value == null || !Number.isFinite(value)
    ? DASH : value.toLocaleString("en-US", { maximumFractionDigits: 3 });
const weight = (value?: number | null) =>
  value == null || !Number.isFinite(value)
    ? DASH : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const RECEIPT_CSS = `
.wr-receipt{--wr-border:#dce5e4;--wr-muted:#476163;--wr-ink:#153131;--wr-green:#0b5044;--wr-paper:#fff;--wr-break:#f5faf9;color:var(--wr-ink);background:var(--wr-paper);display:grid;gap:14px;min-width:0;font:12px/1.42 system-ui,-apple-system,Segoe UI,sans-serif}
.wr-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;flex-wrap:wrap;border-bottom:2px solid var(--wr-green);padding-bottom:9px}
.wr-head h2{font-size:19px;line-height:1.2;margin:2px 0;overflow-wrap:anywhere}.wr-meta{font-size:11px;color:var(--wr-muted);overflow-wrap:anywhere}
.wr-status{display:inline-block;border-radius:999px;padding:2px 7px;background:#d9f6e9;color:#075d43;font-weight:750;font-size:10px}
.wr-summary,.wr-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.wr-kpi,.wr-card,.wr-progress{border:1px solid var(--wr-border);border-radius:8px;padding:10px;min-width:0}
.wr-kpi{background:#eafaF3;color:#065b43}.wr-kpi:nth-child(2){background:#fff1f2;color:#8d2537}.wr-kpi:nth-child(3){background:#edf6ff;color:#234f87}
.wr-kpi strong{font-size:19px;overflow-wrap:anywhere}.wr-kpi span{font-size:10px}.wr-kpi b{display:block;font-size:10px;letter-spacing:.02em}
.wr-card h3,.wr-movements h3{font-size:10px;letter-spacing:.04em;color:var(--wr-green);font-weight:800;margin:0 0 6px}
.wr-card dl{margin:0}.wr-field{display:grid;grid-template-columns:minmax(0,.75fr) minmax(0,1.25fr);gap:6px;padding:3px 0;border-bottom:1px solid var(--wr-break);overflow-wrap:anywhere}
.wr-field dt{color:var(--wr-muted)}.wr-field dd{margin:0;text-align:end;font-weight:650}
.wr-table-wrap{overflow:auto;border:1px solid var(--wr-border);border-radius:8px}
.wr-table{width:100%;border-collapse:collapse;min-width:650px;font:inherit}
.wr-table th,.wr-table td{padding:7px 6px;vertical-align:top;text-align:start}
.wr-table th{font-size:9px;background:var(--wr-green);color:white;letter-spacing:.02em}
.wr-table tbody tr{border-bottom:1px solid var(--wr-border)}.wr-table tbody tr:first-child{background:var(--wr-break)}
.wr-table .wr-number{text-align:right;white-space:nowrap;font:700 11px/1.42 ui-monospace,monospace;font-variant-numeric:tabular-nums}
.wr-table td.wr-empty{text-align:center;color:var(--wr-muted);font-style:italic}
.wr-entry-link{text-align:inherit;background:none;border:0;padding:0;color:#075985;font:inherit;text-decoration:underline;cursor:pointer}
.wr-progress-track{border-radius:999px;background:#bcead8;height:7px;overflow:hidden}.wr-progress-track>span{display:block;height:100%;background:#bd5f28}
.wr-progress-text{display:flex;justify-content:space-between;flex-wrap:wrap;gap:5px;margin-top:4px;color:var(--wr-muted)}
.wr-signatures{display:none;gap:20px;margin-top:18px}.wr-signatures span{border-top:1px solid var(--wr-muted);text-align:center;padding-top:4px}
.wr-thermal-entry{display:none}
.dark .wr-receipt{--wr-paper:#0f172a;--wr-ink:#edf5f3;--wr-muted:#bad2cb;--wr-green:#55c4a7;--wr-break:#162435;--wr-border:#334155}
.dark .wr-table th{color:#082f28}.dark .wr-entry-link{color:#7dd3fc}
@media screen and (max-width:780px){.wr-cards{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media screen and (max-width:530px){.wr-summary,.wr-cards{grid-template-columns:1fr}}
`;

const PRINT_CSS = `
html,body{margin:0;padding:0}.wr-receipt{gap:10px;margin:0;font-size:10px;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.wr-receipt .wr-head,.wr-receipt .wr-summary,.wr-receipt .wr-card,.wr-receipt .wr-signatures{break-inside:avoid}
.wr-signatures{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));font-size:10px}
.wr-table-wrap{overflow:visible}.wr-table{min-width:0;table-layout:fixed}.wr-table th,.wr-table td{padding:4px 3px;overflow-wrap:anywhere}
.wr-table th:nth-child(6),.wr-table th:nth-child(7),.wr-table th:nth-child(8){width:8%}.wr-table .wr-number{white-space:normal;font-size:9px}
.wr-table tr{break-inside:avoid}.wr-table thead{display:table-header-group}.wr-entry-link{color:inherit;text-decoration:none}
.wr-table th{background:#145748}
[data-print-format="A5"] .wr-cards{grid-template-columns:repeat(2,minmax(0,1fr))}
[data-print-format="A5"] .wr-card:last-child{grid-column:1/-1}
[data-print-format="A5"] .wr-kpi strong{font-size:14px}
[data-print-format="A5"] .wr-receipt{gap:7px;font-size:9px}
[data-print-format="A5"] .wr-card,[data-print-format="A5"] .wr-kpi{padding:7px}
[data-print-format="A5"] .wr-field{padding:2px 0}
[data-print-format="A5"] .wr-table th,[data-print-format="A5"] .wr-table td{font-size:8px;line-height:1.3}
[data-print-format="A5"] .wr-signatures{margin-top:12px}
[data-print-format="80mm"]{width:74mm;margin:0 auto}
[data-print-format="80mm"] .wr-receipt{--wr-ink:#000;--wr-muted:#000;--wr-green:#000;--wr-paper:#fff;--wr-break:#ddd;--wr-border:#000;font:9px/1.35 ui-monospace,monospace;gap:5px}
[data-print-format="80mm"] .wr-head{display:grid;justify-content:center;text-align:center;border-bottom:1px solid #000;padding-bottom:5px}
[data-print-format="80mm"] .wr-head h2{font-size:13px}
[data-print-format="80mm"] .wr-meta,[data-print-format="80mm"] .wr-status{font-size:9px;background:#fff;color:#000}
[data-print-format="80mm"] .wr-summary,[data-print-format="80mm"] .wr-cards{grid-template-columns:1fr;gap:0}
[data-print-format="80mm"] .wr-summary{order:2;border-block:1px dashed #000}
[data-print-format="80mm"] .wr-movements{order:3}
[data-print-format="80mm"] .wr-progress{order:4}
[data-print-format="80mm"] .wr-signatures{order:5;gap:5px;margin-top:12px;font-size:8px}
[data-print-format="80mm"] .wr-kpi,[data-print-format="80mm"] .wr-card,[data-print-format="80mm"] .wr-progress{color:#000;background:none;border:0;border-radius:0;padding:4px 0}
[data-print-format="80mm"] .wr-kpi{display:flex;justify-content:space-between;align-items:baseline;gap:5px}
[data-print-format="80mm"] .wr-kpi strong{font-size:12px}
[data-print-format="80mm"] .wr-card{border-bottom:1px dashed #000}
[data-print-format="80mm"] .wr-field{border:0}
[data-print-format="80mm"] .wr-table-wrap,[data-print-format="80mm"] .wr-progress-track{display:none}
[data-print-format="80mm"] .wr-thermal-entry{display:block;padding:5px 0;border-top:1px dashed #000;overflow-wrap:anywhere;break-inside:avoid}
[data-print-format="80mm"] .wr-thermal-entry p{margin:1px 0}
[data-print-format="80mm"] .wr-thermal-numbers{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));text-align:right;gap:4px}
`;

/** Render only the receipt in its own print context. Stored record values enter via cloned React text nodes. */
export function openGoodsInReceiptPrint(source: HTMLElement, format: PrintFormat, dir: "ltr" | "rtl", title: string): boolean {
  // A4 opens in the shared window (print, PDF, Excel, Word); A5 and the 80 mm roll have a paper of their own
  if (format === "A4") return printElement(source, title, { dir, css: RECEIPT_CSS + PRINT_CSS });
  const popup = window.open("", "_blank", "width=850,height=760");
  if (!popup) return false;
  const doc = popup.document;
  // Break the opener relationship without using the noopener feature (it prevents receiving the window handle).
  popup.opener = null;
  doc.documentElement.dir = dir;
  doc.title = title;
  doc.body.dataset.printFormat = format;
  const stylesheet = doc.createElement("style");
  const page = doc.createElement("style");
  stylesheet.textContent = RECEIPT_CSS + PRINT_CSS;
  const setPageSize = (size: string, margin: number) => {
    page.textContent = `@page { size: ${size}; margin: ${margin}mm; }`;
  };
  setPageSize(format === "80mm" ? "80mm 297mm" : `${format} portrait`, format === "A5" ? 7 : 3);
  doc.head.append(stylesheet, page);
  const copy = doc.importNode(source, true);
  // Printed tables don't contain clickable controls or autocomplete, just the same saved document text.
  copy.querySelectorAll("button").forEach((node) => {
    const replacement = doc.createElement("span");
    replacement.textContent = node.textContent;
    node.replaceWith(replacement);
  });
  doc.body.replaceChildren(copy);
  if (format === "80mm") {
    // 80 mm roll width; size each generated PDF page for the laid-out receipt, then paginate long rolls.
    const heightMm = Math.min(500, Math.max(70, Math.ceil((copy.scrollHeight * 25.4) / 96) + 8));
    setPageSize(`80mm ${heightMm}mm`, 3);
  }
  popup.focus();
  popup.setTimeout(() => { if (!popup.closed) popup.print(); }, 180);
  return true;
}

type Movement = WarehouseDetailApiPayload["movements"][number];

function ReceiptCard({ title, entries }: { title: string; entries: Array<[string, string]> }) {
  return <section className="wr-card">
    <h3>{title}</h3>
    <dl>{entries.map(([label, value]) => <div className="wr-field" key={label}>
      <dt>{label}</dt><dd><bdi>{value}</bdi></dd>
    </div>)}</dl>
  </section>;
}

export function WarehouseGoodsInReceipt({ warehouse, receipt, movement, dir, lang, tr, onSelectLoading, onClose, openPrintMenu }: {
  warehouse: WarehouseDetailApiPayload["warehouse"];
  receipt?: ReceiptTraceability;
  movement?: Movement;
  dir: "ltr" | "rtl";
  tr: Translate;
  lang?: string;
  onSelectLoading: (id: string) => void;
  onClose: () => void;
  openPrintMenu?: boolean;
}) {
  const label = (key: keyof typeof RECEIPT_LABELS) => warehouseReceiptLabel(lang, key);
  const heading = useId();
  const menuId = useId();
  const paper = useRef<HTMLElement>(null);
  const firstPrint = useRef<HTMLButtonElement>(null);
  const printTrigger = useRef<HTMLButtonElement>(null);
  const [showPrint, setShowPrint] = useState(Boolean(openPrintMenu));
  const [printBlocked, setPrintBlocked] = useState(false);
  useEffect(() => {
    if (showPrint) firstPrint.current?.focus();
  }, [showPrint]);
  const cameIn = receipt?.cameIn ?? (movement?.qty_direction === "in" ||
    (movement?.qty_direction === undefined && movement?.movement_type === "STOCK_IN") ? movement?.quantity : undefined);
  const wentOut = receipt?.wentOut;
  const balance = receipt?.balance;
  const recordedWeight = movement?.gross_kg != null || movement?.net_kg != null
    ? `${weight(movement.gross_kg)} / ${weight(movement.net_kg)} kg` : DASH;
  // Lane weights describe the incoming entry, not an outgoing allocation. Never prorate.
  const weightBalance = wentOut === 0 && balance === cameIn && balance != null ? recordedWeight : DASH;
  const remaining = balance === 0 ? "NIL" : quantity(balance);
  const allocations = receipt?.allocations ?? [];
  const date = text(movement?.movement_date ? String(movement.movement_date).slice(0, 16).replace("T", " ") : receipt?.date);
  const truck = text(receipt?.containerOrTruck || movement?.container_or_truck);
  const documentNo = text(movement?.purchase_bill_no || receipt?.entryRef || movement?.reference_no);
  const registerRef = text(receipt?.entryRef || movement?.reference_no || movement?.purchase_bill_no);
  const status = tr("st_received", "RECEIVED");
  const branch = text(warehouse.city_branch_name || warehouse.main_branch_name);
  const unit = movement?.unit || "";
  const withUnit = (v: number | undefined, allowNil = false) => allowNil && v === 0 ? "NIL" : [quantity(v), quantity(v) === DASH ? "" : unit].filter(Boolean).join(" ");
  const cameLabel = tr("wh_came_in", "CAME IN");
  const wentLabel = tr("wh_went_out", "WENT OUT");
  const balanceLabel = tr("wh_balance_receipt", "BALANCE OF THIS RECEIPT");
  const inLabel = tr("wh_in", "IN");
  const outLabel = tr("wh_out", "OUT");
  const leftLabel = tr("wh_left_receipt", "LEFT OF THIS RECEIPT");
  const noAllocations = receipt ? tr("wh_nothing_out", "Nothing has gone out of this receipt yet.") : DASH;

  const print = (format: PrintFormat) => {
    if (paper.current) setPrintBlocked(!openGoodsInReceiptPrint(paper.current, format, dir, `${tr("wh_goods_receipt", "GOODS RECEIPT")} - ${warehouse.warehouse_name}`));
    setShowPrint(false);
    printTrigger.current?.focus();
  };

  return <div dir={dir} className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 sm:p-4" onClick={onClose}>
    <div role="dialog" aria-modal="true" aria-labelledby={heading} data-testid="wh-movement-detail-modal"
      className="flex h-full w-full min-w-0 flex-col overflow-hidden bg-white shadow-2xl sm:h-auto sm:max-h-[90dvh] sm:max-w-5xl sm:rounded-2xl sm:border sm:border-slate-200 dark:bg-slate-900 dark:sm:border-slate-700"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (showPrint) {
            setShowPrint(false);
            printTrigger.current?.focus();
          } else onClose();
        }
      }}>
      <style>{RECEIPT_CSS}</style>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-slate-800/70">
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{warehouse.warehouse_name} · {tr("wh_receipt_detail", "Receipt detail")}</p>
        <div className="flex items-center gap-2">
          <div className="relative">
            <button ref={printTrigger} type="button" aria-controls={menuId} aria-expanded={showPrint} onClick={() => setShowPrint(!showPrint)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-bold dark:border-slate-700">
              <Printer className="size-4" aria-hidden />{tr("btn_print", "Print")} <ChevronDown className="size-3" aria-hidden />
            </button>
            {showPrint && <div id={menuId} className="absolute end-0 top-full z-10 mt-1 min-w-36 rounded-lg border border-slate-300 bg-white p-1 shadow-lg dark:border-slate-700 dark:bg-slate-900">
              {WAREHOUSE_PRINT_FORMATS.map((format, index) => <button key={format} ref={index === 0 ? firstPrint : undefined} type="button" onClick={() => print(format)}
                className="block min-h-11 w-full rounded px-3 text-start text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700">
                {format === "80mm" ? label("wh_thermal_80mm") : format}
              </button>)}
            </div>}
          </div>
          <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-bold dark:border-slate-700">
            <X className="size-4" aria-hidden />{tr("btn_close", "Close")}
          </button>
        </div>
      </div>
      {printBlocked && <p role="alert" className="px-4 pt-2 text-xs font-semibold text-rose-800 dark:text-rose-200">{label("wh_print_popup_blocked")}</p>}
      <div className="overflow-y-auto px-4 py-3 sm:px-5">
        <article ref={paper} className="wr-receipt">
          <header className="wr-head">
            <div>
              <div className="wr-meta">{warehouse.warehouse_name} · <bdi>{branch}</bdi> · <bdi>{text(warehouse.country_name)}</bdi></div>
              <h2 id={heading}>{tr("wh_goods_in", "GOODS IN")} · <bdi>{date}</bdi></h2>
              <div className="wr-meta"><bdi>{truck}</bdi> · <bdi>{registerRef}</bdi></div>
            </div>
            <span className="wr-status">{status}</span>
          </header>
          <div className="wr-summary">
            <div className="wr-kpi"><b>{cameLabel}</b><strong><bdi>{withUnit(cameIn)}</bdi></strong></div>
            <div className="wr-kpi"><b>{wentLabel}</b><strong><bdi>{withUnit(wentOut)}</bdi></strong></div>
            <div className="wr-kpi"><b>{balanceLabel}</b><strong><bdi>{withUnit(balance, true)}</bdi></strong></div>
          </div>
          <div className="wr-cards">
            <ReceiptCard title={`1 · ${tr("wh_card_account", "WAREHOUSE ACCOUNT")}`} entries={[
              [tr("lbl_account_no", "Account no."), text(warehouse.account_no)],
              [tr("wh_account_name", "Account name"), text(warehouse.account_name || warehouse.warehouse_name)],
              [tr("wh_created_branch", "Created in branch"), branch],
              [tr("f_country", "Country"), text(warehouse.country_name)],
              [tr("col_type", "Account type"), text(warehouse.warehouse_type)],
              [tr("col_status", "Status"), text(warehouse.status)],
            ]} />
            <ReceiptCard title={`2 · ${tr("wh_receipt_detail", "Receipt detail")}`} entries={[
              [tr("col_date", "DATE · TIME"), date],
              [tr("col_movement", "MOVEMENT"), tr("wh_goods_in", "GOODS IN")],
              [tr("wh_doc_entry", "DOCUMENT / ENTRY"), documentNo],
              [tr("wh_container_truck", "CONTAINER / TRUCK"), truck],
              [tr("wh_party", "PARTY"), text(movement?.party_name)],
              [label("wh_received_weights"), recordedWeight],
            ]} />
            <ReceiptCard title={`3 · ${label("wh_goods_lot")}`} entries={[
              [tr("col_goods_name", "GOODS NAME"), text(receipt?.goodsName || movement?.goods_name)],
              [tr("col_lot_name", "Lot"), text(movement?.lot_no)],
              [tr("wh_total_in", "Total received (in)"), quantity(cameIn)],
              [tr("wh_total_out", "Total gone out (loaded)"), quantity(wentOut)],
              [tr("wh_balance", "Balance in warehouse"), remaining],
              [tr("wh_gross_net_bal", "Gross / Net balance"), weightBalance],
            ]} />
          </div>
          <section className="wr-movements">
            <h3>{tr("wh_when_went_out", "WHEN IT WENT OUT")} ({allocations.length} {tr("lbl_loadings", "loadings")})</h3>
            <div className="wr-table-wrap">
              <table className="wr-table">
                <thead><tr>
                  <th scope="col">{tr("col_date", "DATE · TIME")}</th>
                  <th scope="col">{tr("wh_went_out_in", "WENT OUT IN")}</th>
                  <th scope="col">{tr("wh_sold_to", "SOLD TO")}</th>
                  <th scope="col">{tr("wh_document", "DOCUMENT")}</th>
                  <th scope="col">{tr("col_status", "STATUS")}</th>
                  <th scope="col" className="wr-number">{inLabel}</th>
                  <th scope="col" className="wr-number">{outLabel}</th>
                  <th scope="col" className="wr-number">{leftLabel}</th>
                </tr></thead>
                <tbody>
                  <tr>
                    <td><bdi>{date}</bdi></td><td><bdi>{truck}</bdi></td>
                    <td>{tr("wh_received_supplier", "Received from supplier")}</td>
                    <td><bdi>{registerRef}</bdi></td><td><span className="wr-status">{status}</span></td>
                    <td className="wr-number"><bdi>{quantity(cameIn)}</bdi></td>
                    <td className="wr-number">{DASH}</td>
                    <td className="wr-number"><bdi>{receipt ? quantity(cameIn) : DASH}</bdi></td>
                  </tr>
                  {allocations.map((a, index) => <tr key={`${a.loadingId}-${index}`}>
                    <td><bdi>{text(a.date)}</bdi></td><td><bdi>{text(a.wentOutIn)}</bdi></td><td><bdi>{text(a.soldTo)}</bdi></td>
                    <td><button type="button" className="wr-entry-link" onClick={() => onSelectLoading(a.loadingId)}><bdi>{text(a.document)}</bdi></button></td>
                    <td><bdi>{text(a.status)}</bdi></td><td className="wr-number">{DASH}</td>
                    <td className="wr-number"><bdi>− {quantity(a.qtyOut)}</bdi></td>
                    <td className="wr-number"><bdi>{quantity(a.leftAfter)}</bdi></td>
                  </tr>)}
                  {allocations.length === 0 && <tr><td className="wr-empty" colSpan={8}>{noAllocations}</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="wr-thermal-entry">
              <p><bdi>{date}</bdi> · {tr("wh_received_supplier", "Received from supplier")}</p>
              <div className="wr-thermal-numbers"><span>{inLabel} <bdi>{quantity(cameIn)}</bdi></span><span>{outLabel} {DASH}</span><span>{leftLabel} <bdi>{receipt ? quantity(cameIn) : DASH}</bdi></span></div>
              {allocations.length === 0 && <p>{noAllocations}</p>}
            </div>
            {allocations.map((a, index) => <div className="wr-thermal-entry" key={`${a.loadingId}-${index}`}>
              <p><bdi>{text(a.date)}</bdi> · <bdi>{text(a.wentOutIn)}</bdi></p>
              <p><bdi>{text(a.soldTo)}</bdi> · <bdi>{text(a.document)}</bdi> · <bdi>{text(a.status)}</bdi></p>
              <div className="wr-thermal-numbers"><span>{inLabel} {DASH}</span><span>{outLabel} <bdi>{quantity(a.qtyOut)}</bdi></span><span>{leftLabel} <bdi>{quantity(a.leftAfter)}</bdi></span></div>
            </div>)}
          </section>
          <div className="wr-progress">
            <div className="wr-progress-track" aria-hidden="true"><span style={{ width: `${cameIn != null && cameIn > 0 && wentOut != null ? Math.max(0, Math.min(100, (wentOut / cameIn) * 100)) : 0}%` }} /></div>
            <div className="wr-progress-text"><span>{tr("wh_out", "Out")} <bdi>{quantity(wentOut)}</bdi></span><span>{label("wh_still_in_warehouse")} <bdi>{remaining}</bdi></span></div>
          </div>
          <footer className="wr-signatures">
            <span>{tr("sig_prepared", "Prepared by")}</span><span>{tr("sig_checked", "Checked by")}</span><span>{tr("sig_keeper", "Warehouse keeper")}</span>
          </footer>
        </article>
      </div>
    </div>
  </div>;
}
