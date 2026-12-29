/**
 * Three ruled "form" templates from the owner's samples (08-Dec-2026):
 *  - Proforma Grid: the boxed export form — seller / consignee / notify party on the left, invoice, B/L, ports,
 *    marks, carrier, export date and Incoterms boxes on the right, commodity table, certification with signature,
 *    and the cost ladder (packing, freight, other transport, handling, insurance, fees, duties) to the invoice value.
 *  - Ruled Tax Invoice: the accounting-package tax invoice — seller and Bill-to on the left, a two-column grid of
 *    references, Sl / Description / HS / Quantity / Rate / per / Disc. % / Amount, tax line, amount in words,
 *    tax summary by HS code, declaration and "for <company> / Authorised Signatory".
 *  - Damaan Classic: the company's own invoice — logo, title with "Original for Recipient", Sellers / Invoice # /
 *    Date / Place of Supply / Due Date, Buyers / Shipping / Reference, goods, taxable amount, advance, remaining
 *    balance, amount in words, amount payable, bank details beside the stamp, notes and terms.
 * Every value comes from the same TradeDocumentInput as the other templates; an empty box stays empty (never invented).
 */

import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";
import type { InvoiceTemplateFlags } from "./types";
import { esc, isReal, money, num, fmtDate, prepareInvoiceData, documentShell, invoiceQrSvg } from "./shared";

const v = (x: unknown) => (isReal(x) ? esc(String(x)) : "");
const lines = (...xs: unknown[]) => xs.filter(isReal).map((x) => esc(String(x))).join("<br />");
const partyBlock = (p: TradeDocumentInput["seller"] | null | undefined, tt: (k: string, f: string) => string) => {
  if (!p) return "";
  const tax = isReal(p.taxId) ? `${tt("tdoc.tax_id", "Tax / TRN")}: ${esc(String(p.taxId))}` : "";
  const contact = [isReal(p.phone) ? `${tt("tdoc.phone", "Phone")}: ${esc(String(p.phone))}` : "", isReal(p.email) ? `${tt("tdoc.email", "Email")}: ${esc(String(p.email))}` : ""].filter(Boolean).join(" · ");
  return `<div class="pn">${v(p.name)}</div><div class="pa">${lines(p.address, !isReal(p.address) ? p.country : null)}${tax ? `<br />${tax}` : ""}${contact ? `<br />${contact}` : ""}</div>`;
};

const BASE_CSS = `
  body { background: #e5e7eb; color: #111; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .wrap { padding: 18px; display: flex; justify-content: center; }
  .page { background: #fff; padding: 9mm 10mm; box-shadow: 0 8px 24px rgba(0,0,0,.12); display: flex; flex-direction: column; box-sizing: border-box; min-height: var(--page-h, 297mm); }
  table { border-collapse: collapse; width: 100%; }
  .b, .b td, .b th { border: 1px solid #222; }
  .lbl { font-size: 6.8pt; color: #333; }
  .val { font-size: 8.6pt; font-weight: 700; margin-top: 2px; min-height: 11px; word-break: break-word; }
  .pn { font-size: 9.6pt; font-weight: 700; }
  .pa { font-size: 7.8pt; line-height: 1.45; }
  .a-r { text-align: end; } .a-c { text-align: center; } .a-l { text-align: start; }
  tr { page-break-inside: avoid; }
`;

const tz = (lang: SupportedLanguage) => (key: string, fallback: string) => t(lang, key as never, fallback);
const pageWidth = (o: TradeDocumentInput["orientation"]) => (o === "landscape" ? "297mm; --page-h: 210mm" : "210mm; --page-h: 297mm");
/** amount in words without its own leading caption (the box already has one) */
const wordsOnly = (w: string | null) => (w ? w.replace(/^[^:：]{1,40}[:：]\s*/, "") : "");

