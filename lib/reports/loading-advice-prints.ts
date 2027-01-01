/**
 * Purchase Loading Booking and Sales Loading prints (owner demo "PD", 26 Dec 2026 11:08), A4 portrait, Bill-of-Lading style layout — our own internal
 * document, titled LOADING ADVICE (whole loading entry) or CONTAINER LOADING SLIP (one container), never "Bill of Lading":
 * one bordered grid (Shipper / Consignee / Notify party | B/L no., our company box, Delivery agent), the places row, the vessel row,
 * goods per container with a total row, this loading's amount, remarks / place and date of issue, signatures.
 * Display only: every value is passed in by the screen; "—" when the loading does not store it.
 */
import { escapeReportHtml as e } from "@/lib/reports/report-shell";
import type { PrintCompany, Say } from "@/lib/reports/bill-payment-prints";

export { LOADING_ADVICE_KIND, CONTAINER_LOADING_SLIP_KIND } from "@/lib/print-templates/documents";

export type LoadingPrintParty = { name: string; address: string };
export type LoadingPrintGoodsLine = { goods: string; hs: string; origin: string };
export type LoadingPrintContainer = { no: string; size: string; seal: string; lines: LoadingPrintGoodsLine[]; qty: number; gross: number; net: number };

export type LoadingPrintInput = {
  lang: string;
  dir: "rtl" | "ltr";
  say: Say;
  kind: "loading" | "container";
  /** Sales Loading uses the same sheet with sales money words (Sale amount / Advance received / Sales booking). Default purchase. */
  side?: "purchase" | "sale";
  company: PrintCompany;
  serial: string;
  billNo: string;
  bl: string;
  parties: { shipper: LoadingPrintParty; consignee: LoadingPrintParty; notify: LoadingPrintParty; deliveryAgent: string };
  places: { receipt: string; loadingPort: string; loadingCountry: string; dischargePort: string; dischargeCountry: string; delivery: string };
  vessel: string;
  /** "Aircraft name", "Truck name" … when it does not go by sea */
  vesselLabel?: string;
  voyage: string;
  loadingDate: string;
  expectedArrival: string;
  unit: string;
  containers: LoadingPrintContainer[];
  amounts: { purchase: number | null; final: number | null; paid: number | null; remaining: number | null };
  currency: string;
  finalCurrency: string;
  rateLabel: string;
  remarks: string;
  issue: string;
};

