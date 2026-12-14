/**
 * DGT Studio template — the owner's full Invoice Template Studio design (Dec 2026), built to match it page for page:
 * logo and company block with the blue and green swoosh in the corner, a full-width brand title bar, one bordered box
 * with the parties on the left and the references on the right, a tinted loading strip, the goods table with a bold
 * total row, the totals box, the amount in words, a note, the declaration with QR, stamp and signature, and the
 * brand footer bar with the page number. It reads the same prepared data as every template, so it prints every
 * document type in all five languages with the page direction of the selected language. A contract keeps its
 * two-sheet split (parties and terms first, goods and signatures second).
 */

import { localLineAmount } from "@/lib/reports/trade-documents/line-money";
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";
import type { InvoiceTemplateFlags } from "./types";
import { esc, num, prepareInvoiceData, invoiceQrSvg, documentShell } from "./shared";

const BRAND = "#0b3fa8";
const GREEN = "#3bb54a";

export function renderStudioInvoice(input: TradeDocumentInput, flags: InvoiceTemplateFlags): string {
  const d = prepareInvoiceData(input, flags);
  const lang = (input.lang || "en") as SupportedLanguage;
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const orientation = input.orientation || "portrait";
  const totals = input.totals || {};

  const initials = d.brandName.split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]).join("").toUpperCase();
  const [docNoRow, docDateRow, ...otherMeta] = d.metaRows;

  const kv = (rows: { label: string; value: string }[]) => rows.map((r) => `<div class="kv"><span class="k">${esc(r.label)}</span><span class="c">:</span><span class="v">${esc(r.value)}</span></div>`).join("");
  const party = (p: typeof d.seller) => p ? `<div class="party"><div class="pt">${esc(p.title)}</div><div class="pn">${esc(p.name)}</div>${p.rows.map((r) => `<div class="pl">${r.label ? `${esc(r.label)}: ` : ""}${esc(r.value)}</div>`).join("")}</div>` : "";

  const header = flags.showHeaderFooter ? `
    <div class="swoosh" aria-hidden="true"></div>
    <div class="head">
      ${flags.showLogo ? `<div class="logo">${d.logoUrl ? `<img src="${esc(d.logoUrl)}" alt="" />` : `<span>${esc(initials)}</span>`}</div>` : ""}
      <div class="co"><div class="co-name">${esc(d.brandName)}</div><div class="co-lines">${d.brandLines.map(esc).join("<br />")}</div></div>
    </div>
    <div class="title">${esc(d.docTitle)}</div>` : `<div class="title">${esc(d.docTitle)}</div>`;

  const refs = [...(docNoRow ? [docNoRow] : []), ...(docDateRow && docDateRow.value ? [docDateRow] : []), ...otherMeta, ...d.deliveryRows];
  const topBox = `<div class="topbox"><div class="tl">${party(d.seller)}${party(d.buyer)}${party(d.notify)}</div><div class="tr">${kv(refs)}</div></div>`;
  const loadBox = d.transportRows.length ? `<div class="loadbox"><div class="lt">${esc(tt("tdoc.sec_transport", "Shipment Details"))}</div><div class="lg">${kv(d.transportRows)}</div></div>` : "";

  // Exchange rate and final amount (in the local currency) per line — only from the bill's own frozen rate, never invented.
  const rate = Number(input.exchangeRate);
  const local = input.functionalCurrency && String(input.functionalCurrency).toUpperCase() !== String(input.currency || "").toUpperCase() ? String(input.functionalCurrency).toUpperCase() : "";
  const ai = d.goodsColumns.findIndex((c) => c.key === "amount");
  if (d.showPrices && local && rate > 0 && ai >= 0 && input.goods.length === d.goodsRows.length) {
    const fmt = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    d.goodsColumns = [...d.goodsColumns, { key: "fx", label: tt("tdoc.col_exchange_rate", "Exchange Rate"), align: "r" }, { key: "final", label: `${tt("tdoc.col_final_amount", "Final Amount")} (${local})`, align: "r" }];
    let sum = 0;
    d.goodsRows = d.goodsRows.map((row, i) => { const f = localLineAmount(input.goods[i], rate, Boolean(input.exchangeRateDivides)) || 0; sum += f; return [...row, rate.toFixed(4), fmt(f)]; });
    d.totalsRowCells = [...d.totalsRowCells, "", fmt(sum)];
  }

  const goodsHead = d.goodsColumns.map((c) => `<th class="a-${c.align}">${esc(c.label)}</th>`).join("");
  const goodsBody = d.goodsRows.length
    ? d.goodsRows.map((row, ri) => `<tr><td class="a-c">${ri + 1}</td>${row.map((v, i) => `<td class="a-${d.goodsColumns[i].align}">${i === 0 ? `<b>${esc(v)}</b>` : esc(v)}</td>`).join("")}</tr>`).join("")
    : `<tr><td colspan="${d.goodsColumns.length + 1}" class="a-c empty">${esc(tt("tdoc.no_goods", "No goods lines on this transaction."))}</td></tr>`;
  const goods = `<table class="goods"><thead><tr><th class="a-c">${esc(tt("tdoc.col_sr", "S/N"))}</th>${goodsHead}</tr></thead><tbody>${goodsBody}</tbody>
    <tfoot><tr class="total"><td></td>${d.totalsRowCells.map((v, i) => `<td class="a-${d.goodsColumns[i].align}">${esc(v)}</td>`).join("")}</tr></tfoot></table>`;

  const tile = (label: string, value: string) => value ? `<div class="tile"><span>${esc(label)}</span><b>${esc(value)}</b></div>` : "";
  const packing = d.isPacking ? `<div class="tiles">${tile(tt("tdoc.col_packages", "Packages"), num(totals.totalPackages))}${tile(tt("tdoc.col_qty", "Quantity"), num(totals.totalQuantity))}${tile(tt("tdoc.col_net_wt", "Net Wt (KG)"), num(totals.totalNetWeight))}${tile(tt("tdoc.col_gross_wt", "Gross Wt (KG)"), num(totals.totalGrossWeight))}</div>` : "";

  const money = d.showPrices ? `<div class="totbox">${d.financialRows.map((r) => `<div class="tr2"><span>${esc(r.label)}</span><b>${esc(r.value)}</b></div>`).join("")}<div class="tr2 grand"><span>${esc(d.grandTotalLabel)}</span><b>${esc(d.grandTotalValue)}</b></div></div>
    ${d.amountInWords ? `<div class="words">${esc(d.amountInWords)}</div>` : ""}` : "";
  const note = d.notes ? `<div class="note"><b>${esc(tt("tdoc.notes", "Notes / Remarks"))} :</b> ${esc(d.notes)}</div>` : "";
  const bank = d.showBank && d.bankRows.length ? `<div class="note"><b>${esc(tt("tdoc.sec_bank", "Payment / Bank Details"))} :</b> ${d.bankRows.map((r) => `${esc(r.label)}: ${esc(r.value)}`).join(" · ")}</div>` : "";

  const sign = flags.showSignature ? `<div class="sign">
      <div class="qrw">${flags.showQr && d.publicUrl ? `${invoiceQrSvg(d.publicUrl, 58)}<small>${esc(d.qrLabel)}</small>` : ""}</div>
      <div class="decl"><b>${esc(tt("tdoc.declaration", "Declaration"))} :</b><br />${esc(tt("tdoc.declaration_text", "We declare that this document shows the actual particulars of the goods described and that all particulars are true and correct."))}</div>
      <div class="seal"><span>${esc(initials)}</span><small>${esc(tt("invtpl.stamp_here", "Stamp & Seal"))}</small></div>
      <div class="sig"><div class="line"></div>${esc(d.signRight)}</div>
    </div>` : "";

  const footer = (n: number, total: number) => flags.showHeaderFooter ? `<div class="pfoot"><span>${esc(tt("tdoc.system_generated", "This is a Computer Generated Document"))} · ${esc(d.docNo)}</span><span>${esc(d.pageLabel)} ${n} ${esc(d.ofLabel)} ${total}</span></div>` : "";

  const style = `
    body { background: #eef1f5; color: #0b1220; font-family: 'Inter', 'Noto Naskh Arabic', Arial, sans-serif; font-size: 8.4pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .wrap { padding: 18px; display: flex; justify-content: center; }
    .page { position: relative; overflow: hidden; width: ${orientation === "landscape" ? "297mm" : "210mm"}; min-height: ${orientation === "landscape" ? "210mm" : "297mm"}; background: #fff; border-radius: 10px; box-shadow: 0 10px 28px rgba(15,23,42,.14); padding: 11mm 11mm 18mm; display: flex; flex-direction: column; gap: 9px; --b: var(--erp-invoice-accent, ${BRAND}); }
    .swoosh { position: absolute; top: 0; inset-inline-end: 0; width: 68mm; height: 25mm; background: linear-gradient(205deg, var(--b) 0 56%, ${GREEN} 56% 68%, transparent 68%); border-bottom-left-radius: 100% 90%; }
    [dir="rtl"] .swoosh { transform: scaleX(-1); }
    .head { position: relative; display: flex; align-items: center; gap: 12px; z-index: 1; }
    .logo { width: 17mm; height: 14mm; display: flex; align-items: center; justify-content: center; font-weight: 900; font-style: italic; font-size: 17pt; color: var(--b); letter-spacing: -1px; }
    .logo img { max-width: 17mm; max-height: 14mm; object-fit: contain; }
    .co { border-inline-start: 1.5px solid #0b1220; padding-inline-start: 9px; }
    .co-name { font-weight: 800; font-size: 11.5pt; }
    .co-lines { font-size: 7.2pt; color: #3d4756; line-height: 1.45; }
    .title { margin-top: 6px; background: var(--b); color: #fff; text-align: center; font-weight: 800; font-size: 17pt; letter-spacing: .5px; text-transform: uppercase; padding: 6px 0; border-radius: 4px; }
    .topbox { display: grid; grid-template-columns: 1fr 1fr; border: 1px solid #aeb8c7; }
    .tl { padding: 8px 10px; border-inline-end: 1px solid #aeb8c7; display: flex; flex-direction: column; gap: 6px; }
    .tr { padding: 8px 10px; display: flex; flex-direction: column; gap: 2px; }
    .pt { font-weight: 800; }
    .pn { font-weight: 600; }
    .pl { font-size: 7.8pt; color: #28324a; line-height: 1.45; }
    .kv { display: grid; grid-template-columns: 38% 8px 1fr; gap: 3px; font-size: 7.8pt; }
    .kv .k { font-weight: 700; } .kv .v { font-weight: 500; overflow-wrap: anywhere; }
    .loadbox { background: #e8f0fb; border: 1px solid #c3d2ea; border-radius: 6px; padding: 7px 10px; }
    .loadbox .lt { font-weight: 800; color: var(--b); margin-bottom: 4px; }
    .loadbox .lg { display: grid; grid-template-columns: 1fr 1fr; column-gap: 14px; row-gap: 1px; }
    table.goods { width: 100%; border-collapse: collapse; }
    table.goods th { background: var(--b); color: #fff; font-size: 7pt; font-weight: 700; padding: 6px 4px; border: 1px solid #fff2; }
    table.goods td { padding: 6px 4px; font-size: 7.8pt; border: 1px solid #c9d2df; vertical-align: top; overflow-wrap: anywhere; }
    table.goods tr.total td { font-weight: 800; background: #f1f4f9; border-top: 2px solid var(--b); }
    table.goods .empty { padding: 14px; color: #5a6575; }
    .a-l { text-align: start; } .a-r { text-align: end; } .a-c { text-align: center; }
    .tiles { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    .tile { background: #e8f0fb; border-radius: 6px; padding: 7px 9px; display: flex; flex-direction: column; font-size: 7pt; } .tile b { font-size: 12pt; }
    .totbox { align-self: flex-end; width: 78mm; border: 1px solid #aeb8c7; }
    .tr2 { display: flex; justify-content: space-between; gap: 8px; padding: 5px 9px; border-bottom: 1px solid #dde3ec; font-size: 8pt; }
    .tr2.grand { background: var(--b); color: #fff; font-size: 9.5pt; border: 0; }
    .words, .note { border: 1px solid #aeb8c7; border-radius: 4px; padding: 7px 10px; font-size: 7.9pt; line-height: 1.5; }
    .sign { margin-top: 4px; display: grid; grid-template-columns: 62px 1fr 74px 120px; align-items: end; gap: 12px; font-size: 7pt; }
    .qrw { display: flex; flex-direction: column; align-items: center; } .qrw small { font-size: 5.8pt; }
    .seal { width: 68px; height: 68px; border: 2px solid var(--b); border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--b); font-weight: 900; font-size: 11pt; } .seal small { font-size: 4.8pt; font-weight: 600; }
    .sig { text-align: center; } .sig .line { border-top: 1px solid #0b1220; margin-bottom: 3px; }
    .pfoot { position: absolute; inset-inline: 0; bottom: 0; background: var(--b); color: #fff; display: flex; justify-content: space-between; padding: 7px 11mm; font-size: 7.4pt; font-weight: 600; }
    .pfoot::before { content: ''; position: absolute; inset-inline-start: 0; bottom: 0; width: 20mm; height: 7mm; background: ${GREEN}; border-top-right-radius: 100% 100%; opacity: .9; }
    .pfoot span { position: relative; }
    .page > * { flex: none; }
    table.goods { height: auto; }
    table.goods tbody tr { height: auto; }
    tr { page-break-inside: avoid; }
  `;

  const p1 = `<div class="page">${header}${topBox}${loadBox}${d.isContract ? "" : goods + packing + money + note + bank + sign}${d.isContract ? bank : ""}${footer(1, d.isContract ? 2 : 1)}</div>`;
  const p2 = d.isContract ? `<div class="page page-2">${header}${goods}${packing}${money}${note}${sign}${footer(2, 2)}</div>` : "";
  const body = `<div class="wrap${d.isContract ? " multi" : ""}">${p1}${p2}</div>`;

  return documentShell({
    lang, dir: d.dir, title: d.docTitle, docNo: d.docNo, docTitle: d.docTitle, brandName: d.brandName, stamp: d.stamp,
    orientation, style, body, autoPrint: input.autoPrint, pageLabel: d.pageLabel, ofLabel: d.ofLabel,
  });
}