/* ───────────────────────────── Proforma Grid ───────────────────────────── */
export function renderProformaGridInvoice(input: TradeDocumentInput, flags: InvoiceTemplateFlags): string {
  const d = prepareInvoiceData(input, flags);
  const lang = (input.lang || "en") as SupportedLanguage;
  const tt = tz(lang);
  const tr = input.transport || {};
  const tot = input.totals || {};
  const dl = input.delivery || {};
  const cur = esc(input.currency || "");
  const box = (label: string, value: string, extra = "") => `<td ${extra}><div class="lbl">${esc(label)}</div><div class="val">${value}</div></td>`;
  const goods = input.goods.length ? input.goods.map((g) => `<tr>
      <td>${v(g.description)}${isReal(g.brand) || isReal(g.size) ? `<div class="pa">${lines([g.brand, g.size].filter(isReal).join(" · "))}</div>` : ""}${isReal(g.hsCode) ? `<div class="pa">HS: ${v(g.hsCode)}</div>` : ""}</td>
      <td class="a-r">${num(g.netWeight)}</td>
      <td class="a-r">${num(g.quantity)} ${v(g.unit)}</td>
      ${d.showPrices ? `<td class="a-r">${money(g.unitPrice, { dp: 3 })}</td><td class="a-r">${money(g.amount)}</td>` : ""}
    </tr>`).join("") : `<tr><td colspan="${d.showPrices ? 5 : 3}" class="a-c">${esc(tt("tdoc.no_goods", "No goods lines on this transaction."))}</td></tr>`;
  const cost = (label: string, value: unknown) => `<tr><td class="lbl" style="padding:4px 6px">${esc(label)}</td><td class="a-r val" style="padding:4px 6px">${isReal(value) && Number(value) ? money(value) : ""}</td></tr>`;
  const style = BASE_CSS + `
    body { font-family: Arial, 'Noto Naskh Arabic', sans-serif; font-size: 8pt; }
    .page { width: ${pageWidth(input.orientation)}; }
    h1 { margin: 0; padding: 5px; font-size: 18pt; text-align: center; background: #e5e5e5; border: 1px solid #222; border-bottom: 0; }
    .b td { padding: 5px 6px; vertical-align: top; }
    table.goods th { background: #f2f2f2; font-size: 7pt; font-weight: 600; padding: 5px; border: 1px solid #222; }
    table.goods td { border-inline: 1px solid #222; padding: 5px 6px; font-size: 8pt; vertical-align: top; }
    table.goods tbody tr:last-child td { border-bottom: 1px solid #222; }
    .goods-wrap { flex: 1 1 0; display: flex; }
    .goods-wrap table { height: 100%; }
    .goods-wrap tbody tr.fill td { height: 100%; }
  `;
  const body = `<div class="wrap"><div class="page">
    <h1>${esc(d.docTitle)}</h1>
    <table class="b">
      <tr>
        <td rowspan="2" style="width:50%"><div class="lbl">${esc(tt("itpl.pg_seller", "Seller / Shipper (Name, Full Address, Country)"))}</div>${partyBlock(input.seller, tt)}</td>
        ${box(tt("itpl.pg_inv_date_no", "Invoice Date and Number"), `${esc(d.docNo)}${d.docDate ? `<br />${esc(d.docDate)}` : ""}`)}
        ${box(tt("itpl.pg_cust_order", "Customer Order Number"), v(input.referenceNos?.po || input.referenceNos?.so || input.referenceNos?.contract))}
      </tr>
      <tr>${box(tt("itpl.pg_bl_awb", "Bill of Lading / Air Waybill Number"), v(tr.blNumber), 'colspan="2"')}</tr>
      <tr>
        <td rowspan="3"><div class="lbl">${esc(tt("itpl.pg_consignee", "Consignee (Name, Full Address, Country)"))}</div>${partyBlock(input.buyer, tt)}</td>
        ${box(tt("itpl.pg_port_emb", "Air/Ocean Port of Embarkation"), v(tr.portOfLoading))}
        ${box(tt("tdoc.final_destination", "Final Destination"), v(tr.finalDestination || tr.placeOfDelivery || tr.portOfDischarge))}
      </tr>
      <tr>
        ${box(tt("tdoc.marks", "Marks & Numbers"), v(tr.marks || (tr.containers || []).join(", ")))}
        ${box(tt("itpl.pg_carrier", "Exporting Carrier"), v(tr.vessel || tr.shippingLine))}
      </tr>
      <tr>${box(tt("itpl.pg_export_date", "Date of Export"), v(fmtDate(tr.etd ?? null)), 'colspan="2"')}</tr>
      <tr>
        <td><div class="lbl">${esc(tt("itpl.pg_notify", "Notify Party (Intermediate Consignee)"))}</div>${partyBlock(input.notifyParty, tt)}</td>
        ${box(tt("itpl.pg_terms", "Terms and Conditions of Delivery and Payment (Incoterms)"), lines(dl.incoterms, dl.deliveryTerms, d.isPacking ? null : dl.paymentTerms), 'colspan="2"')}
      </tr>
      <tr>
        ${box(tt("itpl.pg_currency", "Currency of Sale"), cur)}
        ${box(tt("itpl.pg_total_pkgs", "Total Number of Packages"), num(tot.totalPackages))}
        ${box(tt("itpl.pg_total_gross", "Total Gross Weight (kg)"), num(tot.totalGrossWeight))}
      </tr>
    </table>
    <div style="height:6px;border-inline:1px solid #222;background:#e5e5e5"></div>
    <div class="goods-wrap grp-goods-fill"><table class="goods">
      <thead><tr>
        <th style="width:${d.showPrices ? 44 : 62}%">${esc(tt("itpl.pg_commodity", "Complete and Accurate Commodity Description, Country of Manufacture and HS Code"))}</th>
        <th>${esc(tt("itpl.pg_net_wt", "Net Weight"))}</th>
        <th>${esc(tt("itpl.pg_qty_uom", "Quantity / Unit of Measure"))}</th>
        ${d.showPrices ? `<th>${esc(tt("tdoc.col_unit_price", "Unit Price"))}</th><th>${esc(tt("tdoc.col_amount", "Amount"))}</th>` : ""}
      </tr></thead>
      <tbody>${goods}<tr class="fill"><td></td><td></td><td></td>${d.showPrices ? "<td></td><td></td>" : ""}</tr></tbody>
    </table></div>
    <table class="b">
      <tr>
        <td style="width:55%;vertical-align:top">
          <div class="pa" style="min-height:58px">${esc(tt("itpl.pg_certify", "It is hereby certified that this invoice shows the actual price of the goods described, that no other invoice has been or will be issued, and that all particulars are true and correct."))}</div>
          ${flags.showSignature ? `<div style="display:flex;gap:16px;margin-top:22px;border-top:1px solid #222;padding-top:3px" class="lbl"><span style="flex:2">${esc(tt("itpl.pg_signature", "Signature and Status of Authorized Person"))}</span><span style="flex:1">${esc(tt("tdoc.doc_date", "Date"))}</span><span style="flex:1">${esc(tt("itpl.pg_place", "Place"))}</span></div>` : ""}
          ${d.notes ? `<div class="pa" style="margin-top:6px"><b>${esc(tt("tdoc.notes", "Notes / Remarks"))}:</b> ${esc(d.notes)}</div>` : ""}
        </td>
        <td style="padding:0;vertical-align:top">${d.showPrices ? `<table>
          ${cost(tt("itpl.pg_packing_costs", "Packing Costs"), null)}
          ${cost(tt("itpl.pg_freight_costs", "Freight Costs"), tot.freight)}
          ${cost(tt("itpl.pg_other_transport", "Other Transportation Costs"), null)}
          ${cost(tt("itpl.pg_handling", "Handling"), null)}
          ${cost(tt("itpl.pg_insurance_costs", "Insurance Costs"), tot.insurance)}
          ${cost(tt("itpl.pg_additional_fees", "Additional Fees"), null)}
          ${cost(tt("itpl.pg_duties_taxes", "Duties and Taxes"), tot.taxAmount)}
          <tr style="border-top:2px solid #222"><td class="lbl" style="padding:6px;font-weight:700;color:#111">${esc(tt("itpl.pg_total_value", "Total Invoice Value"))}</td><td class="a-r" style="padding:6px;font-size:10pt;font-weight:800">${esc(d.grandTotalValue)}</td></tr>
        </table>` : ""}</td>
      </tr>
    </table>
    ${d.showBank && d.bankRows.length ? `<div class="pa" style="border:1px solid #222;border-top:0;padding:5px 6px">${d.bankRows.map((r) => `<b>${esc(r.label)}:</b> ${esc(r.value)}`).join(" · ")}</div>` : ""}
    <!--closing--></div></div>`;
  return documentShell({ lang, dir: d.dir, title: d.docTitle, docNo: d.docNo, docTitle: d.docTitle, brandName: d.brandName, stamp: d.stamp, orientation: input.orientation || "portrait", style, body, autoPrint: input.autoPrint, pageLabel: d.pageLabel, ofLabel: d.ofLabel });
}

