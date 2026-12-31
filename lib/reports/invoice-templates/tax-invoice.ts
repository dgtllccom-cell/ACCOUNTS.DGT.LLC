/**
 * Damaan "SALES INVOICE" layout, matched to the owner's sample PDF (Damaan_Sales_Invoice_No_Duplicate_Delivery.pdf).
 * The same layout is used for purchase and sales documents. Every value comes from TradeDocumentInput. A value the source
 * record does not carry prints as a dash, except bank fields: the bank labels stay and the values fill in from the bank
 * that is chosen on the invoice, so a missing bank value prints blank. The company header is the creating branch's company.
 */
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { TradeDocumentInput, TradeLineItem } from "@/lib/reports/trade-documents/types";
import type { InvoiceTemplateFlags } from "./types";
import { localLineAmount } from "@/lib/reports/trade-documents/line-money";
import { t as tUi } from "@/lib/i18n/ui";
import { esc, prepareInvoiceData, documentShell, money, num, isReal, invoiceQrSvg } from "./shared";
import { cleanFormDesign } from "@/lib/print-templates/form-design";
import { sameHeading } from "@/lib/i18n/print-documents";
import { withSettingLines } from "./booking-reports-block";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const dash = (v: unknown) => (isReal(v) ? esc(String(v)) : "—");
const val = (v: unknown) => (isReal(v) ? esc(String(v)) : "");
const dmy = (v: string | null | undefined) => {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
};
const dmyUpper = (v: string | null | undefined) => {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "—";
  return `${String(d.getUTCDate()).padStart(2, "0")}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;
};
const perPack = (total: number | null | undefined, packs: number | null | undefined): number | null => {
  if (total == null || packs == null) return null;
  const t = Number(total);
  const p = Number(packs);
  return Number.isFinite(t) && Number.isFinite(p) && p > 0 ? t / p : null;
};
const w3 = (v: number | null | undefined) =>
  v == null || !Number.isFinite(Number(v))
    ? "—"
    : Number(v).toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const vatPctText = (li: TradeLineItem): string => {
  if (li.taxAmount == null) return "—";
  const amt = Number(li.amount);
  const tax = Number(li.taxAmount);
  if (!Number.isFinite(amt) || amt <= 0 || !Number.isFinite(tax)) return "—";
  const pct = (tax / amt) * 100;
  return Number.isInteger(Math.round(pct * 100) / 100) ? `${Math.round(pct)}%` : `${pct.toFixed(2)}%`;
};

const STANDARD_NOTE_KEYS: Array<[string, string]> = [
  ["dgti.note1", "All goods are packed in good order & condition and marked as per invoice."],
  ["dgti.note2", "Weight & measurement are according to shipper's declaration."],
];


/**
 * Local Sales and Local Purchase print in the country's own currency (owner 25-Dec-2026): a local bill booked in another
 * currency is shown in its local currency with the bill's own frozen rate (a line's stored local value first), and the
 * booked currency and rate are named under Bill details. Only the paper changes; the bill and its postings stay as saved.
 */
export function inLocalCurrency(input: TradeDocumentInput): TradeDocumentInput {
  const local = String(input.functionalCurrency || "").trim().toUpperCase();
  const cur = String(input.currency || "").trim().toUpperCase();
  const rate = Number(input.exchangeRate);
  if (input.tradeScope !== "local" || !local || !cur || local === cur || !(rate > 0)) return input;
  const div = Boolean(input.exchangeRateDivides);
  const fx = (v: number | null | undefined) => (v == null || !Number.isFinite(Number(v)) ? v : Math.round((div ? Number(v) / rate : Number(v) * rate) * 100) / 100);
  const goods = (input.goods || []).map((g) => {
    const amount = g.amount == null ? g.amount : localLineAmount(g, rate, div);
    const share = g.amount && amount ? amount / Number(g.amount) : (div ? 1 / rate : rate);
    return { ...g, amount, unitPrice: g.unitPrice == null ? g.unitPrice : Math.round(Number(g.unitPrice) * share * 10000) / 10000, taxAmount: fx(g.taxAmount), discount: fx(g.discount), localAmount: null };
  });
  const t = input.totals || {};
  const sum = (k: "amount" | "taxAmount") => goods.reduce((s, g) => s + (Number(g[k]) || 0), 0);
  const priced = goods.some((g) => g.amount != null);
  const subTotal = priced ? Math.round(sum("amount") * 100) / 100 : fx(t.subTotal);
  const taxAmount = goods.some((g) => g.taxAmount != null) ? Math.round(sum("taxAmount") * 100) / 100 : fx(t.taxAmount);
  const grandTotal = priced && subTotal != null ? Math.round((Number(subTotal) + (Number(taxAmount) || 0)) * 100) / 100 : fx(t.grandTotal);
  const rateText = div ? `1 ${local} = ${rate} ${cur}` : `1 ${cur} = ${rate} ${local}`;
  return { ...input, currency: local, goods, totals: { ...t, subTotal, taxAmount, grandTotal }, bookedIn: tUi((input.lang || "en") as SupportedLanguage, "dgti.booked_in" as never, "Booked in {cur} at {rate}").replace("{cur}", cur).replace("{rate}", rateText).toUpperCase() } as TradeDocumentInput;
}

export function renderTaxInvoice(booked: TradeDocumentInput, flags: InvoiceTemplateFlags): string {
  const input = inLocalCurrency(booked);
  const d = prepareInvoiceData(input, flags);
  const lang = (input.lang || "en") as SupportedLanguage;
  // owner 29-Dec-2026: every label of this layout now comes from the central 5-language dictionary (dgti.* / dgtc.*)
  // and the sheet turns right-to-left in Urdu / Arabic / Persian / Pashto, so the whole paper is in ONE language.
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const W = (k: string, fb: string) => tUi(lang, `dgti.${k}` as never, fb);
  const WU = (k: string, fb: string) => W(k, fb).toUpperCase();
  const WE = (k: string, fb: string) => esc(W(k, fb));
  const dEn = d;
  const kgW = tUi(lang, "dgtc.kg" as never, "KG");
  const landscape = input.orientation === "landscape";
  const cur = d.currency || input.currency || "";
  const goods: TradeLineItem[] = input.goods || [];
  const totals = input.totals || {};
  const bank = input.bank || null;
  const br = input.branding;
  const seller = input.seller || {};
  const buyer = input.buyer || {};
  const transport = input.transport || null;
  const totalPacks = totals.totalPackages ?? goods.reduce((s, g) => s + (Number(g.packages) || 0), 0);
  const unitWord = goods[0]?.unit || "";
  const unitLabel = (unitWord || "UNIT").toUpperCase();
  // The rate is quoted per KG when a source line's amount equals net KG x rate; otherwise per the line's unit.
  const pricedLine = goods.find((g) => g.unitPrice != null && g.amount != null && Number(g.netWeight) > 0);
  const rateOnKg = !!pricedLine
    && Math.abs(Number(pricedLine.netWeight) * Number(pricedLine.unitPrice) - Number(pricedLine.amount))
      <= Math.max(1, Math.abs(Number(pricedLine.amount)) * 0.005);
  const rateLabel = rateOnKg ? kgW : unitLabel;
  // Sales and tax invoices carry the sample's headline; other document types keep their own title on the same layout.
  // Sales and tax invoices are titled SALES TAX INVOICE; every other document type shows its own name, centred.
  // owner 25-Dec-2026: Purchase Invoice and Import Invoice are the same paper with their own name; a sales tax invoice
  // keeps its headline; every other paper shows its own name (Sales Invoice, Export Invoice ...).
  const headline = input.docType === "tax_invoice"
    ? WU("sales_tax_invoice", "Sales Tax Invoice")
    : (dEn.docTitle || "INVOICE").toUpperCase();
  const netPerCarton = perPack(totals.totalNetWeight ?? goods.reduce((s, g) => s + (Number(g.netWeight) || 0), 0), totalPacks);
  const firstRate = goods.find((g) => g.unitPrice != null)?.unitPrice;
  const sumOf = (k: "netWeight" | "grossWeight") => (goods.some((g) => g[k] != null) ? goods.reduce((s, g) => s + (Number(g[k]) || 0), 0) : null);
  const totalNet = totals.totalNetWeight ?? sumOf("netWeight");
  const totalGross = totals.totalGrossWeight ?? sumOf("grossWeight");
  const totalQty = goods.some((g) => g.quantity != null) ? goods.reduce((s, g) => s + (Number(g.quantity) || 0), 0) : null;
  const zeroVatSingle = goods.length === 1 && (goods[0].taxAmount == null || Number(goods[0].taxAmount) === 0);
  // The bill's country decides the tax words: "VAT" / "TRN" in the UAE, "SALES TAX" / "NTN / STRN" in Pakistan,
  // "GST" / "GSTIN" in India (lib/tax/country-tax-terms.ts). Without them the UAE words are used, as before.
  const TAX = esc(String(input.taxTerms?.taxLabel || "VAT").toUpperCase());
  const TAXID = esc(String(input.taxTerms?.taxIdLabel || "TRN").toUpperCase());
  // owner 31-Dec-2026: a bill made in one currency and settled in another (a PKR bill on AED books) shows its frozen rate and
  // each line in the final currency, in the table and in the totals; each can be ticked off under Settings (the same
  // headings as the Office layout, so one tick serves both layouts). Local bills are already printed in local currency.
  const fxRate = Number(input.exchangeRate);
  const fxLocal = String(input.functionalCurrency || "").trim().toUpperCase();
  const fxForeign = input.tradeScope !== "local" && fxRate > 0 && fxRate !== 1 && !!fxLocal && fxLocal !== String(cur).toUpperCase();
  const fxDiv = !!input.exchangeRateDivides;
  const design = cleanFormDesign(flags.design);
  const colOff = (h: string) => !!design?.hideColumns?.some((x) => sameHeading(x, h));
  const lineOff = (h: string) => !!design?.hideLines?.some((x) => sameHeading(x, h));
  const fxHead = tUi(lang, "tdoc.exchange_rate" as never, "Exchange rate");
  const localHead = `${tUi(lang, "tdoc.col_final_amount" as never, "Final amount")} / ${fxLocal}`;
  const fxTotalLabel = tUi(lang, "tdoc.final_currency_total" as never, "Total in final currency");
  const showFxCol = fxForeign && !colOff(fxHead);
  const showLocalCol = fxForeign && !colOff(localHead);
  const lineLocal = (li: TradeLineItem) => (li.amount == null ? null : localLineAmount(li, fxRate, fxDiv));
  const localSum = goods.reduce((sum, li) => sum + (lineLocal(li) ?? 0), 0);
  const localGrand = totals.grandTotal != null ? localLineAmount({ amount: Number(totals.grandTotal) }, fxRate, fxDiv) : localSum;
  const fxText = fxDiv ? `1 ${fxLocal} = ${fxRate.toLocaleString("en-US", { maximumFractionDigits: 8 })} ${cur}` : `1 ${cur} = ${fxRate.toLocaleString("en-US", { maximumFractionDigits: 8 })} ${fxLocal}`;
  const vatTotalLabel = (zeroVatSingle ? W("total_tax_zero", "Total {tax} (0% on this item)") : W("total_tax", "Total {tax}")).replace("{tax}", TAX).toUpperCase();

  const goodsRows = goods.length
    ? goods.map((li, i) => {
        const packs = li.packages;
        const gPer = perPack(li.grossWeight, packs);
        const nPer = perPack(li.netWeight, packs);
        const vat = li.taxAmount == null ? NaN : Number(li.taxAmount);
        const finalAmt = (Number(li.amount) || 0) + (Number.isFinite(vat) ? vat : 0);
        return `<tr>
          <td class="c">${i + 1}</td>
          <td><div class="b">${dash(li.description)}</div>${isReal(li.brand) || isReal(li.size) ? `<div class="sm">${[isReal(li.brand) ? `${esc(tUi(lang, "dgtc.brand" as never, "Brand"))}: ${esc(String(li.brand))}` : "", isReal(li.size) ? `${esc(tUi(lang, "dgtc.size" as never, "Size"))}: ${esc(String(li.size))}` : ""].filter(Boolean).join(" · ")}</div>` : ""}</td>
          <td class="c">${dash(li.hsCode)}</td>
          <td class="c">${dash(li.origin)}</td>
          <td class="c">${isReal(packs) ? esc(num(packs)) : "—"}<br/>${dash(li.unit)}</td>
          <td class="c"><div class="lbl">${WU("gross", "Gross")}</div>${gPer !== null ? `${w3(gPer)} ${kgW}` : "—"}<div class="lbl">${WU("net", "Net")}</div>${nPer !== null ? `${w3(nPer)} ${kgW}` : "—"}</td>
          <td class="c"><div class="lbl">${WU("gross", "Gross")}</div>${li.grossWeight != null ? `${w3(li.grossWeight)} ${kgW}` : "—"}<div class="lbl">${WU("net", "Net")}</div>${li.netWeight != null ? `${w3(li.netWeight)} ${kgW}` : "—"}</td>
          <td class="r">${li.unitPrice != null ? esc(money(li.unitPrice)) : "—"}</td>
          <td class="r">${li.amount != null ? esc(money(li.amount)) : "—"}</td>
          <td class="c">${vatPctText(li)}<div class="sm">${Number.isFinite(vat) ? `${esc(cur)} ${esc(money(vat))}` : "—"}</div></td>
          <td class="r">${Number.isFinite(vat) ? esc(money(vat)) : "—"}</td>
          <td class="r b">${li.amount != null ? esc(money(finalAmt)) : "—"}</td>
          ${showFxCol ? `<td class="c" dir="ltr">${li.amount != null ? `${fxDiv ? "÷" : "×"} ${esc(fxRate.toLocaleString("en-US", { maximumFractionDigits: 8 }))}` : "—"}</td>` : ""}
          ${showLocalCol ? `<td class="r b">${lineLocal(li) != null ? esc(money(lineLocal(li))) : "—"}</td>` : ""}
        </tr>`;
      }).join("")
    : `<tr><td colspan="${12 + (showFxCol ? 1 : 0) + (showLocalCol ? 1 : 0)}" class="c">${WE("no_goods", "No goods lines on this transaction.")}</td></tr>`;

  const pricing = [
    totalPacks && netPerCarton !== null ? `${num(totalPacks)} ${unitWord} × ${w3(netPerCarton)} ${kgW} ${WU("net", "Net")}` : null,
    firstRate != null ? `${cur} ${money(firstRate)} ${WU("per", "Per")} ${rateLabel}` : null,
  ].filter(Boolean) as string[];
  const billDetails = [
    ...pricing, (input as { bookedIn?: string }).bookedIn, input.bookingReports?.final, input.bookingReports?.quantity,
    input.delivery?.paymentTerms ? `${tUi(lang, "dgtc.payment_terms" as never, "Payment Terms").toUpperCase()}: ${input.delivery.paymentTerms}` : null,
  ].filter(isReal).map((x) => String(x));

  // The Damaan group logo: the same on every page, in every country. The company block is the invoice's company.
  const logo = "/images/damaan-business-group-seal.svg";
  // A branch without a company profile falls back to its country name in the branding; that is never printed as the company.
  const companyName = br.legalName || (isReal(br.entityName) && br.entityName !== br.countryName ? br.entityName : null);
  const companyLines = [br.address, br.phone ? `${WU("tel", "Tel")}: ${br.phone}` : null, br.email, br.website, br.taxNumber ? `${TAXID}: ${br.taxNumber}` : null]
    .filter(isReal).map((x) => `<div>${esc(String(x))}</div>`).join("");
  const stamp = isReal(br.stampUrl) ? `<img class="stamp" src="${esc(br.stampUrl)}" alt="" />` : `<div class="stamp-empty">${tUi(lang, "dgtc.company_stamp" as never, "COMPANY STAMP")}</div>`;
  // a purchase (Purchase Booking, Local Purchase, any of its papers): seller = supplier, buyer = our branch company
  const isPurchaseInvoice = input.docType === "purchase_invoice" || input.txnKind === "purchase";
  const shipperName = seller.name || (isPurchaseInvoice ? seller.accountName : companyName);
  const shipperAddress = isPurchaseInvoice ? seller.address : seller.address || br.address;
  const shipperEmail = isPurchaseInvoice ? seller.email : seller.email || br.email;

  // one A4 sheet at least; taller content (long goods lists, Urdu / Arabic / Persian / Pashto lines) grows the sheet
  // instead of squeezing the goods table under the totals
  const pageH = landscape ? "210mm" : "297mm";
  const pageW = landscape ? "297mm" : "210mm";
  const rtlCss = isRtl ? `
    .page { direction: rtl; }
    .companydetails, .meta td.mv, table.tot td.n, table.tot td.words { text-align: right; }
    table.goods td.r, table.tot td.v, .corner { text-align: left; }
    table.goods th, table.goods td { font-family: 'Noto Naskh Arabic', 'Noto Nastaliq Urdu', Arial, sans-serif; }` : "";
  const style = `
    body { background: #fff; color: #000; font-family: 'Times New Roman', Georgia, serif; font-size: 9pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .page { width: ${pageW}; min-height: ${pageH}; margin: 0 auto; padding: 6mm 8mm; box-sizing: border-box; display: flex; flex-direction: column; position: relative; }
    .companyhead { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; min-height: 30mm; }
    .leftblock { width: 58%; display: flex; align-items: flex-start; gap: 8px; }
    .qr { text-align: center; font-family: Arial, Helvetica, sans-serif; font-size: 6.5pt; font-weight: 700; flex: 0 0 auto; background: #fff; padding: 2mm; }
    .qr svg { width: 24mm; height: 24mm; display: block; }
    .companydetails { font-size: 8.5pt; line-height: 1.35; text-align: left; }
    .companydetails .cname { font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; font-weight: 700; color: #0b4f9c; }
    .centerlogo { width: 20%; text-align: center; }
    .logo { max-height: 12mm; max-width: 100%; }
    /* The group logo as a large, faded background in the centre of the page; the content sits above it. */
    .watermark { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); width: 120mm; max-width: 80%; opacity: .09; pointer-events: none; z-index: 0; }
    .page > *:not(.watermark) { position: relative; z-index: 1; }
    .rightblock { width: 20%; }
    .corner { text-align: right; font-family: Arial, Helvetica, sans-serif; font-size: 12pt; font-weight: 700; letter-spacing: .3px; }
    table.frame { width: 100%; border-collapse: collapse; }
    table.frame td { border: 1px solid #000; padding: 4px 6px; vertical-align: top; }
    .title { font-family: Arial, Helvetica, sans-serif; font-size: 17pt; font-weight: 700; text-align: center; letter-spacing: .3px; }
    .orig { font-size: 8pt; font-weight: 700; text-align: center; }
    .v { font-size: 9pt; }
    .meta td { border: none; border-bottom: 1px solid #000; padding: 4px 6px; }
    .meta td.mk { font-size: 8pt; font-weight: 700; }
    .meta td.mv { font-size: 9pt; text-align: left; }
    .sec { font-weight: 700; font-size: 8pt; text-transform: uppercase; }
    .goods-wrap { display: block; margin-top: 5px; }
    table.goods { width: 100%; border-collapse: collapse; font-size: 8pt; }
    table.goods th, table.goods td { border: 1px solid #000; padding: 4px 4px; vertical-align: middle; color: #000; }
    table.goods th { font-size: 7pt; font-weight: 800; text-align: center; text-transform: uppercase; background: #f8fafc; }
    table.goods td { font-weight: 600; color: #000; }
    table.goods td.r { text-align: right; } table.goods td.c { text-align: center; } table.goods td.b { font-weight: 800; }
    .lbl { font-size: 6.5pt; font-weight: 700; }
    .sm { font-size: 7pt; font-weight: 700; }
    table.tot { border-collapse: collapse; width: 100%; font-size: 8.5pt; }
    table.tot td { padding: 3px 6px; border: none; }
    table.tot td.n { text-align: left; font-weight: 700; }
    table.tot td.v { text-align: right; font-weight: 700; }
    table.tot tr.fin td { font-size: 9pt; border-top: 1px solid #000; }
    .bank p { margin: 2px 0; font-size: 8.3pt; line-height: 1.3; min-height: 1.3em; } html[lang="ur"] .bank p { line-height: 1.75; }
    .stamp { display: block; margin: 4px auto 0; max-height: 120px; max-width: 170px; }
    .stamp-empty { height: 110px; border: 1px dashed #666; text-align: center; line-height: 110px; font-size: 7pt; color: #666; margin-top: 4px; }
    .foot { margin-top: 4px; font-size: 7.5pt; display: flex; justify-content: space-between; gap: 6px; border-top: 1px solid #aaa; padding-top: 3px; }
    .notes { font-size: 8pt; margin-top: 4px; }
    .bottom { flex: 0 0 auto; }
    /* owner 25-Dec-2026: the goods table grows to the bottom of the sheet; totals, bank and notes stand at the foot */
    .goods-wrap { flex: 1 1 auto; display: flex; flex-direction: column; }
    table.goods { flex: 1 1 auto; height: 100%; }
    table.goods tr.fill td { height: 100%; }
    table.goods tfoot td { background: #000; color: #fff; font-weight: 800; font-size: 7.5pt; }
    table.tot tr.line td { border-bottom: 1px solid #000; }
    table.tot tr.grand td { background: #000; color: #fff; font-size: 10pt; font-weight: 800; }
    table.tot td.words { font-size: 7.5pt; font-weight: 400; text-align: left; }
    /* Phone screens (the public link is scanned on a phone): the page reflows to the screen width and the goods table scrolls sideways. */
    @media screen and (max-width: 640px) {
      .page { width: 100%; height: auto; padding: 4mm; }
      .goods-wrap { overflow-x: auto; }
      table.goods { min-width: 720px; height: auto; }
      .companyhead { flex-direction: column; }
      .leftblock, .centerlogo, .rightblock { width: 100%; }
      .centerlogo { text-align: center; }
    }
    ${rtlCss}
  `;

  const body = `
    <div class="page">
      <img class="watermark" src="${esc(logo)}" alt="" />
      <div class="companyhead">
        <div class="leftblock">
          ${isReal(input.publicUrl) ? `<div class="qr">${invoiceQrSvg(String(input.publicUrl), 90)}<div>${WU("scan", "Scan to view")}</div></div>` : ""}
          <div class="companydetails">
            ${companyName ? `<div class="cname">${esc(String(companyName))}</div>` : ""}
            ${companyLines}
          </div>
        </div>
        <div class="centerlogo"></div>
        <div class="rightblock"><div class="corner">${input.docType === "tax_invoice" ? WU("tax_invoice", "Tax Invoice") : ""}</div></div>
      </div>

      <table class="frame" style="margin-top:4px">
        <tr>
          <td style="width:26%"></td>
          <td style="width:48%;text-align:center"><div class="title">${esc(headline)}</div></td>
          <td style="width:26%"><div class="orig">${esc(tUi(lang, "dgtc.original_for" as never, "ORIGINAL FOR"))}<br/>${esc(tUi(lang, "dgtc.recipient" as never, "RECIPIENT"))}</div></td>
        </tr>
        <tr>
          <td style="width:50%">
            <div class="sec">${isPurchaseInvoice || input.tradeScope === "local" ? `${W("seller", "Seller")}:` : `${W("shipper", "Shipper")}:`}</div>
            <div class="v"><b>${dash(shipperName)}</b></div>
            ${seller.accountCode || seller.accountName ? `<div class="v" style="font-size:8pt;color:#1e3a8a;font-weight:700">${WE("account_abbr", "A/C")}: ${esc([seller.accountCode, seller.accountName && seller.accountName !== shipperName ? seller.accountName : null].filter(Boolean).join(" — "))}</div>` : ""}
            ${isReal(shipperAddress) ? `<div class="v">${esc(shipperAddress)}</div>` : ""}
            ${isPurchaseInvoice && isReal(seller.phone) ? `<div class="v">${WU("tel", "Tel")}: ${esc(seller.phone)}</div>` : ""}
            ${isPurchaseInvoice && isReal(seller.taxId) ? `<div class="v">${TAXID}: ${esc(seller.taxId)}</div>` : ""}
            ${isReal(shipperEmail) ? `<div class="v">${esc(tUi(lang, "dgtc.email" as never, "Email").toUpperCase())}: ${esc(shipperEmail)}</div>` : ""}
          </td>
          <td colspan="2" style="padding:0">
            <table class="meta" style="width:100%;border-collapse:collapse">
              <tr><td class="mk" style="width:50%">${input.docType === "tax_invoice" ? `${WE("tax_invoice_no", "Tax Invoice No")}:` : `${WE("invoice_bill_no", "Invoice / Bill No")}:`}</td><td class="mv">${dash(input.docNo)}</td><td class="mk">${esc(tUi(lang, "dgtc.date" as never, "Date"))}:</td><td class="mv">${dmy(input.docDate)}</td></tr>
              <tr><td class="mk">${esc(tUi(lang, "dgtc.invoice_no" as never, "Invoice No."))}:</td><td class="mv">${dash(input.referenceNos?.invoice)}</td><td class="mk">${WE("invoice_date", "Invoice Date")}:</td><td class="mv">${dmy(input.docDate)}</td></tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="width:50%">
            <div class="sec">${isPurchaseInvoice || input.tradeScope === "local" ? `${W("buyer", "Buyer")}:` : `${W("consignee_notify", "Consignee (Notify Party)")}:`}</div>
            <div class="v"><b>${dash(buyer.name)}</b></div>
            ${buyer.accountCode || buyer.accountName ? `<div class="v" style="font-size:8pt;color:#1e3a8a;font-weight:700">${WE("account_abbr", "A/C")}: ${esc([buyer.accountCode, buyer.accountName && buyer.accountName !== buyer.name ? buyer.accountName : null].filter(Boolean).join(" — "))}</div>` : ""}
            ${isReal(buyer.accountNumber) && buyer.accountNumber !== buyer.accountCode ? `<div class="v">${WE("account_no", "Account No")}: ${esc(buyer.accountNumber)}</div>` : ""}
            ${isReal(buyer.address) ? `<div class="v">${esc(buyer.address)}</div>` : ""}
            ${isReal(buyer.phone) ? `<div class="v">${WU("tel", "Tel")}: ${esc(buyer.phone)}</div>` : ""}
            ${isReal(buyer.email) ? `<div class="v">${esc(tUi(lang, "dgtc.email" as never, "Email").toUpperCase())}: ${esc(buyer.email)}</div>` : ""}
            ${isReal(buyer.registrationNumber) ? `<div class="v">${WE("registration_no", "Registration No")}: ${esc(buyer.registrationNumber)}</div>` : ""}
            ${isReal(buyer.taxId) ? `<div class="v">${TAXID}: ${esc(buyer.taxId)}</div>` : ""}
          </td>
          <td style="width:25%">
            <div class="sec">${esc(tUi(lang, "dgtc.place_delivery" as never, "Place of Delivery"))}:</div>
            <div class="v">${dash(transport?.placeOfDelivery || input.delivery?.deliveryTerms)}</div>
          </td>
          <td style="width:25%">
            <div class="sec">${esc(tUi(lang, "dgtc.final_destination" as never, "Final Destination"))}:</div>
            <div class="v">${dash(transport?.finalDestination)}</div>
          </td>
        </tr>
      </table>

      <div class="goods-wrap">
        <table class="goods">
          <thead><tr>
            <th style="width:4%">${WE("sr", "S#")}</th>
            <th style="width:17%">${esc(WU("goods_brand_size", "Goods · Brand · Size"))}</th>
            <th style="width:7%">${esc(tUi(lang, "dgtc.hs_code" as never, "HS Code"))}</th>
            <th style="width:7%">${esc(tUi(lang, "dgtc.origin" as never, "Origin"))}</th>
            <th style="width:8%">${WE("quantity_unit", "Quantity / Unit")}</th>
            <th style="width:11%">${WE("per_carton", "Per carton")}<br/>${WE("gross_net", "Gross / Net")}</th>
            <th style="width:12%">${WE("total_weight", "Total weight")}<br/>${WE("gross_net", "Gross / Net")}</th>
            <th style="width:7%">${WE("rate", "Rate")}<br/>${esc(cur)}/${esc(rateLabel)}</th>
            <th style="width:8%">${WE("amount", "Amount")}<br/>${esc(cur)}</th>
            <th style="width:6%">${TAX} %</th>
            <th style="width:6%">${TAX}<br/>${esc(cur)}</th>
            <th style="width:8%">${WE("final_col", "Final")}<br/>${esc(cur)}</th>
            ${showFxCol ? `<th style="width:6%">${esc(fxHead)}</th>` : ""}
            ${showLocalCol ? `<th style="width:9%">${esc(tUi(lang, "tdoc.col_final_amount" as never, "Final amount"))}<br/>${esc(fxLocal)}</th>` : ""}
          </tr></thead>
          <tbody>${goodsRows}<tr class="fill">${"<td></td>".repeat(12 + (showFxCol ? 1 : 0) + (showLocalCol ? 1 : 0))}</tr></tbody>
          <tfoot><tr>
            <td colspan="4" class="b">${esc(tUi(lang, "dgtc.total" as never, "TOTAL"))}</td>
            <td class="c b">${isReal(totalPacks) ? `${esc(num(totalPacks))} ${esc(unitWord)}` : "—"}</td>
            <td></td>
            <td class="c b">${totalNet != null ? `${w3(totalNet)} ${kgW}` : "—"}</td>
            <td></td>
            <td class="r b">${totals.subTotal != null ? esc(money(totals.subTotal)) : "—"}</td>
            <td></td>
            <td class="r b">${totals.taxAmount != null ? esc(money(totals.taxAmount)) : "—"}</td>
            <td class="r b">${totals.grandTotal != null ? esc(money(totals.grandTotal)) : "—"}</td>
            ${showFxCol ? "<td></td>" : ""}
            ${showLocalCol ? `<td class="r b">${localGrand != null ? esc(money(localGrand)) : "—"}</td>` : ""}
          </tr></tfoot>
        </table>
      </div>

      <div class="bottom">
        <table class="frame" style="margin-top:4px">
          <tr>
            <td style="width:55%;padding:0">
              <div style="padding:4px 6px;border-bottom:1px solid #000">
                <div class="sec">${WE("bill_details", "Bill details")}:</div>
                ${billDetails.length ? billDetails.flatMap((p) => String(p).split(/\n+/)).filter((l) => l.trim()).map((l) => `<div class="v" dir="auto" style="unicode-bidi:plaintext">${esc(l)}</div>`).join("") : `<div class="v">—</div>`}
              </div>
              <div class="bank" style="padding:4px 6px">
                <div class="sec">${WE("bank_details", "Bank details")}:</div>
                ${isReal(bank?.accountTitle) ? `<p><b>${esc(String(bank?.accountTitle))}</b></p>` : ""}
                <p><b>${esc(W("bank", "Bank").toUpperCase())}:</b> ${val(bank?.bankName)}${isReal(bank?.bankAddress || bank?.branchName) ? `, ${val(bank?.bankAddress || bank?.branchName)}` : ""}</p>
                <p><b>${esc(W("beneficiary", "Beneficiary").toUpperCase())}:</b> ${val(bank?.accountTitle)}</p>
                <p><b>${esc(W("account_no", "Account No").toUpperCase())}:</b> ${val(bank?.accountNumber)}</p>
                <p><b>${esc(W("iban_no", "IBAN No").toUpperCase())}:</b> ${val(bank?.iban)}</p>
                <p><b>${esc(W("swift_code", "SWIFT Code").toUpperCase())}:</b> ${val(bank?.swift)} · <b>${esc(W("charges", "Charges").toUpperCase())}:</b> ${esc(W("remitter", "Remitter").toUpperCase())}</p>
              </div>
            </td>
            <td style="width:45%;padding:0">
              <table class="tot">
                <tr><td class="n">${esc(tUi(lang, "dgtc.total_quantity" as never, "Total Quantity").toUpperCase())}</td><td class="v">${totalQty != null ? `${esc(num(totalQty))} ${esc(unitWord)}` : isReal(totalPacks) ? `${esc(num(totalPacks))} ${esc(unitWord)}` : "—"}</td></tr>
                <tr><td class="n">${esc(W("gross_weight", "Gross weight").toUpperCase())}</td><td class="v">${totalGross != null ? `${w3(totalGross)} ${kgW}` : "—"}</td></tr>
                <tr class="line"><td class="n">${esc(W("net_weight", "Net weight").toUpperCase())}</td><td class="v">${totalNet != null ? `${w3(totalNet)} ${kgW}` : "—"}</td></tr>
                <tr><td class="n">${esc(W("total_amount_before", "Total amount (before {tax})").replace("{tax}", String(input.taxTerms?.taxLabel || "VAT")).toUpperCase())}</td><td class="v">${esc(cur)} ${totals.subTotal != null ? esc(money(totals.subTotal)) : "—"}</td></tr>
                <tr><td class="n">${esc(vatTotalLabel)}</td><td class="v">${esc(cur)} ${totals.taxAmount != null ? esc(money(totals.taxAmount)) : "—"}</td></tr>
                <tr class="grand"><td class="n">${esc(W("final_amount", "Final amount").toUpperCase())}</td><td class="v">${esc(cur)} ${totals.grandTotal != null ? esc(money(totals.grandTotal)) : "—"}</td></tr>
                ${fxForeign && !lineOff(fxHead) ? `<tr><td class="n">${esc(fxHead.toUpperCase())}</td><td class="v" dir="ltr">${esc(fxText)}</td></tr>` : ""}
                ${fxForeign && !lineOff(fxTotalLabel) && localGrand != null ? `<tr class="grand"><td class="n">${esc(fxTotalLabel.toUpperCase())}</td><td class="v">${esc(fxLocal)} ${esc(money(localGrand))}</td></tr>` : ""}
                ${dEn.amountInWords ? `<tr><td colspan="2" class="words">${esc(String(dEn.amountInWords))}</td></tr>` : ""}
              </table>
              <div style="border-top:1px solid #000;padding:3px 6px">
                <div class="sec">${WE("stamp_signature", "Company stamp & signature")}</div>
                ${stamp}
              </div>
            </td>
          </tr>
          <tr>
            <td colspan="2">
              <div class="notes"><b>${esc(W("notes", "Notes").toUpperCase())}:</b> ${(isReal(input.notes) ? [esc(String(input.notes))] : STANDARD_NOTE_KEYS.map(([k, fb]) => esc(tUi(lang, k as never, fb).toUpperCase()))).join("<br/>")}</div>
            </td>
          </tr>
        </table>

        <div class="foot">
          ${[br.address, br.phone, br.email, br.website].filter(isReal).map((v) => `<span>${esc(String(v))}</span>`).join("")}
        </div>
      </div>
    </div>
  `;

  return withSettingLines(documentShell({
    lang, dir: isRtl ? "rtl" : "ltr", title: headline, docNo: input.docNo, docTitle: headline,
    brandName: dEn.brandName, stamp: dEn.stamp, orientation: landscape ? "landscape" : "portrait", style, body,
    autoPrint: input.autoPrint, pageLabel: dEn.pageLabel, ofLabel: dEn.ofLabel,
  }), fxForeign ? [fxHead, fxTotalLabel] : []);
}
