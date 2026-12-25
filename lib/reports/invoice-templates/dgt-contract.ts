/**
 * DGT Purchase / Sales Contract — two sheets (owner 25-Dec-2026, approved design "Purchase-Contract-2-Pages").
 * Sheet 1: "PURCHASE CONTRACT" (or "SALES CONTRACT") with "PROFORMA INVOICE" under it, seller / buyer, contract details,
 * goods and the commercial terms. Sheet 2: the booking's own step reports (loading, goods, payment, final), the contract
 * summary and both signatures. Every value comes from the bill; a value the bill does not carry prints as a dash.
 * The company on top is the bill's branch company. A purchase: seller = supplier, buyer = our company; a sale the other way.
 */
import type { TradeDocumentInput, TradeLineItem } from "@/lib/reports/trade-documents/types";
import type { InvoiceTemplateFlags } from "./types";
import { esc, prepareInvoiceData, documentShell, money, num, isReal } from "./shared";
import { inLocalCurrency } from "./tax-invoice";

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
  const dEn = prepareInvoiceData({ ...input, lang: "en" }, flags);
  const purchase = input.txnKind === "purchase";
  const title = purchase ? "PURCHASE CONTRACT" : "SALES CONTRACT";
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
  const amt = (v: number | null | undefined) => (v == null ? "—" : `${esc(cur)} ${esc(money(v))}`);
  const contractNo = input.referenceNos?.contract || input.docNo;
  const logo = isReal(br.logoUrl) ? `<img class="logo" src="${esc(br.logoUrl)}" alt="" />` : "";
  const stamp = isReal(br.stampUrl) ? `<img class="st-img" src="${esc(br.stampUrl)}" alt="" />` : `<span class="st">COMPANY<br/>STAMP</span>`;
  const contact = [br.address, br.phone, br.email].filter(isReal).map((x) => esc(String(x))).join(" &nbsp;|&nbsp; ");
  const taxId = input.taxTerms?.taxIdLabel || "TRN";
  const party = (p: typeof seller) => `<b>${dash(p.name || p.accountName)}</b>
    ${isReal(p.address) ? `<br/>${esc(String(p.address))}` : ""}
    ${isReal(p.taxId) ? `<br/>${esc(taxId)}: ${esc(String(p.taxId))}` : ""}
    ${isReal(p.accountCode) ? `<br/>A/C: ${esc(String(p.accountCode))}${isReal(p.accountName) && p.accountName !== p.name ? ` — ${esc(String(p.accountName))}` : ""}` : ""}
    ${isReal(p.phone) ? `<br/>Phone: ${esc(String(p.phone))}` : ""}${isReal(p.email) ? `<br/>Email: ${esc(String(p.email))}` : ""}`;
  const kv = (rows: Array<[string, unknown]>) => rows.map(([k, v]) => `<div>${esc(k)}</div><div>:</div><div>${typeof v === "string" && v.startsWith("<") ? v : dash(v)}</div>`).join("");
  const remark = (v: unknown) => `<div class="rm"><b>Remarks:</b><span>${dash(v)}</span></div>`;

  // the price is per KG when price × net weight gives the amount (as on the DGT invoice), else per package
  const perUnit = (g: TradeLineItem) => {
    const byKg = g.unitPrice != null && g.amount != null && Number(g.netWeight) > 0
      && Math.abs(Number(g.netWeight) * Number(g.unitPrice) - Number(g.amount)) <= Math.max(1, Math.abs(Number(g.amount)) * 0.005);
    return byKg ? "KG" : String(g.unit || "UNIT").toUpperCase();
  };
  const goodsRows = goods.map((g) => {
    const spec = [isReal(g.brand) ? `Brand: ${esc(String(g.brand))}` : "", isReal(g.size) ? `Size: ${esc(String(g.size))}` : "",
      isReal(g.origin) ? `Origin: ${esc(String(g.origin))}` : "", isReal(g.hsCode) ? `HS ${esc(String(g.hsCode))}` : ""].filter(Boolean).join("<br/>");
    const packing = g.packages != null ? `${esc(num(g.packages))} ${esc(String(g.unit || ""))}${g.netWeight != null && Number(g.packages) ? ` × ${w3(Number(g.netWeight) / Number(g.packages))} KG net` : ""}` : "—";
    return `<tr>
      <td class="l"><b class="gn">${dash(g.description)}</b>${spec ? `<br/>${spec}` : ""}</td>
      <td>${g.quantity != null ? `${esc(num(g.quantity))} ${esc(String(g.unit || ""))}` : g.packages != null ? `${esc(num(g.packages))} ${esc(String(g.unit || ""))}` : "—"}</td>
      <td>${packing}</td>
      <td>${isReal(input.delivery?.incoterms) ? `${esc(String(input.delivery?.incoterms))}<br/>` : ""}<b class="big">${g.unitPrice != null ? `${esc(cur)} ${esc(money(g.unitPrice))} / ${esc(perUnit(g))}` : "—"}</b></td>
      <td><b class="big">${amt(g.amount)}</b></td>
    </tr>`;
  }).join("");

  const terms: Array<[string, unknown]> = [
    ["Payment Terms", input.delivery?.paymentTerms],
    ["Shipment Terms", [tr.mode, tr.portOfLoading && `from ${tr.portOfLoading}`, tr.portOfDischarge && `to ${tr.portOfDischarge}`].filter(isReal).join(" ") || input.delivery?.deliveryTerms],
    ["Quality & Packing", "Goods packed in good order and condition, as per the goods details above."],
    ["Documents", "Packing List, Commercial Invoice, Bill of Lading, Certificate of Origin."],
    ["Dispute & Jurisdiction", "Mutual settlement and the applicable law of the seller's country."],
  ];

  const header = `<div class="hd">${logo}<div class="co"><b>${esc(company)}</b>${isReal(br.taxNumber) ? `<i>${esc(taxId)}: ${esc(String(br.taxNumber))}</i>` : ""}<span>${contact}</span></div></div>`;
  const page1 = `<div class="page sheet"><div class="cor c1"></div><div class="cor c2"></div><div class="cor c3"></div><div class="cor c4"></div>
    ${header}
    <div class="tband"><div class="t"><b>${title}</b><small>PROFORMA INVOICE</small></div><div class="o">ORIGINAL FOR<br/>RECIPIENT<em>PAGE 1 OF 2</em></div></div>
    <div class="two"><div>
      <div class="bx"><div class="bh"><i></i>${purchase ? "SELLER / EXPORTER" : "SELLER / SHIPPER"}</div><div class="bb">${party(seller)}</div></div>
      <div class="bx" style="margin-top:3mm"><div class="bh"><i></i>BUYER / CONSIGNEE</div><div class="bb">${party(buyer)}
        ${isReal(tr.placeOfDelivery) ? `<br/><b>Place of Delivery:</b> ${esc(String(tr.placeOfDelivery))}` : ""}
        ${isReal(tr.finalDestination) ? `<br/><b>Final Destination:</b> ${esc(String(tr.finalDestination))}` : ""}</div></div>
    </div>
    <div class="bx"><div class="bh"><i></i>CONTRACT DETAILS</div><div class="kv">${kv([
      ["Contract No.", contractNo], ["Date", dmy(input.docDate)], ["Invoice No.", input.referenceNos?.invoice || input.docNo],
      ["Booking No.", input.referenceNos?.booking || input.referenceNos?.po || input.referenceNos?.so], ["Currency", cur],
      ["Port of Loading", tr.portOfLoading], ["Port of Discharge", tr.portOfDischarge],
    ])}</div></div></div>
    <div class="gt"><div class="bx gh"><div class="bh"><i></i>GOODS DETAILS</div></div>
      <table><thead><tr><th>1. Commodity &amp; Specification</th><th>2. Quantity</th><th>3. Packing</th><th>4. Unit price &amp; Terms</th><th>5. Amount</th></tr></thead>
      <tbody>${goodsRows}<tr class="fill"><td></td><td></td><td></td><td></td><td></td></tr>
      <tr class="f"><td class="l">TOTAL</td><td>${packs != null ? `${esc(num(packs))} ${esc(unit)}` : "—"}</td><td>${net != null ? `${w3(net)} KG net` : "—"}</td><td></td><td>${amt(t.grandTotal ?? t.subTotal)}</td></tr></tbody></table></div>
    ${dEn.amountInWords ? `<div class="words">${esc(String(dEn.amountInWords))}</div>` : ""}
    <div class="bx terms"><div class="bh"><i></i>COMMERCIAL TERMS &amp; CONDITIONS</div>
      ${terms.map(([k, v], i) => `<div class="it"><span class="n">${i + 1}</span><b>${esc(k)}</b>:<span>${dash(v)}</span></div>`).join("")}</div>
  </div>`;

  const paid = t.advanceAmount ?? null;
  const page2 = `<div class="page page-2 sheet">
    <div class="hd2">${logo}<div class="co l"><b>${esc(company)}</b><span>${contact}</span></div><div class="cn"><b>Contract No:</b> ${dash(contractNo)}<br/><b>Date:</b> ${dmy(input.docDate)}</div></div>
    <div class="step"><div class="sh"><b>STEP 1</b>LOADING REPORT</div><div class="sk">${kv([
      ["Loading Country", tr.loadingCountry], ["Loading Place", tr.portOfLoading], ["Loading Date", tr.etd ? dmy(tr.etd) : null],
      ["Transport / Line", [tr.mode, tr.shippingLine].filter(isReal).join(" · ")], ["Vessel / BL", [tr.vessel, tr.blNumber].filter(isReal).join(" · ")],
    ])}</div>${remark(rep.loading)}</div>
    <div class="step"><div class="sh"><b>STEP 2</b>GOODS REPORT</div><div class="sk">${kv([
      ["Total Items", String(goods.length)], ["Total Packages", packs != null ? `${num(packs)} ${unit}` : null],
      ["Total Net Weight", net != null ? `${w3(net)} KG` : null], ["Total Gross Weight", gross != null ? `${w3(gross)} KG` : null],
      ["HS Code", goods.map((g) => g.hsCode).filter(isReal).join(", ")],
      ["Commodity / Origin", goods.map((g) => [g.description, g.origin].filter(isReal).join(" · ")).filter(Boolean).join(", ")],
    ])}</div>${remark(rep.quantity)}</div>
    <div class="step"><div class="sh"><b>STEP 3</b>PAYMENT &amp; SETTLEMENT REPORT</div><div class="sk">${kv([
      ["Payment Terms", input.delivery?.paymentTerms], ["Total Amount", amt(t.grandTotal ?? t.subTotal)],
      ["Advance / Paid", paid != null ? amt(paid) : null], ["Balance", t.balanceAmount != null ? amt(t.balanceAmount) : null],
    ])}</div>${remark(rep.payment)}</div>
    <div class="step"><div class="sh"><b>FINAL</b>REPORT (CONTRACT SUMMARY)</div><div class="sk">${kv([
      ["Contract No / Date", `${contractNo || "—"} · ${dmy(input.docDate)}`], ["Total Quantity", packs != null ? `${num(packs)} ${unit}` : null],
      ["Net / Gross Weight", net != null || gross != null ? `${net != null ? w3(net) : "—"} / ${gross != null ? w3(gross) : "—"} KG` : null],
      ["Total Amount", amt(t.grandTotal ?? t.subTotal)], ["Documents", "CI, PL, BL, COO"],
    ])}</div>${remark(rep.final)}</div>
    <div class="grow"></div>
    <div class="sig"><div>${purchase ? stamp : ""}<b>FOR BUYER</b><br/><b>${dash(buyer.name || buyer.accountName)}</b><br/><br/>______________________<br/>AUTHORIZED SIGNATURE<div class="nm">Name:<br/>Designation:<br/>Date:</div></div>
      <div>${purchase ? "" : stamp}<b>FOR SELLER</b><br/><b>${dash(seller.name || seller.accountName)}</b><br/><br/>______________________<br/>AUTHORIZED SIGNATURE<div class="nm">Name:<br/>Designation:<br/>Date:</div></div></div>
    <div class="foot">Page 2 of 2</div>
  </div>`;

  const style = `
    body { background: #e2e8f0; color: #0f1e3d; font-family: Georgia, "Times New Roman", serif; }
    .wrap { display: flex; flex-direction: column; align-items: center; padding: 14px; }
    .page.sheet { width: 210mm; min-height: 297mm; height: 297mm; background: #fff; position: relative; padding: 8mm 9mm; display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 8px 24px #0003; }
    @media print { .page.sheet { height: 273mm; min-height: 0; } }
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
  `;

  return documentShell({
    lang: "en", dir: "ltr", title, docNo: input.docNo, docTitle: title, brandName: dEn.brandName, stamp: dEn.stamp,
    orientation: "portrait", style, body: `<div class="wrap multi">${page1}${page2}</div>`,
    autoPrint: input.autoPrint, pageLabel: dEn.pageLabel, ofLabel: dEn.ofLabel,
  });
}