/* ───────────────────────────── Ruled Tax Invoice ───────────────────────────── */
export function renderRuledTaxInvoice(input: TradeDocumentInput, flags: InvoiceTemplateFlags): string {
  const d = prepareInvoiceData(input, flags);
  const lang = (input.lang || "en") as SupportedLanguage;
  const tt = tz(lang);
  const tr = input.transport || {};
  const tot = input.totals || {};
  const dl = input.delivery || {};
  const refs = input.referenceNos || {};
  const cur = esc(input.currency || "");
  const taxName = esc(input.taxTerms?.taxLabel || tt("tdoc.tax", "Tax / VAT"));
  const cell = (label: string, value: string) => `<td><div class="lbl">${esc(label)}</div><div class="val">${value}</div></td>`;
  const sub = tot.subTotal ?? input.goods.reduce((s, g) => s + (Number(g.amount) || 0), 0);
  const tax = Number(tot.taxAmount) || 0;
  const goods = input.goods.map((g, i) => `<tr>
      <td class="a-c">${i + 1}</td>
      <td><b>${v(g.description)}</b>${isReal(g.brand) || isReal(g.size) ? `<div class="pa">${lines([g.brand, g.size].filter(isReal).join(" · "))}</div>` : ""}</td>
      <td>${v(g.hsCode)}</td>
      <td class="a-r"><b>${num(g.quantity)} ${v(g.unit)}</b></td>
      ${d.showPrices ? `<td class="a-r">${money(g.unitPrice, { dp: 3 })}</td><td>${v(g.unit)}</td><td class="a-r">${g.discount && g.amount ? money((Number(g.discount) / (Number(g.amount) + Number(g.discount))) * 100) : ""}</td><td class="a-r"><b>${money(g.amount)}</b></td>` : ""}
    </tr>`).join("");
  // Tax summary by HS code: taxable value, rate and tax of each line, as the sample prints it.
  const byHs = new Map<string, { taxable: number; tax: number }>();
  for (const g of input.goods) {
    const k = isReal(g.hsCode) ? String(g.hsCode) : "—";
    const e = byHs.get(k) || { taxable: 0, tax: 0 };
    e.taxable += Number(g.amount) || 0;
    e.tax += Number(g.taxAmount) || 0;
    byHs.set(k, e);
  }
  if (tax && [...byHs.values()].every((e) => !e.tax) && byHs.size === 1) [...byHs.values()][0].tax = tax;
  const taxRows = [...byHs.entries()].map(([k, e]) => `<tr><td>${esc(k)}</td><td class="a-r">${money(e.taxable)}</td><td class="a-r">${e.taxable ? money((e.tax / e.taxable) * 100) : ""}%</td><td class="a-r">${money(e.tax)}</td><td class="a-r">${money(e.tax)}</td></tr>`).join("");
  const cols = d.showPrices ? 8 : 4;
  const style = BASE_CSS + `
    body { font-family: 'Times New Roman', 'Noto Naskh Arabic', serif; font-size: 8.4pt; }
    .page { width: ${pageWidth(input.orientation)}; }
    h1 { margin: 0 0 6px; font-size: 14pt; text-align: center; }
    .b td { padding: 4px 6px; vertical-align: top; }
    table.goods th { border: 1px solid #222; font-size: 7.6pt; font-weight: 600; padding: 5px; }
    table.goods td { border-inline: 1px solid #222; padding: 4px 6px; vertical-align: top; }
    table.goods tfoot td { border: 1px solid #222; font-weight: 700; }
    .goods-wrap { flex: 1 1 0; display: flex; }
    .goods-wrap table { height: 100%; }
    .goods-wrap tbody tr.fill td { height: 100%; }
    .sum td, .sum th { border: 1px solid #222; padding: 3px 6px; font-size: 7.8pt; }
  `;
  const body = `<div class="wrap"><div class="page">
    <h1>${esc(d.docTitle)}</h1>
    <table class="b">
      <tr>
        <td rowspan="4" style="width:48%">${partyBlock(input.seller, tt)}</td>
        ${cell(tt("tdoc.invoice_no", "Invoice No."), esc(d.docNo))}
        ${cell(tt("itpl.tx_dated", "Dated"), esc(d.docDate))}
      </tr>
      <tr>${cell(tt("itpl.tx_delivery_note", "Delivery Note"), "")}${cell(tt("itpl.tx_mode_terms", "Mode / Terms of Payment"), d.isPacking ? "" : v(dl.paymentTerms))}</tr>
      <tr>${cell(tt("itpl.tx_ref_date", "Reference No. & Date"), v(refs.contract || refs.booking))}${cell(tt("itpl.tx_other_refs", "Other References"), v(refs.quotation || refs.invoice))}</tr>
      <tr>${cell(tt("itpl.tx_buyer_order", "Buyer's Order No."), v(refs.po || refs.so))}${cell(tt("itpl.tx_dated", "Dated"), "")}</tr>
      <tr>
        <td rowspan="3"><div class="lbl">${esc(tt("itpl.tx_bill_to", "Buyer (Bill to)"))}</div>${partyBlock(input.buyer, tt)}</td>
        ${cell(tt("itpl.tx_dispatch_doc", "Dispatch Doc No."), v(tr.blNumber))}
        ${cell(tt("itpl.tx_delivery_note_date", "Delivery Note Date"), v(fmtDate(tr.etd ?? null)))}
      </tr>
      <tr>${cell(tt("itpl.tx_dispatched_through", "Dispatched through"), v(tr.vessel || tr.mode))}${cell(tt("itpl.tx_destination", "Destination"), v(tr.finalDestination || tr.portOfDischarge || tr.placeOfDelivery))}</tr>
      <tr><td colspan="2" style="height:40px"><div class="lbl">${esc(tt("itpl.tx_terms_delivery", "Terms of Delivery"))}</div><div class="val">${lines(dl.incoterms, dl.deliveryTerms)}</div></td></tr>
    </table>
    <div class="goods-wrap grp-goods-fill"><table class="goods">
      <thead><tr>
        <th style="width:24px">${esc(tt("itpl.tx_sl", "Sl No."))}</th><th>${esc(tt("tdoc.col_description", "Description of Goods"))}</th><th>${esc(tt("tdoc.col_hs", "HS / PCT Code"))}</th><th>${esc(tt("tdoc.col_qty", "Quantity"))}</th>
        ${d.showPrices ? `<th>${esc(tt("itpl.tx_rate", "Rate"))}</th><th>${esc(tt("itpl.tx_per", "per"))}</th><th>${esc(tt("itpl.tx_disc", "Disc. %"))}</th><th>${esc(tt("tdoc.col_amount", "Amount"))}</th>` : ""}
      </tr></thead>
      <tbody>${goods}
        ${d.showPrices && tax ? `<tr><td></td><td class="a-r"><i><b>${taxName}</b></i></td><td></td><td></td><td></td><td></td><td></td><td class="a-r"><div>${money(sub)}</div><b>${money(tax)}</b></td></tr>` : ""}
        <tr class="fill">${"<td></td>".repeat(cols)}</tr>
      </tbody>
      <tfoot><tr><td></td><td class="a-r">${esc(tt("itpl.tx_total", "Total"))}</td><td></td><td class="a-r">${num(tot.totalQuantity)}</td>${d.showPrices ? `<td></td><td></td><td></td><td class="a-r" style="font-size:10pt">${esc(d.grandTotalValue)}</td>` : ""}</tr></tfoot>
    </table></div>
    ${d.showPrices ? `<table class="b">
      <tr><td><div style="display:flex;justify-content:space-between"><span class="lbl">${esc(tt("itpl.tx_chargeable_words", "Amount Chargeable (in words)"))}</span><i class="lbl">${esc(tt("itpl.tx_eoe", "E. & O.E"))}</i></div><div class="val" style="font-size:9.4pt">${esc(wordsOnly(d.amountInWords))}</div></td></tr>
    </table>
    ${tax ? `<table class="sum"><thead><tr><th>${esc(tt("tdoc.col_hs", "HS / PCT Code"))}</th><th>${esc(tt("itpl.tx_taxable_value", "Taxable Value"))}</th><th>${esc(tt("itpl.tx_tax_rate", "Tax Rate"))}</th><th>${esc(tt("itpl.tx_tax_amount", "Tax Amount"))}</th><th>${esc(tt("itpl.tx_total_tax", "Total Tax Amount"))}</th></tr></thead>
      <tbody>${taxRows}<tr><td class="a-r"><b>${esc(tt("itpl.tx_total", "Total"))}</b></td><td class="a-r"><b>${money(sub)}</b></td><td></td><td class="a-r"><b>${money(tax)}</b></td><td class="a-r"><b>${money(tax)}</b></td></tr></tbody></table>` : ""}` : ""}
    ${d.showBank && d.bankRows.length ? `<div class="pa" style="border:1px solid #222;border-top:0;padding:5px 6px">${d.bankRows.map((r) => `<b>${esc(r.label)}:</b> ${esc(r.value)}`).join(" · ")}</div>` : ""}
    <table class="b"><tr>
      <td style="width:52%"><div class="lbl"><b>${esc(tt("itpl.tx_declaration", "Declaration"))}</b></div><div class="pa">${esc(tt("itpl.tx_declaration_text", "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct."))}</div>${d.notes ? `<div class="pa" style="margin-top:4px"><b>${esc(tt("tdoc.notes", "Notes / Remarks"))}:</b> ${esc(d.notes)}</div>` : ""}</td>
      <td style="height:64px;text-align:end;vertical-align:top"><b>${esc(tt("invtpl.sign_for", "For"))} ${esc(d.brandName)}</b>${flags.showSignature ? `<div style="margin-top:34px" class="lbl">${esc(tt("itpl.tx_auth_signatory", "Authorised Signatory"))}</div>` : ""}</td>
    </tr></table>
    <div class="a-c lbl" style="margin-top:4px">${esc(tt("itpl.tx_computer_generated", "This is a Computer Generated Invoice"))}</div>
    <!--closing--></div></div>`;
  return documentShell({ lang, dir: d.dir, title: d.docTitle, docNo: d.docNo, docTitle: d.docTitle, brandName: d.brandName, stamp: d.stamp, orientation: input.orientation || "portrait", style, body, autoPrint: input.autoPrint, pageLabel: d.pageLabel, ofLabel: d.ofLabel });
}

