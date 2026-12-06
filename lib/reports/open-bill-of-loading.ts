import { printStore } from "@/lib/store/print-store";
import { t } from "@/lib/i18n/ui";
import { qrCodeSvgMarkup } from "@/lib/qr/qr-core";

/**
 * Sales Loading — BILL OF LOADING (owner brief §8): one A4 page from REAL saved data only; a missing value prints "—".
 * Order: company header (QR, name, address, TEL, EMAIL, TRN) → title → Shipper (DR company) / Buyer-Consignee (CR company)
 * / Notify Party (all), right-side references, route strip, goods table with TOTAL, loading balance, terms, signatures, stamp.
 * Opens in English (brief: "English only for now"); the viewer's language switch can rebuild it in UR/AR/FA/PS (RTL).
 */
export type BillOfLoadingParty = { name: string; location?: string };
export type BillOfLoadingRow = { containerNo: string; seal: string; goods: string; size: string; qtyName: string; qtyNo: number; perGross: number; perNet: number; gross: number; net: number };
export type BillOfLoadingData = {
  company: { name: string; address?: string; phone?: string; email?: string; trn?: string } | null;
  billNo: string; billDate: string; blNo: string; blDate: string; bookingNo: string;
  vessel: string; voyage: string; shippingLine: string;
  loadingCountry: string; loadingPort: string; loadingDate: string;
  receivedCountry: string; receivedPort: string; receivedDate: string;
  shipper: BillOfLoadingParty | null; consignee: BillOfLoadingParty | null; notify: BillOfLoadingParty[];
  rows: BillOfLoadingRow[]; unit: string;
  contractQty: number; loadedUpTo: number; balance: number;
  preparedBy: string;
};

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const dash = (v: unknown) => (String(v ?? "").trim() ? esc(v) : "—");
const n = (v: number) => (Number.isFinite(v) ? v.toLocaleString("en-US", { maximumFractionDigits: 3 }) : "—");
const RTL = new Set(["ur", "ar", "fa", "ps"]);

