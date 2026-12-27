/**
 * Warehouse window → goods movement detail as a full A4 document (owner 27-Dec-2026: "the print comes out small").
 * One page that fills the A4 width: movement header, every detail field in its own grid cell, the goods-in receipt(s) the goods
 * were taken from (FIFO by lot) and the history of the lot in this warehouse with the running balance. Full grid lines,
 * no truncation. Labels come from the central dictionary through `tr`; data (names, numbers, dates) is not translated.
 */
import { escapeHtml } from "@/lib/stock/warehouse-charges";

export type MovementDetailTr = (key: string, fallback: string) => string;

export interface MovementDetailPrintData {
  companyName: string;
  warehouseName: string;
  warehouseAccountNo: string;
  branchLine: string;
  movementLabel: string;
  isOut: boolean;
  fields: Array<[string, string]>;
  receipts: Array<{ entryRef: string; date: string; containerOrTruck: string; cameIn: number; takenQty: number; leftOfReceipt: number }>;
  history: Array<{ date: string; movement: string; document: string; inQty: number; outQty: number; balance: number; unit: string }>;
  unit: string;
}

const e = (v: unknown) => escapeHtml(String(v ?? ""));
const ltr = (v: string) => `<bdi dir="ltr">${e(v)}</bdi>`;
const q = (n: number) => (Number.isFinite(n) ? n : 0).toLocaleString("en-US", { maximumFractionDigits: 3 });