/* ───────────────────────────── Damaan Classic ───────────────────────────── */
export function renderDamaanClassicInvoice(input: TradeDocumentInput, flags: InvoiceTemplateFlags): string {
  const d = prepareInvoiceData(input, flags);
  const lang = (input.lang || "en") as SupportedLanguage;
  const tt = tz(lang);
  const tr = input.transport || {};
  const tot = input.totals || {};
  const dl = input.delivery || {};
  const refs = input.referenceNos || {};
  const cur = esc(input.currency || "");
  const b = input.branding || ({} as TradeDocumentInput["branding"]);
  const hd = (label: string) => `<div class="hl">${esc(label)}</div>`;
  const goods = input.goods.length ? input.goods.map((g, i) => `<tr>
      <td>${i + 1}</td>
      <td>${v(g.description)}${isReal(g.brand) || isReal(g.size) ? `<div class="pa">${lines([g.brand, g.size].filter(isReal).join(" · "))}</div>` : ""}</td>
      <td>${num(g.quantity)}<div class="pa">${v(g.unit)}</div></td>
      <td>${num(g.netWeight)}${isReal(g.netWeight) ? `<div class="pa">kgs</div>` : ""}</td>
      ${d.showPrices ? `<td>${money(g.unitPrice, { dp: 3 })}<div class="pa">${cur}</div></td><td>${money(g.amount)}</td>` : ""}
    </tr>`).join("") : `<tr><td colspan="${d.showPrices ? 6 : 4}" class="a-c">${esc(tt("tdoc.no_goods", "No goods lines on this transaction."))}</td></tr>`;
  const sumRow = (label: string, value: string, strong = false) => `<tr><td colspan="2" class="a-r" style="padding:5px 8px"><b>${esc(label)}</b> ${strong ? `<b>${value}</b>` : value}</td></tr>`;
  const style = BASE_CSS + `
    body { font-family: 'Times New Roman', 'Noto Naskh Arabic', serif; font-size: 9pt; }
    .page { width: ${pageWidth(input.orientation)}; gap: 0; }
    .logo { height: 70px; margin-bottom: 8px; }
    .logo img { height: 70px; object-fit: contain; }
    .logo-txt { font-size: 15pt; font-weight: 800; color: #9a3412; }
    .b td { padding: 5px 7px; vertical-align: top; }
    .hl { font-weight: 700; font-size: 9pt; }
    .pa { font-size: 8.4pt; line-height: 1.45; }
    table.goods th { border: 1px solid #222; font-size: 8.6pt; padding: 6px; text-align: start; }
    table.goods td { border-inline: 1px solid #222; padding: 6px 7px; vertical-align: top; font-size: 8.8pt; }
    .goods-wrap { flex: 1 1 0; display: flex; }
    .goods-wrap table { height: 100%; }
    .goods-wrap tbody tr.fill td { height: 100%; }
    .stamp img { max-height: 90px; max-width: 160px; object-fit: contain; }
  `;
  const body = `<div class="wrap"><div class="page">
    ${flags.showLogo ? `<div class="logo">${d.logoUrl ? `<img src="${esc(d.logoUrl)}" alt="" />` : `<div class="logo-txt">${esc(d.brandName)}</div>`}</div>` : ""}
    <table class="b">
      <tr><td colspan="2" class="a-c" style="font-size:11pt;font-weight:700;letter-spacing:.5px">${esc(d.docTitle.toUpperCase())}</td><td style="width:24%;font-weight:700">${esc(tt("itpl.dc_original", "Original for Recipient").toUpperCase())}</td></tr>
      <tr>
        <td rowspan="2" style="width:52%">${hd(tt("itpl.dc_sellers", "Sellers") + ":")}${partyBlock(input.seller, tt)}</td>
        <td>${hd(tt("itpl.dc_invoice_hash", "Invoice #"))}<div class="pa">${esc(d.docNo)}</div></td>
        <td>${hd(tt("itpl.dc_invoice_date", "Invoice Date") + ":")}<div class="pa">${esc(d.docDate)}</div></td>
      </tr>
      <tr>
        <td>${hd(tt("itpl.dc_place_supply", "Place of Supply") + ":")}<div class="pa">${lines(tr.portOfLoading || tr.placeOfDelivery)}</div></td>
        <td>${hd(tt("itpl.dc_due_date", "Due Date") + ":")}<div class="pa">${d.isPacking ? "" : v(dl.paymentTerms)}</div></td>
      </tr>
      <tr>
        <td>${hd(tt("itpl.dc_buyers", "Buyers") + ":")}${partyBlock(input.buyer, tt)}</td>
        <td>${hd(tt("itpl.dc_shipping", "Shipping Address") + ":")}<div class="pa">${lines(tr.mode, tr.finalDestination || tr.portOfDischarge)}</div></td>
        <td>${hd(tt("itpl.dc_reference", "Reference") + ":")}<div class="pa">${lines(refs.contract, refs.booking, refs.po || refs.so)}</div></td>
      </tr>
    </table>
    <div class="goods-wrap grp-goods-fill"><table class="goods">
      <thead><tr><th style="width:5%">S#</th><th>${esc(tt("itpl.dc_goods", "Goods").toUpperCase())}</th><th>${esc(tt("itpl.dc_qty", "Qty").toUpperCase())}</th><th>KGS</th>${d.showPrices ? `<th>${esc(tt("itpl.dc_price", "Price"))} (${cur})</th><th>${esc(tt("tdoc.col_amount", "Amount").toUpperCase())}</th>` : ""}</tr></thead>
      <tbody>${goods}<tr class="fill">${"<td></td>".repeat(d.showPrices ? 6 : 4)}</tr></tbody>
    </table></div>
    <table class="b">
      <tr><td style="width:50%"><b>${esc(tt("itpl.dc_total_items", "Total Items / Qty"))}:</b> ${input.goods.length} / ${num(tot.totalQuantity)}</td><td class="a-r">${d.showPrices ? `<b>${esc(tt("itpl.dc_taxable", "Taxable Amount"))}</b> ${money(tot.subTotal ?? tot.grandTotal)}` : `<b>${esc(tt("tdoc.col_net_wt", "Net Wt (KG)"))}</b> ${num(tot.totalNetWeight)}`}</td></tr>
      ${d.showPrices ? `
        ${Number(tot.taxAmount) ? sumRow(tt("tdoc.tax", "Tax / VAT"), money(tot.taxAmount)) : ""}
        ${isReal(tot.advanceAmount) && Number(tot.advanceAmount) ? `<tr><td><b>${esc(tt("itpl.dc_advance", "Advance Payment"))}:</b></td><td class="a-r"><b>${money(tot.advanceAmount)}</b></td></tr>` : ""}
        ${isReal(tot.balanceAmount) && Number(tot.balanceAmount) ? sumRow(tt("itpl.dc_remaining", "Remaining Balance") + ":", money(tot.balanceAmount), true) : ""}
        <tr><td colspan="2" class="a-c"><b>${esc(tt("itpl.dc_words", "Total Amount (in words)"))}:</b> ${esc(wordsOnly(d.amountInWords))}</td></tr>
        ${sumRow(tt("itpl.dc_payable", "Amount Payable") + ":", isReal(tot.balanceAmount) && Number(tot.balanceAmount) ? `${cur} ${money(tot.balanceAmount)}` : esc(d.grandTotalValue), true)}` : ""}
    </table>
    <table class="b">
      <tr>
        <td style="width:62%">${d.showBank && d.bankRows.length ? `${hd(tt("itpl.dc_bank", "Bank Details") + ":")}<div class="pa">${d.bankRows.map((r) => `<b>${esc(r.label)}:</b> ${esc(r.value)}`).join("<br />")}</div>` : ""}</td>
        <td class="a-c stamp" style="vertical-align:middle">${b.stampUrl ? `<img src="${esc(b.stampUrl)}" alt="" />` : flags.showQr && d.publicUrl ? invoiceQrSvg(d.publicUrl, 64) : `<div class="lbl" style="margin-top:50px">${esc(tt("invtpl.stamp_here", "Stamp & Seal"))}</div>`}</td>
      </tr>
    </table>
    <table class="b">
      <tr>
        <td style="width:50%;height:70px">${hd(tt("tdoc.notes", "Notes / Remarks") + ":")}<div class="pa">${v(d.notes)}</div></td>
        <td>${hd(tt("itpl.dc_terms", "Terms and Conditions") + ":")}<div class="pa">${flags.showTerms ? lines(dl.incoterms, dl.deliveryTerms) : ""}</div></td>
      </tr>
    </table>
    ${flags.showHeaderFooter ? `<div class="lbl" style="margin-top:6px;display:flex;justify-content:space-between;gap:12px"><span>${lines(b.address)}</span><span>${lines([b.phone, b.email, b.website].filter(isReal).join(" · "))}</span></div>` : ""}
    <!--closing--></div></div>`;
  return documentShell({ lang, dir: d.dir, title: d.docTitle, docNo: d.docNo, docTitle: d.docTitle, brandName: d.brandName, stamp: d.stamp, orientation: input.orientation || "portrait", style, body, autoPrint: input.autoPrint, pageLabel: d.pageLabel, ofLabel: d.ofLabel });
}