export function buildBillOfLoadingHtml(d: BillOfLoadingData, lang = "en") {
  const tt = (key: string, fb: string) => t(lang, `sld.${key}` as never, fb);
  const dir = RTL.has(lang) ? "rtl" : "ltr";
  const start = dir === "rtl" ? "right" : "left";
  const end = dir === "rtl" ? "left" : "right";
  // Short ASCII payload: the built-in QR encoder supports small versions only (a long multi-line text returns no code).
  const qr = qrCodeSvgMarkup(["BOL " + d.billNo, d.bookingNo, d.blNo ? "B/L " + d.blNo : ""].filter(Boolean).join(" | ").slice(0, 60), { size: 74, quietZone: 2 });
  const party = (label: string, p: BillOfLoadingParty | null) => `<div class="pbox"><div class="lbl">${esc(label)}</div><div class="pv">${p ? `${dash(p.name)}${p.location ? `<div class="loc">${esc(p.location)}</div>` : ""}` : "—"}</div></div>`;
  const ref = (label: string, value: string) => `<tr><td class="k">${esc(label)}</td><td class="v">${dash(value)}</td></tr>`;
  const totals = d.rows.reduce((t, r) => ({ qty: t.qty + r.qtyNo, gross: t.gross + r.gross, net: t.net + r.net }), { qty: 0, gross: 0, net: 0 });
  const terms = [
    tt("term_1", "Goods are received in apparent good order and condition unless otherwise noted on this Bill of Loading."),
    tt("term_2", "Container, seal and quantity details are as declared by the shipper at the time of loading."),
    tt("term_3", "Weights shown are gross and net as recorded at loading; minor variance on arrival is not a claim against the carrier."),
    tt("term_4", "The consignee or notify party must arrange clearance and collection on arrival at the final destination."),
    tt("term_5", "This document records loading only. Payment and accounting are handled separately and do not affect this loading."),
    tt("term_6", "Any claim must be reported in writing within 7 days of arrival, quoting the Bill of Loading number."),
  ];
  return `<!DOCTYPE html><html lang="${esc(lang)}" dir="${dir}"><head><meta charset="utf-8"/><title>${esc(tt("bol_title", "BILL OF LOADING"))} ${esc(d.billNo)}</title>
<style>
@page{size:A4;margin:9mm}*{box-sizing:border-box}body{font-family:Arial,'Segoe UI',Tahoma,sans-serif;color:#0f172a;font-size:10px;margin:0}
.hdr{display:flex;gap:10px;align-items:center;border-bottom:2px solid #0f766e;padding-bottom:6px}.hdr .co{flex:1}.co h1{margin:0;font-size:15px}.co div{color:#334155;margin-top:1px}
.title{margin:7px 0;text-align:center;font-size:17px;font-weight:800;letter-spacing:2px;color:#0f766e}
.top{display:grid;grid-template-columns:1.15fr 1fr;gap:8px}.parties{display:grid;gap:5px}.pbox{border:1px solid #cbd5e1;border-radius:4px;padding:4px 6px}
.lbl{font-size:8.5px;font-weight:700;text-transform:uppercase;color:#64748b}.pv{font-weight:700;font-size:10.5px}.loc{font-weight:400;color:#475569;font-size:9px}
table{width:100%;border-collapse:collapse}.refs td{border:1px solid #cbd5e1;padding:3px 5px}.refs .k{color:#475569;width:46%;font-weight:600}.refs .v{font-weight:700}
.route{display:grid;grid-template-columns:1fr 24px 1fr;align-items:center;margin:7px 0;border:1px solid #99f6e4;background:#f0fdfa;border-radius:4px;padding:5px 7px}
.route .arrow{text-align:center;font-size:14px;color:#0f766e}.route b{font-size:10.5px}
.goods th{background:#0f766e;color:#fff;font-size:8.5px;padding:4px 3px;border:1px solid #0f766e;text-align:${start}}.goods td{border:1px solid #cbd5e1;padding:3px;font-size:9.5px}
.goods .num{text-align:${end};white-space:nowrap}.goods tfoot td{font-weight:800;background:#f1f5f9}
.bal{display:grid;grid-template-columns:repeat(6,1fr);gap:4px;margin-top:6px}.bal div{border:1px solid #e2e8f0;border-radius:4px;padding:3px 5px}.bal b{display:block;font-size:10.5px}
.terms{margin-top:7px;border:1px solid #e2e8f0;border-radius:4px;padding:4px 7px}.terms ol{margin:3px 0 0;padding-${start}:15px}.terms li{margin:1px 0;font-size:8.8px;color:#334155}
.sign{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-top:16px}.sign div{border-top:1px solid #64748b;padding-top:3px;text-align:center;font-weight:600;color:#475569}
.stamp{height:58px;border:1px dashed #94a3b8;border-radius:4px;display:flex;align-items:center;justify-content:center;color:#94a3b8;border-top:1px dashed #94a3b8!important}
.foot{margin-top:7px;border-top:1px solid #e2e8f0;padding-top:3px;text-align:center;font-size:8px;color:#94a3b8}
</style></head><body>
<div class="hdr"><div>${qr}</div><div class="co"><h1>${dash(d.company?.name)}</h1><div>${dash(d.company?.address)}</div>
<div>${esc(tt("tel", "TEL"))}: ${dash(d.company?.phone)} · ${esc(tt("email", "EMAIL"))}: ${dash(d.company?.email)} · ${esc(tt("trn", "TRN"))}: ${dash(d.company?.trn)}</div></div></div>
<div class="title">${esc(tt("bol_title", "BILL OF LOADING"))}</div>
<div class="top"><div class="parties">${party(tt("shipper", "Shipper"), d.shipper)}${party(tt("consignee", "Buyer / Consignee"), d.consignee)}
<div class="pbox"><div class="lbl">${esc(tt("notify_party", "Notify Party"))}</div><div class="pv">${d.notify.length ? d.notify.map((p) => `${dash(p.name)}${p.location ? `<div class="loc">${esc(p.location)}</div>` : ""}`).join("") : "—"}</div></div></div>
<table class="refs">${ref(tt("bol_no", "Bill of Loading No."), d.billNo)}${ref(tt("bol_date", "Bill of Loading Date"), d.billDate)}${ref(tt("bl_no", "B/L No."), d.blNo)}${ref(tt("bl_date", "B/L Date"), d.blDate)}
${ref(tt("booking_no", "Sales Booking No."), d.bookingNo)}${ref(tt("vessel_voyage", "Vessel / Voyage"), [d.vessel, d.voyage].filter(Boolean).join(" / "))}${ref(tt("shipping_line", "Shipping Line"), d.shippingLine)}
${ref(tt("place_of_loading", "Place of Loading"), [d.loadingPort, d.loadingCountry].filter(Boolean).join(", "))}${ref(tt("final_destination", "Final Destination"), [d.receivedPort, d.receivedCountry].filter(Boolean).join(", "))}</table></div>
<div class="route"><div><div class="lbl">${esc(tt("loading", "Loading"))}</div><b>${dash(d.loadingCountry)}</b> · ${dash(d.loadingPort)} · ${dash(d.loadingDate)}</div><div class="arrow">${dir === "rtl" ? "←" : "→"}</div>
<div><div class="lbl">${esc(tt("receiving", "Receiving"))}</div><b>${dash(d.receivedCountry)}</b> · ${dash(d.receivedPort)} · ${dash(d.receivedDate)}</div></div>
<table class="goods"><thead><tr><th>${esc(tt("sr", "Sr#"))}</th><th>${esc(tt("container_no", "Container No."))}</th><th>${esc(tt("seal_no", "Seal No."))}</th><th>${esc(tt("goods_name", "Goods Name"))}</th><th>${esc(tt("size_short", "Size"))}</th>
<th>${esc(tt("qty_name", "Qty Name"))}</th><th class="num">${esc(tt("qty_no", "Qty No."))}</th><th class="num">${esc(tt("per_gross", "Gross / Ctn"))}</th><th class="num">${esc(tt("per_net", "Net / Ctn"))}</th><th class="num">${esc(tt("total_gross", "Total Gross"))}</th><th class="num">${esc(tt("total_net", "Total Net"))}</th></tr></thead>
<tbody>${d.rows.map((r, i) => `<tr><td>${i + 1}</td><td><b>${dash(r.containerNo)}</b></td><td>${dash(r.seal)}</td><td>${dash(r.goods)}</td><td>${dash(r.size)}</td><td>${dash(r.qtyName)}</td><td class="num">${n(r.qtyNo)}</td><td class="num">${r.perGross ? n(r.perGross) : "—"}</td><td class="num">${r.perNet ? n(r.perNet) : "—"}</td><td class="num">${n(r.gross)}</td><td class="num">${n(r.net)}</td></tr>`).join("")}</tbody>
<tfoot><tr><td colspan="6">${esc(tt("total", "TOTAL"))}</td><td class="num">${n(totals.qty)}</td><td></td><td></td><td class="num">${n(totals.gross)}</td><td class="num">${n(totals.net)}</td></tr></tfoot></table>
<div class="bal"><div>${esc(tt("packages", "Packages"))}<b>${n(totals.qty)} ${esc(d.unit)}</b></div><div>${esc(tt("containers", "Containers"))}<b>${d.rows.length}</b></div><div>${esc(tt("seals", "Seals"))}<b>${dash(d.rows.map((r) => r.seal).filter(Boolean).join(", "))}</b></div>
<div>${esc(tt("contract_qty", "Contract Qty"))}<b>${n(d.contractQty)}</b></div><div>${esc(tt("loaded_up_to", "Loaded up to this entry"))}<b>${n(d.loadedUpTo)}</b></div><div>${esc(tt("balance_to_load", "Balance to load"))}<b>${n(d.balance)}</b></div></div>
<div class="terms"><div class="lbl">${esc(tt("terms_title", "Terms & Conditions of Loading"))}</div><ol>${terms.map((x) => `<li>${esc(x)}</li>`).join("")}</ol></div>
<div class="sign"><div>${esc(tt("prepared_by", "Prepared by"))}<br/><span style="font-weight:400">${dash(d.preparedBy)}</span></div><div>${esc(tt("authorized_signature", "Authorized Signature"))}</div><div class="stamp">${esc(tt("company_stamp", "Company Stamp"))}</div></div>
<div class="foot">${esc(tt("bol_footer", "This Bill of Loading is computer generated from Digital Dock ERP. Loading does not post to the ledger."))}</div>
</body></html>`;
}

export function openBillOfLoading(d: BillOfLoadingData) {
  const html = buildBillOfLoadingHtml(d, "en");
  printStore.openPrint(html, `${t("en", "sld.bol_title" as never, "BILL OF LOADING")} ${d.billNo}`, {
    lang: "en",
    rebuild: ({ lang }) => buildBillOfLoadingHtml(d, lang),
  });
}