export function renderWarehouseMovementDetailHtml(d: MovementDetailPrintData, tr: MovementDetailTr, lang: string, dir: "ltr" | "rtl"): string {
  const title = d.isOut ? tr("wl_doc_out", "GOODS LOADING OUT — DETAIL") : tr("wl_doc_in", "GOODS IN — DETAIL");
  const fieldCells = d.fields.map(([k, v]) => `<div><small>${e(k)}</small><b>${ltr(v || "—")}</b></div>`).join("");
  const rec = d.receipts.length
    ? d.receipts.map((r, i) => `<tr><td>${i + 1}</td><td class="mono">${ltr(r.entryRef)}</td><td>${ltr(r.date)}</td><td class="mono">${ltr(r.containerOrTruck)}</td><td class="n">${ltr(q(r.cameIn))}</td><td class="n out">${ltr(q(r.takenQty))}</td><td class="n"><b>${ltr(q(r.leftOfReceipt))}</b></td></tr>`).join("")
    : `<tr><td colspan="7" class="empty">${e(tr("wh_no_linked_receipt", "No linked incoming receipt found on this movement."))}</td></tr>`;
  const hist = d.history.length
    ? d.history.map((h, i) => `<tr><td>${i + 1}</td><td>${ltr(h.date)}</td><td>${e(h.movement)}</td><td class="mono">${ltr(h.document)}</td><td class="n in">${h.inQty ? ltr(q(h.inQty)) : ""}</td><td class="n out">${h.outQty ? ltr(q(h.outQty)) : ""}</td><td class="n"><b>${ltr(`${q(h.balance)} ${h.unit}`)}</b></td></tr>`).join("")
    : `<tr><td colspan="7" class="empty">—</td></tr>`;
  return `<!doctype html><html lang="${e(lang)}" dir="${dir}"><head><meta charset="utf-8"><title>${e(title)} · ${e(d.warehouseName)}</title><style>
@page{size:A4 portrait;margin:10mm}
*{box-sizing:border-box}html,body{width:100%;margin:0;padding:0}
body{font-family:Inter,"Noto Naskh Arabic","Noto Nastaliq Urdu",Arial,sans-serif;color:#0f172a;font-size:13px;line-height:1.45;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.paper{display:grid;gap:12px;width:100%}
.ph{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;border-bottom:3px solid #0f766e;padding-bottom:10px}
.ph h1{margin:0;font-size:22px;color:#0f766e}.ph .sub{font-size:13px;color:#475569}.ph .r{text-align:end}.ph .tag{font-size:16px;font-weight:900}
.grid{display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #94a3b8}
.grid div{padding:8px 10px;border:1px solid #cbd5e1;min-width:0;overflow-wrap:anywhere}.grid small{display:block;color:#64748b;font-weight:800;font-size:11px}.grid b{font-size:14px}
h3{margin:6px 0 0;font-size:15px;color:#0f766e}
table{width:100%;border-collapse:collapse}thead{display:table-header-group}tr{page-break-inside:avoid}
th,td{border:1px solid #94a3b8;padding:6px 8px;text-align:start;vertical-align:top}
th{background:#ccfbf1;font-size:12px}td{font-size:12.5px}
.n{text-align:end;white-space:nowrap}.mono{font-family:monospace;color:#1d4ed8}.in{color:#047857;font-weight:800}.out{color:#b91c1c;font-weight:800}
.empty{text-align:center;color:#64748b;padding:12px}
.sign{display:grid;grid-template-columns:repeat(3,1fr);gap:24px;padding-top:40px;font-size:13px;color:#475569}.sign span{border-top:1px solid #64748b;text-align:center;padding-top:5px}
</style></head><body><div class="paper">
<div class="ph"><div><h1>${e(d.companyName)}</h1><div class="sub">${e(d.warehouseName)}${d.warehouseAccountNo ? ` · ${ltr(d.warehouseAccountNo)}` : ""}${d.branchLine ? ` · ${e(d.branchLine)}` : ""}</div></div>
<div class="r"><h1>${e(title)}</h1><div class="tag">${e(d.movementLabel)}</div></div></div>
<div class="grid">${fieldCells}</div>
${d.isOut ? `<h3>${e(tr("wl_taken_fifo", "Taken from goods-in receipt (first in, first out)"))}</h3>
<table><thead><tr><th>#</th><th>${e(tr("wl_receipt", "Receipt"))}</th><th>${e(tr("col_date", "Date"))}</th><th>${e(tr("wh_container_truck", "Container / truck"))}</th><th class="n">${e(tr("wl_came_in", "Came in"))}</th><th class="n">${e(tr("wl_taken", "Taken"))}</th><th class="n">${e(tr("wl_left", "Left of receipt"))}</th></tr></thead><tbody>${rec}</tbody></table>` : ""}
<h3>${e(tr("wl_lot_history", "History of this lot in this warehouse"))}</h3>
<table><thead><tr><th>#</th><th>${e(tr("col_date", "Date"))}</th><th>${e(tr("wl_movement", "Movement"))}</th><th>${e(tr("wh_document", "Document"))}</th><th class="n">${e(tr("wh_in", "In"))}</th><th class="n">${e(tr("wh_out", "Out"))}</th><th class="n">${e(tr("col_balance", "Balance"))}</th></tr></thead><tbody>${hist}</tbody></table>
<div class="sign"><span>${e(tr("sig_prepared", "Prepared by"))}</span><span>${e(tr("sig_checked", "Checked by"))}</span><span>${e(tr("sig_keeper", "Warehouse keeper"))}</span></div>
</div></body></html>`;
}

/* ------------------------------------------------------------------ lot IN / OUT entries (invoice / loading-sticker style) */

export interface LotQtyPrintData {
  companyName: string;
  warehouseName: string;
  warehouseAccountNo: string;
  lotRef: string;
  goods: string;
  isOut: boolean;
  cards: Array<[string, string]>;
  entries: Array<{ no: number; fields: Array<[string, string]> }>;
}

/** A4 document: 3 lot cards, then every entry of the lot (1, 2, 3 …) as its own boxed sticker with all its fields. */
export function renderWarehouseLotQtyHtml(d: LotQtyPrintData, tr: MovementDetailTr, lang: string, dir: "ltr" | "rtl"): string {
  const title = d.isOut ? tr("wl_doc_lot_out", "GOODS OUT (SALES) — LOT") : tr("wl_doc_lot_in", "GOODS IN — LOT");
  const cards = d.cards.map(([k, v]) => `<div><small>${e(k)}</small><b>${ltr(v)}</b></div>`).join("");
  const entries = d.entries.length
    ? d.entries.map((en) => `<section class="st"><h4>${e(tr("wl_entry", "Entry"))} ${en.no}</h4><div class="grid">${en.fields.map(([k, v]) => `<div><small>${e(k)}</small><b>${ltr(v || "—")}</b></div>`).join("")}</div></section>`).join("")
    : `<p class="empty">—</p>`;
  return `<!doctype html><html lang="${e(lang)}" dir="${dir}"><head><meta charset="utf-8"><title>${e(title)} ${e(d.lotRef)}</title><style>
@page{size:A4 portrait;margin:10mm}
*{box-sizing:border-box}html,body{width:100%;margin:0;padding:0}
body{font-family:Inter,"Noto Naskh Arabic","Noto Nastaliq Urdu",Arial,sans-serif;color:#0f172a;font-size:13px;line-height:1.45;print-color-adjust:exact;-webkit-print-color-adjust:exact}
.paper{display:grid;gap:12px;width:100%}
.ph{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;border-bottom:3px solid #0f766e;padding-bottom:10px}
.ph h1{margin:0;font-size:22px;color:#0f766e}.ph .sub{font-size:13px;color:#475569}.ph .r{text-align:end}.ph .tag{font-size:16px;font-weight:900;font-family:monospace}
.cards{display:grid;grid-template-columns:repeat(3,1fr);border:1px solid #94a3b8}.cards div{padding:10px 12px;border:1px solid #cbd5e1}.cards small{display:block;font-size:11px;font-weight:800;color:#64748b}.cards b{font-size:18px}
.st{border:2px solid #0f766e;border-radius:6px;page-break-inside:avoid}.st h4{margin:0;padding:6px 10px;background:#ccfbf1;color:#0f766e;font-size:14px}
.grid{display:grid;grid-template-columns:repeat(4,1fr)}.grid div{padding:7px 10px;border:1px solid #cbd5e1;min-width:0;overflow-wrap:anywhere}.grid small{display:block;color:#64748b;font-weight:800;font-size:11px}.grid b{font-size:13.5px}
.empty{text-align:center;color:#64748b}
</style></head><body><div class="paper">
<div class="ph"><div><h1>${e(d.companyName)}</h1><div class="sub">${e(d.warehouseName)}${d.warehouseAccountNo ? ` · ${ltr(d.warehouseAccountNo)}` : ""} · ${e(d.goods)}</div></div>
<div class="r"><h1>${e(title)}</h1><div class="tag">${ltr(d.lotRef)}</div></div></div>
<div class="cards">${cards}</div>
${entries}
</div></body></html>`;
}