const money = (n: number | null) => (n == null || !Number.isFinite(n) ? "—" : Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const plain = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
const dash = (v: unknown) => (v === null || v === undefined || String(v).trim() === "" ? "—" : String(v));
const b = (v: unknown) => `<bdi>${e(dash(v))}</bdi>`;

const CSS = `
*,*::before,*::after{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#0f172a;font-family:Inter,'Noto Naskh Arabic',Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html[lang="ur"] body{font-family:'Noto Nastaliq Urdu','Noto Naskh Arabic',Inter,serif}
.sheet{width:210mm;min-height:297mm;margin:0 auto;padding:9mm 10mm;font-size:10px;display:flex;flex-direction:column;gap:3.5mm}
.ph{display:flex;justify-content:space-between;align-items:center;gap:4mm;padding-bottom:3mm;border-bottom:1.6px solid #c9a227}
.co{display:flex;gap:3mm;align-items:center;min-width:0}
.logo{width:20mm;height:20mm;flex:none;display:grid;place-items:center;overflow:hidden;border-radius:50%;background:#1e3a8a;color:#fbbf24;font-weight:900;font-size:16px}
.logo img{width:100%;height:100%;object-fit:contain;background:#fff}
.co h1{margin:0;font-size:16px;font-weight:900;letter-spacing:.3px}
.co p{margin:1mm 0 0;color:#475569;font-size:8.8px}
.doc{text-align:end;flex:none}
.doc h2{margin:0;display:inline-block;border:1.6px solid #c9a227;border-radius:2.5mm;padding:1.6mm 4mm;font-size:14px;font-weight:900;letter-spacing:.5px;text-transform:uppercase}
.doc p{margin:1.5mm 0 0;font-size:9px;color:#334155}
.wrap{position:relative;display:flex;flex-direction:column;gap:3.5mm}
.wm{position:absolute;inset:8mm 15mm auto;height:150mm;display:grid;place-items:center;opacity:.05;pointer-events:none;z-index:0}
.wm img{max-width:100%;max-height:100%;object-fit:contain}
.wrap>*:not(.wm){position:relative;z-index:1}
.grid{display:grid;grid-template-columns:1fr 1fr;border:1.3px solid #0f172a;background:transparent}
.c{padding:2mm 2.4mm;border-bottom:1px solid #0f172a;min-height:15mm}
.c.l{border-inline-end:1px solid #0f172a}
.c h4{margin:-2mm -2.4mm 1.4mm;padding:1.2mm 2.4mm;background:#fdf8ec;color:#7a5a00;font-size:8.5px;font-weight:900;text-transform:uppercase;letter-spacing:.3px}
.c p{margin:0;line-height:1.45}
.c small{display:block;color:#475569;font-size:8.5px}
.bl{font-size:14px;font-weight:900;letter-spacing:.4px}
.row4{grid-column:1/-1;display:grid;grid-template-columns:repeat(4,1fr)}
.row4 .c{border-inline-end:1px solid #0f172a;min-height:13mm}
.row4 .c:last-child{border-inline-end:0}
.last .c{border-bottom:0}
table.t{width:100%;border-collapse:collapse;border:1.3px solid #0f172a}
.t th{background:#fdf8ec;color:#7a5a00;font-size:8px;font-weight:900;text-transform:uppercase;padding:1.6mm 2mm;text-align:start;vertical-align:bottom;border:1px solid #0f172a}
.t td{padding:1.6mm 2mm;border:1px solid #0f172a;vertical-align:top}
.t td small{display:block;color:#475569;font-size:8.3px}
.t .n{text-align:end;font-variant-numeric:tabular-nums;white-space:nowrap}
.t tr.tot td{background:#fdf8ec;font-weight:800}
.gr{color:#047857}.rd{color:#b91c1c}
.rem{display:grid;grid-template-columns:3fr 1.3fr;border:1.3px solid #0f172a;min-height:22mm}
.rem .c{border-bottom:0}
.sig{margin-top:auto;display:grid;grid-template-columns:repeat(3,1fr);gap:8mm;padding-top:8mm}
.sig div{border-top:1px solid #475569;padding-top:1.2mm;text-align:center;color:#334155;font-weight:700}
@media print{.sheet{margin:0;width:auto;min-height:0;padding:0}}
`;

export function buildLoadingPrint(i: LoadingPrintInput): string {
  const s = i.say;
  const sale = i.side === "sale";
  const words = sale
    ? { booking: s("p_sales_booking", "Sales booking"), amount: s("p_sale_amount", "Sale amount"), paid: s("p_advance_received", "Advance received") }
    : { booking: s("p_booking", "Purchase booking"), amount: s("p_purchase", "Purchase"), paid: s("p_advance_paid", "Advance paid") };
  /** a sale bill in one currency has no Final column (purchase is unchanged) */
  const finalCol = !(sale && !i.finalCurrency);
  const title = i.kind === "container" ? s("p_container_slip", "Container loading slip") : s("p_loading_advice", "Loading advice");
  const cell = (head: string, inner: string, cls = "") => `<div class="c ${cls}"><h4>${e(head)}</h4>${inner}</div>`;
  const party = (p: LoadingPrintParty) => `<p>${b(p.name)}</p>${p.address ? `<p>${b(p.address)}</p>` : ""}`;
  const c = i.company;
  const initials = (c.name || "—").split(/\s+/).filter(Boolean).slice(0, 3).map((w) => w[0]).join("").toUpperCase();
  const logo = c.logoUrl ? `<img src="${e(c.logoUrl)}" alt="">` : e(initials || "—");
  const totals = i.containers.reduce((a, x) => ({ q: a.q + x.qty, g: a.g + x.gross, n: a.n + x.net }), { q: 0, g: 0, n: 0 });
  const rows = i.containers.map((x) => {
    const lines = x.lines.length ? x.lines : [{ goods: "", hs: "", origin: "" }];
    const desc = lines.map((l, k) => `<div>${k === 0 ? `<b><bdi>${plain(x.qty)} ${e(i.unit)}</bdi></b> — ` : ""}${b(l.goods)}<small>${e(s("p_hs_code", "HS code"))} ${b(l.hs)} · ${e(s("p_origin", "Origin"))} ${b(l.origin)}</small></div>`).join("");
    return `<tr><td><b>${b(x.no)}</b><small>${b(x.size)} · ${e(s("p_seal", "Seal"))} ${b(x.seal)}</small></td><td>${desc}</td><td class="n">${plain(x.gross)}</td><td class="n">${plain(x.net)}</td></tr>`;
  }).join("");
  const body = `<div class="sheet">`
    + `<div class="ph"><div class="co"><div class="logo">${logo}</div><div><h1>${b(c.name)}</h1><p>${b([c.branchLine, c.contact].filter(Boolean).join(" · "))}</p></div></div>`
    + `<div class="doc"><h2>${e(title)}</h2><p>${e(s("p_bl_no", "B/L No."))} <b>${b(i.bl)}</b></p></div></div>`
    + `<div class="wrap">${c.logoUrl ? `<div class="wm" aria-hidden="true"><img src="${e(c.logoUrl)}" alt=""></div>` : ""}`
    + `<div class="grid">`
    + cell(s("p_shipper", "Shipper / Exporter"), party(i.parties.shipper), "l")
    + cell(s("p_bl_no", "B/L No."), `<p class="bl">${b(i.bl)}</p><small>${e(i.vesselLabel || s("p_vessel", "Vessel"))} ${b(i.vessel)} · ${i.containers.length} ${e(s("p_containers_word", "containers"))}</small>`)
    + cell(s("p_consignee", "Consignee / Importer"), party(i.parties.consignee), "l")
    + cell(s("p_loading_bill", "Loading / Bill"), `<p>${e(s("p_loading_serial", "Loading serial"))} <b>${b(i.serial)}</b></p><p>${e(words.booking)} <b>${b(i.billNo)}</b> · ${e(s("p_loading_date", "Loading date"))} <b>${b(i.loadingDate)}</b></p>`)
    + cell(s("p_notify", "Notify party"), party(i.parties.notify), "l")
    + cell(s("p_delivery_agent", "Delivery agent"), `<p>${b(i.parties.deliveryAgent)}</p>`)
    + `<div class="row4">`
    + cell(s("p_place_receipt", "Place of receipt"), `<p>${b(i.places.receipt)}</p>`)
    + cell(s("p_port_loading", "Port of loading"), `<p>${b(i.places.loadingPort)}</p><small>${b(i.places.loadingCountry)}</small>`)
    + cell(s("p_port_discharge", "Port of discharge"), `<p>${b(i.places.dischargePort)}</p><small>${b(i.places.dischargeCountry)}</small>`)
    + cell(s("p_place_delivery", "Place of delivery"), `<p>${b(i.places.delivery)}</p>`)
    + `</div><div class="row4 last">`
    + cell(i.vesselLabel || s("p_vessel", "Vessel"), `<p>${b(i.vessel)}</p>`)
    + cell(s("p_voyage", "Voyage"), `<p>${b(i.voyage)}</p>`)
    + cell(s("p_loading_date", "Loading date"), `<p>${b(i.loadingDate)}</p>`)
    + cell(s("p_expected_arrival", "Expected arrival"), `<p>${b(i.expectedArrival)}</p>`)
    + `</div></div>`
    + `<table class="t"><thead><tr><th style="width:27%">${e(s("p_marks", "Marks & Nos / Container no. / Seal no."))}</th><th>${e(s("p_packages", "Number and kind of packages · Description of goods"))}</th>`
    + `<th class="n" style="width:14%">${e(s("p_gr_weight", "Gr. weight (kgs)"))}</th><th class="n" style="width:14%">${e(s("p_nt_weight", "Nt. weight (kgs)"))}</th></tr></thead>`
    + `<tbody>${rows || `<tr><td colspan="4">—</td></tr>`}<tr class="tot"><td>${i.containers.length} ${e(s("p_containers_word", "containers"))}</td><td><bdi>${plain(totals.q)} ${e(i.unit)}</bdi> — ${e(s("p_total_packages", "total packages"))}</td><td class="n">${plain(totals.g)}</td><td class="n">${plain(totals.n)}</td></tr></tbody></table>`
    + `<table class="t"><thead><tr><th class="n">${e(words.amount)} (${e(i.currency)})</th>${finalCol ? `<th class="n">${e(s("p_final", "Final"))} (${e(i.finalCurrency)}) · ${e(s("p_rate", "Rate"))} ${e(i.rateLabel)}</th>` : ""}`
    + `<th class="n">${e(words.paid)} (${e(i.currency)})</th><th class="n">${e(s("p_remaining", "Remaining"))} (${e(i.currency)})</th></tr></thead>`
    + `<tbody><tr><td class="n"><b>${money(i.amounts.purchase)}</b></td>${finalCol ? `<td class="n">${money(i.amounts.final)}</td>` : ""}<td class="n gr">${money(i.amounts.paid)}</td><td class="n rd"><b>${money(i.amounts.remaining)}</b></td></tr></tbody></table>`
    + `<div class="rem">${cell(s("p_remarks", "Remarks"), `<p>${b(i.remarks)}</p>`, "l")}${cell(s("p_issue", "Place and date of issue"), `<p>${b(i.issue)}</p>`)}</div>`
    + `</div>`
    + `<div class="sig"><div>${e(s("p_prepared_by", "Prepared by"))}</div><div>${e(s("p_checked_by", "Checked by"))}</div><div>${e(s("p_approved_by", "Approved by"))}</div></div>`
    + `</div>`;
  return `<!doctype html><html lang="${e(i.lang)}" dir="${i.dir}" data-voucher-portrait="true"><head><meta charset="utf-8"><title>${e(`${title} · ${i.serial}`)}</title>`
    + `<style>@page{size:A4 portrait}${CSS}</style></head><body>${body}</body></html>`;
}
