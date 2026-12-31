/**
 * DGT Purchase / Sales Contract — two sheets (owner 25-Dec-2026, approved design "Purchase-Contract-2-Pages").
 * Sheet 1: "PURCHASE CONTRACT" (or "SALES CONTRACT") with "PROFORMA INVOICE" under it, seller / buyer, contract details,
 * goods and the commercial terms. Sheet 2: the booking's own step reports (loading, goods, payment, final), the contract
 * summary and both signatures. Every value comes from the bill; a value the bill does not carry prints as a dash.
 * The company on top is the bill's branch company. A purchase: seller = supplier, buyer = our company; a sale the other way.
 */
import { formatReportText, REPORT_BLOCK_CSS } from "./booking-reports-block";
import type { TradeDocumentInput, TradeLineItem } from "@/lib/reports/trade-documents/types";
import type { InvoiceTemplateFlags } from "./types";
import { esc, prepareInvoiceData, documentShell, money, num, isReal } from "./shared";
import { inLocalCurrency } from "./tax-invoice";
import { t as tUi } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";

const dash = (v: unknown) => (isReal(v) ? esc(String(v)) : "—");
const dmy = (v: string | null | undefined) => {
  if (!v) return "—";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return esc(String(v));
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
};
const w3 = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export function renderDgtContract(booked: TradeDocumentInput, flags: InvoiceTemplateFlags): string {
  const input = inLocalCurrency(booked);
  const lang = (input.lang || "en") as SupportedLanguage;
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const L = (k: string, fb: string) => tUi(lang, `dgtc.${k}` as never, fb);
  const LE = (k: string, fb: string) => esc(L(k, fb));
  const dEn = prepareInvoiceData({ ...input, lang }, flags);
  const purchase = input.txnKind === "purchase";
  const title = purchase ? L("purchase_contract", "PURCHASE CONTRACT") : L("sales_contract", "SALES CONTRACT");
  const br = input.branding;
  const company = br.legalName || br.entityName || "";
  const cur = dEn.currency || input.currency || "";
  const goods: TradeLineItem[] = input.goods || [];
  const t = input.totals || {};
  const tr = input.transport || {};
  const rep = input.bookingReports || {};
  const seller = input.seller || {};
  const buyer = input.buyer || {};
  const sum = (k: "packages" | "netWeight" | "grossWeight") => (goods.some((g) => g[k] != null) ? goods.reduce((s, g) => s + (Number(g[k]) || 0), 0) : null);
  const packs = t.totalPackages ?? sum("packages");
  const net = t.totalNetWeight ?? sum("netWeight");
  const gross = t.totalGrossWeight ?? sum("grossWeight");
  const unit = String(goods[0]?.unit || "").toUpperCase();
  const kgNet0 = esc(L("kg_net", "KG net"));
  const amt = (v: number | null | undefined) => (v == null ? "—" : `${esc(cur)} ${esc(money(v))}`);
  const contractNo = input.referenceNos?.contract || input.docNo;
  const logo = isReal(br.logoUrl) ? `<img class="logo" src="${esc(br.logoUrl)}" alt="" />` : "";
  const stamp = isReal(br.stampUrl) ? `<img class="st-img" src="${esc(br.stampUrl)}" alt="" />` : `<span class="st">${LE("company_stamp", "COMPANY STAMP")}</span>`;
  const contact = [br.address, br.phone, br.email].filter(isReal).map((x) => esc(String(x))).join(" &nbsp;|&nbsp; ");
  const taxId = input.taxTerms?.taxIdLabel || "TRN";
  const kgW = L("kg", "KG");
  const party = (p: typeof seller) => `<b>${dash(p.name || p.accountName)}</b>
    ${isReal(p.address) ? `<br/>${esc(String(p.address))}` : ""}
    ${isReal(p.taxId) ? `<br/>${esc(taxId)}: ${esc(String(p.taxId))}` : ""}
    ${isReal(p.accountCode) ? `<br/>A/C: ${esc(String(p.accountCode))}${isReal(p.accountName) && p.accountName !== p.name ? ` — ${esc(String(p.accountName))}` : ""}` : ""}
    ${isReal(p.phone) ? `<br/>${LE("phone", "Phone")}: ${esc(String(p.phone))}` : ""}${isReal(p.email) ? `<br/>${LE("email", "Email")}: ${esc(String(p.email))}` : ""}`;
  const kv = (rows: Array<[string, unknown]>) => rows.map(([k, v]) => `<div>${esc(k)}</div><div>:</div><div>${typeof v === "string" && v.startsWith("<") ? v : dash(v)}</div>`).join("");
  // Reports print with their own lines and numbered points (owner 31-Dec-2026). With a columns / grid / timeline layout
  // chosen in the print window they move to their own sheet (withReportsAnnex), so the steps stay short.
  const reportsOnOwnSheet = ["columns", "grid", "timeline"].includes(String(input.reportsLayout ?? ""));
  const remark = (v: unknown) => reportsOnOwnSheet || !isReal(v) || !String(v).trim() ? "" : `<div class="rm"><b>${LE("remarks", "Remarks")}:</b><span class="brx">${formatReportText(String(v))}</span></div>`;

  // the price is per KG when price × net weight gives the amount (as on the DGT invoice), else per package
  const perUnit = (g: TradeLineItem) => {
    const byKg = g.unitPrice != null && g.amount != null && Number(g.netWeight) > 0
      && Math.abs(Number(g.netWeight) * Number(g.unitPrice) - Number(g.amount)) <= Math.max(1, Math.abs(Number(g.amount)) * 0.005);
    return byKg ? kgW : String(g.unit || "UNIT").toUpperCase();
  };
  const goodsRows = goods.map((g) => {
    const spec = [isReal(g.brand) ? `${LE("brand", "Brand")}: ${esc(String(g.brand))}` : "", isReal(g.size) ? `${LE("size", "Size")}: ${esc(String(g.size))}` : "",
      isReal(g.origin) ? `${LE("origin", "Origin")}: ${esc(String(g.origin))}` : "", isReal(g.hsCode) ? `${LE("hs", "HS")} ${esc(String(g.hsCode))}` : ""].filter(Boolean).join("<br/>");
    const kgNet = esc(L("kg_net", "KG net"));
    const packing = g.packages != null ? `${esc(num(g.packages))} ${esc(String(g.unit || ""))}${g.netWeight != null && Number(g.packages) ? ` × ${w3(Number(g.netWeight) / Number(g.packages))} ${kgNet}` : ""}` : "—";
    return `<tr>
      <td class="l"><b class="gn">${dash(g.description)}</b>${spec ? `<br/>${spec}` : ""}</td>
      <td>${g.quantity != null ? `${esc(num(g.quantity))} ${esc(String(g.unit || ""))}` : g.packages != null ? `${esc(num(g.packages))} ${esc(String(g.unit || ""))}` : "—"}</td>
      <td>${packing}</td>
      <td>${isReal(input.delivery?.incoterms) ? `${esc(String(input.delivery?.incoterms))}<br/>` : ""}<b class="big">${g.unitPrice != null ? `${esc(cur)} ${esc(money(g.unitPrice))} / ${esc(perUnit(g))}` : "—"}</b></td>
      <td><b class="big">${amt(g.amount)}</b></td>
    </tr>`;
  }).join("");

  const terms: Array<[string, unknown]> = [
    [L("payment_terms", "Payment Terms"), input.delivery?.paymentTerms],
    [L("shipment_terms", "Shipment Terms"), [tr.mode, tr.portOfLoading && `${L("from", "from")} ${tr.portOfLoading}`, tr.portOfDischarge && `${L("to", "to")} ${tr.portOfDischarge}`].filter(isReal).join(" ") || input.delivery?.deliveryTerms],
    [L("quality_packing", "Quality & Packing"), L("packed_ok", "Goods packed in good order and condition, as per the goods details above.")],
    [L("documents", "Documents"), L("docs_list", "Packing List, Commercial Invoice, Bill of Lading, Certificate of Origin.")],
    [L("dispute", "Dispute & Jurisdiction"), L("dispute_text", "Mutual settlement and the applicable law of the seller's country.")],
  ];

  const header = `<div class="hd">${logo}<div class="co"><b>${esc(company)}</b>${isReal(br.taxNumber) ? `<i>${esc(taxId)}: ${esc(String(br.taxNumber))}</i>` : ""}<span>${contact}</span></div></div>`;
  const page1 = `<div class="page sheet"><div class="cor c1"></div><div class="cor c2"></div><div class="cor c3"></div><div class="cor c4"></div>
    ${header}
    <div class="tband"><div class="t"><b>${title}</b><small>${LE("proforma", "PROFORMA INVOICE")}</small></div><div class="o">${LE("original_for", "ORIGINAL FOR")}<br/>${LE("recipient", "RECIPIENT")}<em>${LE("page1", "PAGE 1 OF 2")}</em></div></div>
    <div class="two"><div>
      <div class="bx"><div class="bh"><i></i>${purchase ? LE("seller_exporter", "SELLER / EXPORTER") : LE("seller_shipper", "SELLER / SHIPPER")}</div><div class="bb">${party(seller)}</div></div>
      <div class="bx" style="margin-top:3mm"><div class="bh"><i></i>${LE("buyer_consignee", "BUYER / CONSIGNEE")}</div><div class="bb">${party(buyer)}
        ${isReal(tr.placeOfDelivery) ? `<br/><b>${LE("place_delivery", "Place of Delivery")}:</b> ${esc(String(tr.placeOfDelivery))}` : ""}
        ${isReal(tr.finalDestination) ? `<br/><b>${LE("final_destination", "Final Destination")}:</b> ${esc(String(tr.finalDestination))}` : ""}</div></div>
    </div>
    <div class="bx"><div class="bh"><i></i>${LE("contract_details", "CONTRACT DETAILS")}</div><div class="kv">${kv([
      [L("contract_no", "Contract No."), contractNo], [L("date", "Date"), dmy(input.docDate)], [L("invoice_no", "Invoice No."), input.referenceNos?.invoice || input.docNo],
      [L("booking_no", "Booking No."), input.referenceNos?.booking || input.referenceNos?.po || input.referenceNos?.so], [L("currency", "Currency"), cur],
      [L("port_loading", "Port of Loading"), tr.portOfLoading], [L("port_discharge", "Port of Discharge"), tr.portOfDischarge],
    ])}</div></div></div>
    <div class="gt"><div class="bx gh"><div class="bh"><i></i>${LE("goods_details", "GOODS DETAILS")}</div></div>
      <table><thead><tr><th>${LE("th1", "1. Commodity & Specification")}</th><th>${LE("th2", "2. Quantity")}</th><th>${LE("th3", "3. Packing")}</th><th>${LE("th4", "4. Unit price & Terms")}</th><th>${LE("th5", "5. Amount")}</th></tr></thead>
      <tbody>${goodsRows}<tr class="fill"><td></td><td></td><td></td><td></td><td></td></tr>
      <tr class="f"><td class="l">${LE("total", "TOTAL")}</td><td>${packs != null ? `${esc(num(packs))} ${esc(unit)}` : "—"}</td><td>${net != null ? `${w3(net)} ${kgNet0}` : "—"}</td><td></td><td>${amt(t.grandTotal ?? t.subTotal)}</td></tr></tbody></table></div>
    ${dEn.amountInWords ? `<div class="words">${esc(String(dEn.amountInWords))}</div>` : ""}
    <div class="bx terms"><div class="bh"><i></i>${LE("terms_conditions", "COMMERCIAL TERMS & CONDITIONS")}</div>
      ${terms.map(([k, v], i) => `<div class="it"><span class="n">${i + 1}</span><b>${esc(k)}</b>:<span>${dash(v)}</span></div>`).join("")}</div>
  </div>`;

  const paid = t.advanceAmount ?? null;
  const page2 = `<div class="page page-2 sheet">
    <div class="hd2">${logo}<div class="co l"><b>${esc(company)}</b><span>${contact}</span></div><div class="cn"><b>${LE("contract_no", "Contract No.")}:</b> ${dash(contractNo)}<br/><b>${LE("date", "Date")}:</b> ${dmy(input.docDate)}</div></div>
    <div class="step"><div class="sh"><b>${LE("step1", "STEP 1")}</b>${LE("loading_report", "LOADING REPORT")}</div><div class="sk">${kv([
      [L("loading_country", "Loading Country"), tr.loadingCountry], [L("loading_place", "Loading Place"), tr.portOfLoading], [L("loading_date", "Loading Date"), tr.etd ? dmy(tr.etd) : null],
      [L("transport_line", "Transport / Line"), [tr.mode, tr.shippingLine].filter(isReal).join(" · ")], [L("vessel_bl", "Vessel / BL"), [tr.vessel, tr.blNumber].filter(isReal).join(" · ")],
    ])}</div>${remark(rep.loading)}</div>
    <div class="step"><div class="sh"><b>${LE("step2", "STEP 2")}</b>${LE("goods_report", "GOODS REPORT")}</div><div class="sk">${kv([
      [L("total_items", "Total Items"), String(goods.length)], [L("total_packages", "Total Packages"), packs != null ? `${num(packs)} ${unit}` : null],
      [L("total_net", "Total Net Weight"), net != null ? `${w3(net)} ${kgW}` : null], [L("total_gross", "Total Gross Weight"), gross != null ? `${w3(gross)} ${kgW}` : null],
      [L("hs_code", "HS Code"), goods.map((g) => g.hsCode).filter(isReal).join(", ")],
      [L("commodity_origin", "Commodity / Origin"), goods.map((g) => [g.description, g.origin].filter(isReal).join(" · ")).filter(Boolean).join(", ")],
    ])}</div>${remark(rep.quantity)}</div>
    <div class="step"><div class="sh"><b>${LE("step3", "STEP 3")}</b>${LE("payment_report", "PAYMENT & SETTLEMENT REPORT")}</div><div class="sk">${kv([
      [L("payment_terms", "Payment Terms"), input.delivery?.paymentTerms], [L("total_amount", "Total Amount"), amt(t.grandTotal ?? t.subTotal)],
      [L("advance_paid", "Advance / Paid"), paid != null ? amt(paid) : null], [L("balance", "Balance"), t.balanceAmount != null ? amt(t.balanceAmount) : null],
    ])}</div>${remark(rep.payment)}</div>
    <div class="step"><div class="sh"><b>${LE("final", "FINAL")}</b>${LE("final_report", "REPORT (CONTRACT SUMMARY)")}</div><div class="sk">${kv([
      [L("contract_no_date", "Contract No / Date"), `${contractNo || "—"} · ${dmy(input.docDate)}`], [L("total_quantity", "Total Quantity"), packs != null ? `${num(packs)} ${unit}` : null],
      [L("net_gross", "Net / Gross Weight"), net != null || gross != null ? `${net != null ? w3(net) : "—"} / ${gross != null ? w3(gross) : "—"} ${kgW}` : null],
      [L("total_amount", "Total Amount"), amt(t.grandTotal ?? t.subTotal)], [L("documents", "Documents"), L("docs_short", "CI, PL, BL, COO")],
    ])}</div>${remark(rep.final)}</div>
    <div class="grow"></div>
    <div class="sig"><div>${purchase ? stamp : ""}<b>${LE("for_buyer", "FOR BUYER")}</b><br/><b>${dash(buyer.name || buyer.accountName)}</b><br/><br/>______________________<br/>${LE("auth_sig", "AUTHORIZED SIGNATURE")}<div class="nm">${LE("name", "Name")}:<br/>${LE("designation", "Designation")}:<br/>${LE("date", "Date")}:</div></div>
      <div>${purchase ? "" : stamp}<b>${LE("for_seller", "FOR SELLER")}</b><br/><b>${dash(seller.name || seller.accountName)}</b><br/><br/>______________________<br/>${LE("auth_sig", "AUTHORIZED SIGNATURE")}<div class="nm">${LE("name", "Name")}:<br/>${LE("designation", "Designation")}:<br/>${LE("date", "Date")}:</div></div></div>
    <div class="foot">${LE("page2", "Page 2 of 2")}</div>
  </div>`;

  const style = `
    body { background: #e2e8f0; color: #0f1e3d; font-family: Georgia, "Times New Roman", serif; }
    .wrap { display: flex; flex-direction: column; align-items: center; padding: 14px; }
    .page.sheet { width: 210mm; min-height: 297mm; height: 297mm; background: #fff; position: relative; padding: 8mm 9mm; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 8px 24px #0003; }
    @media print { .page.sheet { height: 273mm; min-height: 0; } }
    .page.page-2.sheet { height: auto; overflow: visible; } @media print { .page.page-2.sheet { height: auto; min-height: 273mm; } }
    ${REPORT_BLOCK_CSS}
    .rm .brx { font-size: 8.5pt; } .rm span.brx { display: block; } .rm .brx li { margin: 0 0 .8mm; line-height: 1.35; } .rm .brx ol, .rm .brx p { margin-top: 0; }
    .cor { position: absolute; width: 30mm; height: 30mm; background: linear-gradient(135deg,#0b2a5c 0 45%,#c9a227 45% 52%,transparent 52%); }
    .c1 { left: 0; top: 0; } .c2 { right: 0; top: 0; transform: scaleX(-1); } .c3 { left: 0; bottom: 0; transform: scaleY(-1); width: 15mm; height: 15mm; } .c4 { right: 0; bottom: 0; transform: scale(-1); width: 15mm; height: 15mm; }
    .hd { display: flex; align-items: center; gap: 5mm; justify-content: center; position: relative; z-index: 1; }
    .logo { width: 24mm; height: 24mm; object-fit: contain; }
    .co { text-align: center; } .co b { display: block; font: 900 20pt Arial; color: #0b2a5c; } .co i { display: block; font: 700 9pt Arial; font-style: normal; color: #0b2a5c; border-top: 2px solid #c9a227; margin: 1mm 12mm; padding-top: 1mm; } .co span { font: 8.5pt Arial; }
    .co.l { text-align: left; flex: 1; } .co.l b { font-size: 16pt; }
    .tband { margin-top: 4mm; background: #0b2a5c; border: 3px solid #c9a227; border-radius: 3mm; color: #fff; display: flex; align-items: center; padding: 2.5mm 5mm; }
    .tband .t { flex: 1; text-align: center; } .tband .t b { display: block; font: 900 24pt Georgia; letter-spacing: 1px; } .tband .t small { display: block; font: 800 10pt Arial; color: #f5d77a; letter-spacing: 3px; }
    .tband .o { border-left: 2px solid #c9a227; padding-left: 4mm; font: 800 7.5pt Arial; text-align: center; } .tband .o em { color: #f5d77a; font-style: normal; display: block; margin-top: 1mm; }
    .two { display: grid; grid-template-columns: 1.15fr 1fr; gap: 3mm; margin-top: 3mm; }
    .bx { border: 2px solid #c9a227; border-radius: 2mm; overflow: hidden; background: #fff; }
    .bh { background: #0b2a5c; color: #fff; font: 800 9.5pt Georgia; padding: 1.6mm 3mm; display: flex; gap: 3mm; align-items: center; } .bh i { background: #c9a227; width: 7mm; height: 5mm; border-radius: 1mm; display: inline-block; }
    .bb { padding: 2mm 3mm; font-size: 9pt; line-height: 1.45; }
    .kv { display: grid; grid-template-columns: 30mm 4mm 1fr; font-size: 9pt; } .kv div { padding: 1.4mm 1mm; border-bottom: 1px solid #e2e8f0; }
    .gt { margin-top: 3mm; flex: 1 1 auto; display: flex; flex-direction: column; } .gt .gh { border-radius: 2mm 2mm 0 0; border-bottom: 0; }
    .gt table { border-collapse: collapse; width: 100%; flex: 1 1 auto; height: 100%; }
    .gt th { background: #f6e7b8; border: 1px solid #c9a227; font: 700 8.5pt Georgia; padding: 1.5mm; }
    .gt td { border: 1px solid #c9a227; padding: 2mm; font-size: 9pt; vertical-align: top; text-align: center; } .gt td.l { text-align: left; }
    .gt tr.fill td { height: 100%; } .gt tr.f td { background: #eef2fb; font-weight: 800; font-size: 10pt; }
    .gn { color: #0b3fa8; } .big { font-size: 10.5pt; }
    .words { font: 600 8.5pt Arial; padding: 1.5mm 2mm; }
    .terms { margin-top: 2mm; } .terms .it { display: grid; grid-template-columns: 8mm 38mm 4mm 1fr; align-items: center; font-size: 9pt; padding: 0.8mm 3mm; }
    .terms .n { width: 6mm; height: 6mm; border-radius: 99px; background: #c9a227; color: #fff; display: flex; align-items: center; justify-content: center; font: 800 8pt Arial; }
    .hd2 { display: flex; align-items: center; gap: 4mm; border-bottom: 2px solid #c9a227; padding-bottom: 2mm; } .hd2 .logo { width: 18mm; height: 18mm; }
    .cn { border-left: 2px solid #c9a227; padding-left: 3mm; font: 9pt Arial; }
    .step { border: 2px solid #c9a227; border-radius: 2mm; margin-top: 2.5mm; overflow: hidden; }
    .sh { background: #0b2a5c; color: #fff; font: 800 10pt Arial; display: flex; align-items: center; } .sh b { background: #f5d77a; color: #0b2a5c; padding: 1.5mm 4mm; margin: 1mm 4mm 1mm 1.5mm; border-radius: 1mm; }
    .sk { display: grid; grid-template-columns: 48mm 4mm 1fr; font: 9pt Arial; padding: 0.5mm 3mm; } .sk div { padding: 0.7mm; border-bottom: 1px solid #eef2f7; }
    .rm { display: grid; grid-template-columns: 30mm 1fr; background: #eef2fb; margin: 1mm 2mm 1.5mm; font: 8.5pt Arial; } .rm b { padding: 1.5mm; border-right: 1px solid #cbd5e1; } .rm span { padding: 1.5mm; }
    .grow { flex: 1 1 auto; }
    .sig { display: grid; grid-template-columns: 1fr 1fr; border: 1.5px solid #64748b; border-radius: 2mm; margin-top: 3mm; font: 9pt Arial; text-align: center; } .sig > div { padding: 2mm 4mm; } .sig > div:first-child { border-right: 1px solid #94a3b8; }
    .sig .nm { text-align: left; margin-top: 1mm; clear: both; }
    .st { width: 22mm; height: 22mm; border: 3px solid #1d4ed8; border-radius: 99px; color: #1d4ed8; display: inline-flex; align-items: center; justify-content: center; font: 900 7pt Arial; float: left; margin-right: 2mm; }
    .st-img { width: 24mm; height: 24mm; object-fit: contain; float: left; margin-right: 2mm; }
    .foot { text-align: center; font: 8.5pt Arial; border-top: 1px solid #c9a227; margin-top: 2mm; padding-top: 1mm; }
    ${isRtl ? `.page.sheet { direction: rtl; } .gt td.l, .co.l { text-align: right; } .tband .o { border-left: 0; padding-left: 0; border-right: 2px solid #c9a227; padding-right: 4mm; } .cn { border-left: 0; padding-left: 0; border-right: 2px solid #c9a227; padding-right: 3mm; } .rm b { border-right: 0; border-left: 1px solid #cbd5e1; } .sig > div:first-child { border-right: 0; border-left: 1px solid #94a3b8; } .sig .nm { text-align: right; } .st, .st-img { float: right; margin-right: 0; margin-left: 2mm; }` : ""}
  `;

  return documentShell({
    lang, dir: isRtl ? "rtl" : "ltr", title, docNo: input.docNo, docTitle: title, brandName: dEn.brandName, stamp: dEn.stamp,
    orientation: "portrait", style, body: `<div class="wrap multi">${page1}${page2}</div>`,
    autoPrint: input.autoPrint, pageLabel: dEn.pageLabel, ofLabel: dEn.ofLabel,
  });
}
