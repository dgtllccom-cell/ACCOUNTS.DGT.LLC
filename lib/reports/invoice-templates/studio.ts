/**
 * DGT Studio template (owner design, Dec 2026) — made in the Invoice Template Studio: logo and company block with a
 * green swoosh corner, a full-width brand title bar, one bordered box holding the parties on the left and the
 * reference list on the right, a tinted shipment strip, the goods table, the totals box with the amount in words,
 * then the declaration with QR, stamp and signature. Same prepared data as every template: every document type,
 * five languages, page direction of the selected language.
 */

import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";
import type { InvoiceTemplateFlags } from "./types";
import { esc, num, prepareInvoiceData, invoiceQrSvg, documentShell } from "./shared";

const NAVY = "#0b3fa8";

export function renderStudioInvoice(input: TradeDocumentInput, flags: InvoiceTemplateFlags): string {
  const d = prepareInvoiceData(input, flags);
  const lang = (input.lang || "en") as SupportedLanguage;
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const orientation = input.orientation || "portrait";
  const totals = input.totals || {};

  const partyCard = (p: typeof d.seller) => p ? `
    <div class="pcard">
      <div class="info-title">${esc(p.title)}</div>
      <div class="pname">${esc(p.name)}</div>
      ${p.rows.map((r) => `<div class="prow">${r.label ? `<span class="k">${esc(r.label)}:</span> ` : ""}${esc(r.value)}</div>`).join("")}
    </div>` : "";

  // Document No. and Date sit in the title block; the other references, then delivery and transport, fill the grid.
  const [docNoRow, docDateRow, ...otherMeta] = d.metaRows;
  const refCells = [...otherMeta, ...d.transportRows, ...d.deliveryRows];
  const refGrid = refCells.length ? `<div class="refs">${refCells.map((r) => `
      <div class="ref"><div class="k">${esc(r.label)}</div><div class="v">${esc(r.value)}</div></div>`).join("")}</div>` : "";

  const goodsHead = d.goodsColumns.map((c) => `<th class="a-${c.align}">${esc(c.label)}</th>`).join("");
  const goodsBody = d.goodsRows.length
    ? d.goodsRows.map((row, ri) => `<tr><td class="a-c sr">${ri + 1}</td>${row.map((v, i) => `<td class="a-${d.goodsColumns[i].align}">${i === 0 ? `<strong>${esc(v)}</strong>` : esc(v)}</td>`).join("")}</tr>`).join("")
    : `<tr><td colspan="${d.goodsColumns.length + 1}" class="a-c empty">${esc(tt("tdoc.no_goods", "No goods lines on this transaction."))}</td></tr>`;
  const totalsRow = d.totalsRowCells.map((v, i) => `<td class="a-${d.goodsColumns[i].align}"><strong>${esc(v)}</strong></td>`).join("");

  const tile = (label: string, value: string) => value ? `<div class="tile"><div class="k">${esc(label)}</div><div class="v">${esc(value)}</div></div>` : "";
  const packingTiles = d.isPacking ? `<div class="tiles">
      ${tile(tt("tdoc.col_packages", "Packages"), num(totals.totalPackages))}
      ${tile(tt("tdoc.col_qty", "Quantity"), num(totals.totalQuantity))}
      ${tile(tt("tdoc.col_net_wt", "Net Wt (KG)"), num(totals.totalNetWeight))}
      ${tile(tt("tdoc.col_gross_wt", "Gross Wt (KG)"), num(totals.totalGrossWeight))}
    </div>` : "";

  const moneyBlock = d.showPrices ? `<div class="money">
      <div class="words-card">${d.amountInWords ? `<div class="info-title">${esc(tt("tdoc.amount_in_words", "Amount in Words"))}</div><div>${esc(d.amountInWords)}</div>` : ""}
        ${d.notes ? `<div class="notes"><strong>${esc(tt("tdoc.notes", "Notes / Remarks"))}:</strong> ${esc(d.notes)}</div>` : ""}</div>
      <div class="summary">
        ${d.financialRows.map((r) => `<div class="row"><span>${esc(r.label)}</span><b>${esc(r.value)}</b></div>`).join("")}
        <div class="grand"><span>${esc(d.grandTotalLabel)}</span><span>${esc(d.grandTotalValue)}</span></div>
      </div>
    </div>` : (d.notes ? `<div class="words-card" style="flex: none"><strong>${esc(tt("tdoc.notes", "Notes / Remarks"))}:</strong> ${esc(d.notes)}</div>` : "");

  const bank = d.showBank && d.bankRows.length ? `<div class="bank">
      <div class="info-title">${esc(tt("tdoc.sec_bank", "Payment / Bank Details"))}</div>
      <div class="bank-rows">${d.bankRows.map((r) => `<span><span class="k">${esc(r.label)}:</span> ${esc(r.value)}</span>`).join("")}</div>
    </div>` : "";

  const style = `
    body { background: #eef1f5; color: #1a2230; font-family: 'Inter', 'Noto Naskh Arabic', Arial, sans-serif; font-size: 8.6pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .wrap { padding: 18px; display: flex; justify-content: center; }
    .page { width: ${orientation === "landscape" ? "297mm" : "210mm"}; background: #fff; padding: 11mm 12mm; box-shadow: 0 10px 28px rgba(15,23,42,.12); display: flex; flex-direction: column; gap: 10px; }
    .head { position: relative; display: flex; justify-content: flex-start; align-items: center; gap: 16px; padding-bottom: 4px; }
    .head::after { content: ''; position: absolute; top: -11mm; inset-inline-end: -12mm; width: 62mm; height: 22mm; background: linear-gradient(200deg, var(--erp-invoice-accent, ${NAVY}) 0 55%, #3bb54a 55% 70%, transparent 70%); border-bottom-left-radius: 100% 80%; }
    .brand { display: flex; gap: 10px; align-items: center; }
    .logo { width: 44px; height: 44px; border-radius: 9px; background: ${NAVY}; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 13pt; overflow: hidden; }
    .logo img { max-width: 44px; max-height: 44px; object-fit: contain; background: #fff; }
    .brand-name { font-size: 12.5pt; font-weight: 800; }
    .brand-lines { font-size: 7.2pt; color: #5a6575; line-height: 1.45; }
    .doc-title { position: static; margin-top: 10px; background: var(--erp-invoice-accent, ${NAVY}); color: #fff; text-align: center; border-radius: 4px; padding: 6px 10px; }
    .doc-title h1 { margin: 0; font-size: 17pt; font-weight: 800; letter-spacing: .8px; text-transform: uppercase; color: #fff; }
    .doc-title .meta { display: inline-block; margin: 3px 8px 0; font-size: 7.6pt; color: #e6edfb; }
    .doc-title .meta b { color: #fff; }
    .parties { display: grid; grid-template-columns: repeat(${d.notify ? 3 : 2}, minmax(0, 1fr)); gap: 10px; }
    .pcard { border: 1px solid #d5dbe3; border-radius: 4px; padding: 9px 11px; line-height: 1.5; color: #3d4756; font-size: 7.8pt; }
    .info-title { font-size: 6.8pt; font-weight: 800; letter-spacing: .9px; text-transform: uppercase; color: ${NAVY}; margin-bottom: 3px; }
    .pname { font-size: 9.6pt; font-weight: 700; color: #1a2230; }
    .prow .k, .bank .k { color: #5a6575; font-weight: 600; }
    .refs { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border: 1px solid #d5dbe3; border-radius: 4px; overflow: hidden; background: #e8f0fb; }
    .ref { padding: 6px 9px; border-inline-end: 1px solid #e3e8ee; border-bottom: 1px solid #e3e8ee; }
    .ref .k { font-size: 6.4pt; font-weight: 600; color: #5a6575; text-transform: uppercase; }
    .ref .v { font-size: 8.2pt; font-weight: 700; word-break: break-word; }
    table.goods { width: 100%; border-collapse: collapse; }
    table.goods th { background: ${NAVY}; color: #fff; font-size: 7.2pt; font-weight: 600; padding: 7px 6px; }
    table.goods td { padding: 7px 6px; font-size: 8pt; border-bottom: 1px solid #d5dbe3; vertical-align: top; }
    table.goods .sr { width: 24px; color: #5a6575; }
    table.goods .empty { padding: 14px; color: #5a6575; }
    table.goods tfoot td { background: #eef2f6; border-top: 2px solid ${NAVY}; }
    .a-l { text-align: start; } .a-r { text-align: end; } .a-c { text-align: center; }
    .money { display: flex; gap: 12px; align-items: flex-start; }
    .words-card { flex: 1; border: 1px solid #d5dbe3; border-radius: 7px; padding: 9px 11px; font-size: 7.8pt; color: #3d4756; line-height: 1.55; }
    .notes { margin-top: 6px; }
    .summary { width: 74mm; border: 1px solid #d5dbe3; border-radius: 7px; overflow: hidden; }
    .summary .row { display: flex; justify-content: space-between; gap: 8px; padding: 6px 10px; border-bottom: 1px solid #e3e8ee; font-size: 8pt; }
    .summary .row span { color: #5a6575; }
    .summary .grand { display: flex; justify-content: space-between; gap: 8px; padding: 8px 10px; background: ${NAVY}; color: #fff; font-weight: 800; font-size: 10pt; }
    .tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
    .tile { background: #eef2f6; border-radius: 7px; padding: 8px 10px; }
    .tile .k { font-size: 6.8pt; font-weight: 600; color: #5a6575; }
    .tile .v { font-size: 12pt; font-weight: 800; }
    .bank { border: 1px solid #d5dbe3; border-radius: 7px; padding: 9px 11px; font-size: 7.8pt; }
    .bank-rows { display: flex; flex-wrap: wrap; gap: 4px 16px; }
    .signs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; margin-top: 14px; align-items: end; text-align: center; font-size: 7.6pt; color: #5a6575; }
    .sign { border-top: 1px solid #8a94a3; padding-top: 4px; }
    .qr { display: flex; flex-direction: column; align-items: center; font-size: 6.4pt; }
    .foot { display: flex; justify-content: space-between; font-size: 6.8pt; color: #767676; border-top: 1px solid #e3e8ee; padding-top: 5px; }
    tr, .pcard, .summary, .bank { page-break-inside: avoid; }
  `;

  const brandInitials = d.brandName.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const header = flags.showHeaderFooter ? `<div class="head">
      <div class="brand">
        ${flags.showLogo ? `<div class="logo">${d.logoUrl ? `<img src="${esc(d.logoUrl)}" alt="" />` : esc(brandInitials)}</div>` : ""}
        <div><div class="brand-name">${esc(d.brandName)}</div><div class="brand-lines">${d.brandLines.map(esc).join("<br />")}</div></div>
      </div>
    </div>
    <div class="doc-title">
        <h1>${esc(d.docTitle)}</h1>
        ${docNoRow ? `<div class="meta">${esc(docNoRow.label)}: <b>${esc(docNoRow.value)}</b></div>` : ""}
        ${docDateRow && docDateRow.value ? `<div class="meta">${esc(docDateRow.label)}: <b>${esc(docDateRow.value)}</b></div>` : ""}
    </div>` : "";

  const closing = `
    ${flags.showSignature ? `<div class="signs">
      <div class="sign">${esc(d.signLeft)}</div>
      ${flags.showQr && d.publicUrl ? `<div class="qr">${invoiceQrSvg(d.publicUrl, 52)}<div>${esc(d.qrLabel)}</div></div>` : `<div class="sign">${esc(tt("invtpl.stamp_here", "Stamp & Seal"))}</div>`}
      <div class="sign">${esc(d.signRight)}</div>
    </div>` : ""}
    ${flags.showHeaderFooter ? `<div class="foot"><span>${esc(d.brandName)} · ${esc(d.docTitle)} · ${esc(d.docNo)}</span><span>${esc(tt("tdoc.system_generated", "System-generated document"))} · ${esc(d.stamp)}</span></div>` : ""}
  `;

  const goods = `<table class="goods">
      <thead><tr><th class="a-c">${esc(tt("tdoc.col_sr", "S/N"))}</th>${goodsHead}</tr></thead>
      <tbody>${goodsBody}</tbody>
      <tfoot><tr><td></td>${totalsRow}</tr></tfoot>
    </table>`;

  // A contract keeps the two-sheet split every template uses: parties and terms first, goods and signatures second.
  const body = d.isContract
    ? `<div class="wrap multi"><div class="page">${header}<div class="parties">${partyCard(d.seller)}${partyCard(d.buyer)}${partyCard(d.notify)}</div>${refGrid}${bank}</div><div class="page page-2">${goods}${moneyBlock}${closing}</div></div>`
    : `<div class="wrap"><div class="page">${header}<div class="parties">${partyCard(d.seller)}${partyCard(d.buyer)}${partyCard(d.notify)}</div>${refGrid}${goods}${packingTiles}${moneyBlock}${bank}${closing}</div></div>`;

  return documentShell({
    lang, dir: d.dir, title: d.docTitle, docNo: d.docNo, docTitle: d.docTitle, brandName: d.brandName, stamp: d.stamp,
    orientation, style, body, autoPrint: input.autoPrint, pageLabel: d.pageLabel, ofLabel: d.ofLabel,
  });
}
