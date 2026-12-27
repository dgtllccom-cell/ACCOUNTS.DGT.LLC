/**
 * Warehouse Bill — A4 print / PDF documents (owner design 27-Dec-2026):
 *   cold → "COLD STORAGE BILL" (chamber / temperature, humidity)
 *   dry  → "WAREHOUSE STORAGE BILL" (store / bay, insurance)
 * Rendered as one HTML document and opened in the universal print preview (printStore → Print and Save PDF), in the
 * selected language with RTL. All labels come from the central dictionary through `tr`; data (names, numbers, dates) is not
 * translated. Full grid lines, no truncation, no Total row under the tables (the summary strip carries the totals).
 */
import { escapeHtml } from "@/lib/stock/warehouse-charges";
import { warehousePrintBase } from "@/lib/reports/warehouse-print-style";
import type { WarehouseBillHandlingLine, WarehouseBillKind, WarehouseBillRentLine, WarehouseBillStockLine } from "@/lib/stock/warehouse-bill";

export type WarehouseBillTr = (key: string, fallback: string) => string;

export interface WarehouseBillPrintData {
  kind: WarehouseBillKind;
  companyName: string;
  companyLogo?: string;
  branchLine: string;
  billNo: string;
  billDate: string;
  warehouseName: string;
  warehouseAccountNo: string;
  dateFrom: string;
  dateTo: string;
  periodType: "monthly" | "ten_days";
  basis: "piece" | "cbm";
  rate: number;
  currency: string;
  debitAccount: string;
  creditAccount: string;
  chamber?: string;
  temperature?: string;
  humidity?: string;
  storeBay?: string;
  insuranceNote?: string;
  includeHandling: boolean;
  includeStock: boolean;
  rentLines: WarehouseBillRentLine[];
  handlingLines: WarehouseBillHandlingLine[];
  stockLines: WarehouseBillStockLine[];
  rentAmount: number;
  handlingAmount: number;
  paidAmount: number;
  totalAmount: number;
}

const n2 = (n: number) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = (n: number) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });
export const dmy = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso || "");
const e = (v: unknown) => escapeHtml(String(v ?? ""));
const ltr = (v: string) => `<bdi dir="ltr">${e(v)}</bdi>`;

export function renderWarehouseBillHtml(d: WarehouseBillPrintData, tr: WarehouseBillTr, lang: string, dir: "ltr" | "rtl", template?: string | null): string {
  const cur = e(d.currency);
  const basisUnit = (unit: string) => (d.basis === "cbm" ? "CBM" : unit);
  const title = d.kind === "cold" ? tr("print_title_cold", "COLD STORAGE BILL") : tr("print_title_dry", "WAREHOUSE STORAGE BILL");
  const periodName = d.periodType === "monthly" ? tr("period_monthly", "Monthly") : tr("period_ten", "Every 10 days");
  const meta: Array<[string, string]> = [
    [tr("m_warehouse", "Warehouse"), `<b>${e(d.warehouseName)}</b>${d.warehouseAccountNo ? ` · ${ltr(d.warehouseAccountNo)}` : ""}`],
    [tr("m_period", "Bill period"), `<b>${ltr(`${dmy(d.dateFrom)} – ${dmy(d.dateTo)}`)}</b> · ${e(periodName)}`],
    [tr("m_charged_by", "Charged by"), `<b>${d.basis === "cbm" ? "CBM" : e(tr("basis_piece_short", "Carton / Bag"))}</b> · ${cur} ${ltr(n2(d.rate))}`],
    [tr("m_bill_date", "Bill date"), `<b>${ltr(dmy(d.billDate))}</b>`],
  ];
  if (d.kind === "cold") {
    if (d.chamber || d.temperature) meta.push([tr("m_chamber_temp", "Chamber / temperature"), `<b>${e([d.chamber, d.temperature].filter(Boolean).join(" · "))}</b>`]);
    if (d.humidity) meta.push([tr("m_humidity", "Humidity"), `<b>${e(d.humidity)}</b>`]);
  } else {
    if (d.storeBay) meta.push([tr("m_store", "Store"), `<b>${e(d.storeBay)}</b>`]);
    if (d.insuranceNote) meta.push([tr("m_insurance", "Insurance"), `<b>${e(d.insuranceNote)}</b>`]);
  }
  meta.push([tr("m_dr", "DR (charged to)"), `<b>${e(d.debitAccount)}</b>`], [tr("m_cr", "CR (warehouse account)"), `<b>${e(d.creditAccount)}</b>`]);

  const rentHead = `<tr><th>#</th><th>${e(tr("th_lot", "Lot"))}</th><th>${e(tr("th_goods", "Goods"))}<small>${e(tr("th_goods_sub", "Size · Brand · Origin"))}</small></th><th>${e(tr("th_came_in_by", "Came in by"))}</th><th>${e(tr("th_from", "From"))}</th><th>${e(tr("th_to_out", "To (out)"))}</th><th class="n">${e(tr("th_days", "Days"))}</th><th class="n">${e(tr("th_qty_store", "Qty in store"))}</th><th class="n">CBM</th><th class="n">${e(tr("th_rate", "Rate"))} (${cur})</th><th class="n">${e(tr("th_rent", "Rent"))} (${cur})</th></tr>`;
  const rentRows = d.rentLines.map((l, i) => `<tr><td>${i + 1}</td><td class="mono">${ltr(l.lotRef)}</td><td><b>${e(l.goodsName)}</b>${l.detail ? `<small>${e(l.detail)}</small>` : ""}</td><td class="mono">${ltr(l.purchaseBillNo || "—")}${l.firstInDate ? `<small>${e(tr("came_in", "came in"))} ${ltr(dmy(l.firstInDate))}</small>` : ""}</td><td>${ltr(dmy(l.from))}</td><td>${l.to ? ltr(dmy(l.to)) : e(tr("still_in", "still in"))}</td><td class="n"><b>${l.days}</b></td><td class="n"><b>${ltr(n0(l.qty))}</b> ${e(l.unit)}</td><td class="n">${l.cbm == null ? "—" : ltr(n0(l.cbm))}</td><td class="n">${ltr(n2(l.rate))} / ${e(basisUnit(l.unit))}</td><td class="n"><b>${ltr(n2(l.amount))}</b></td></tr>`).join("");
  const handHead = `<tr><th>#</th><th>${e(tr("th_date", "Date"))}</th><th>${e(tr("th_entry", "Entry"))}</th><th>${e(tr("th_work", "Work"))}</th><th>${e(tr("th_lot", "Lot"))}</th><th class="n">${e(tr("th_qty", "Qty"))}</th><th class="n">${e(tr("th_rate", "Rate"))} (${cur})</th><th class="n">${e(tr("th_amount", "Amount"))} (${cur})</th></tr>`;
  const handRows = d.handlingLines.map((l, i) => `<tr><td>${i + 1}</td><td>${ltr(dmy(l.date))}</td><td class="mono">${ltr(l.entryNo || "—")}</td><td>${l.direction === "in" ? `<span class="in">${e(tr("work_in", "Goods in (unloading)"))}</span>` : `<span class="out">${e(tr("work_out", "Goods out (loading)"))}</span>`}</td><td class="mono">${ltr(l.lotRef)}<small>${e(l.goodsName)}</small></td><td class="n"><b>${ltr(n0(d.basis === "cbm" ? l.units : l.qty))}</b> ${e(basisUnit(l.unit))}</td><td class="n">${ltr(n2(l.rate))}</td><td class="n"><b>${ltr(n2(l.amount))}</b></td></tr>`).join("");
  const stockHead = `<tr><th>${e(tr("th_lot", "Lot"))}</th><th>${e(tr("th_goods", "Goods"))}<small>${e(tr("th_goods_sub", "Size · Brand · Origin"))}</small></th><th>${e(tr("th_unit", "Unit"))}</th><th class="n">${e(tr("th_opening", "Opening"))} ${ltr(dmy(d.dateFrom))}</th><th class="n">${e(tr("th_in", "In"))}</th><th class="n">${e(tr("th_out", "Out (sold / sent)"))}</th><th class="n">${e(tr("th_closing", "Closing"))} ${ltr(dmy(d.dateTo))}</th><th class="n">${e(tr("th_closing_cbm", "Closing CBM"))}</th></tr>`;
  const stockRows = d.stockLines.map((l) => `<tr><td class="mono">${ltr(l.lotRef)}</td><td><b>${e(l.goodsName)}</b>${l.detail ? `<small>${e(l.detail)}</small>` : ""}</td><td>${e(l.unit)}</td><td class="n">${ltr(n0(l.opening))}</td><td class="n in">${l.qtyIn ? ltr(`+${n0(l.qtyIn)}`) : "—"}</td><td class="n out">${l.qtyOut ? ltr(`−${n0(l.qtyOut)}`) : "—"}</td><td class="n"><b>${ltr(n0(l.closing))}</b></td><td class="n">${l.closingCbm == null ? "—" : ltr(n0(l.closingCbm))}</td></tr>`).join("");
  const empty = (cols: number) => `<tr><td colspan="${cols}" class="empty">${e(tr("empty", "No goods in this warehouse in this period."))}</td></tr>`;

  const terms = [
    d.periodType === "monthly" ? tr("terms_month", "Rent is charged per month for the days goods stay in store, from the date in to the date out.") : tr("terms_ten", "Rent is charged per 10 days for the days goods stay in store, from the date in to the date out."),
    d.kind === "cold" ? tr("terms_cold", "Temperature is kept as agreed for the chamber; temperature log available on request.") : "",
    tr("terms_release", "Goods are released only after the bill is cleared. Please pay within 15 days of the bill date."),
  ].filter(Boolean).map(e).join(" ");

  const parts: Record<string, string> = {
    lang: e(lang), dir, title: e(title), bill_no: ltr(d.billNo), bill_no_text: e(d.billNo), styles: WAREHOUSE_BILL_STYLES,
    company_logo: d.companyLogo ? `<img src="${e(d.companyLogo)}" alt="">` : "", company_name: e(d.companyName), branch_line: e(d.branchLine),
    warehouse_name: e(d.warehouseName), warehouse_account_no: ltr(d.warehouseAccountNo || ""), period: ltr(`${dmy(d.dateFrom)} – ${dmy(d.dateTo)}`),
    bill_date: ltr(dmy(d.billDate)), currency: cur, total: ltr(n2(d.totalAmount)), paid: ltr(n2(d.paidAmount)),
    amount_due: ltr(n2(Math.max(0, d.totalAmount - d.paidAmount))),
    meta: `<div class="meta">${meta.map(([k, v]) => `<div><small>${e(k)}</small>${v}</div>`).join("")}</div>`,
    rent_section: `<h3>1 · ${e(tr("t_rent", "Storage rent"))}</h3><table><thead>${rentHead}</thead><tbody>${rentRows || empty(11)}</tbody></table>`,
    handling_section: d.includeHandling ? `<h3>2 · ${e(tr("t_handling_short", "Loading / unloading"))}</h3><table><thead>${handHead}</thead><tbody>${handRows || empty(8)}</tbody></table>` : "",
    stock_section: d.includeStock ? `<h3>${d.includeHandling ? 3 : 2} · ${e(tr("t_stock", "Stock statement"))}</h3><table><thead>${stockHead}</thead><tbody>${stockRows || empty(8)}</tbody></table>` : "",
    summary: `<div class="sum"><div><small>${e(tr("s_rent", "Storage rent"))}</small><b>${cur} ${ltr(n2(d.rentAmount))}</b></div><div><small>${e(tr("s_handling", "Goods in / out handling"))}</small><b>${cur} ${ltr(n2(d.includeHandling ? d.handlingAmount : 0))}</b></div><div><small>${e(tr("s_paid", "Paid"))}</small><b>${cur} ${ltr(n2(d.paidAmount))}</b></div><div class="g"><small>${e(tr("s_to_pay", "Bill amount to pay"))}</small><b>${cur} ${ltr(n2(Math.max(0, d.totalAmount - d.paidAmount)))}</b></div></div>`,
    terms: `<div class="terms"><b>${e(tr("terms", "Terms"))}:</b> ${terms}</div>`,
    signatures: `<div class="sign"><span>${e(tr("prepared_by", "Prepared by"))} ______________</span><span>${e(tr("warehouse_sign", "Warehouse sign"))} ______________</span></div>`,
  };
  return applyWarehouseBillTemplate(template && template.trim() ? template : DEFAULT_WAREHOUSE_BILL_TEMPLATE, parts);
}

/** Editable document templates (document_html_templates) — one per bill kind. */
export const WAREHOUSE_BILL_TEMPLATE_KEYS = { cold: "warehouse_expenses_bill_cold", dry: "warehouse_expenses_bill_dry" } as const;

export const WAREHOUSE_BILL_TEMPLATE_PLACEHOLDERS = [
  "{{lang}}", "{{dir}}", "{{styles}}", "{{title}}", "{{bill_no}}", "{{bill_no_text}}", "{{company_logo}}", "{{company_name}}", "{{branch_line}}",
  "{{warehouse_name}}", "{{warehouse_account_no}}", "{{period}}", "{{bill_date}}", "{{currency}}", "{{total}}", "{{paid}}", "{{amount_due}}",
  "{{meta}}", "{{rent_section}}", "{{handling_section}}", "{{stock_section}}", "{{summary}}", "{{terms}}", "{{signatures}}",
] as const;

/** A4 sheet: the content fills the full printable width; type sizes chosen so the bill reads full-size on A4 (not shrunk). */
export const WAREHOUSE_BILL_STYLES = warehousePrintBase("portrait", "#312e81");

export const DEFAULT_WAREHOUSE_BILL_TEMPLATE = `<!doctype html><html lang="{{lang}}" dir="{{dir}}"><head><meta charset="utf-8"><title>{{title}} {{bill_no_text}}</title><style>{{styles}}</style></head><body><div class="paper">
<div class="ph"><div>{{company_logo}}<h2 style="display:inline">{{company_name}}</h2><div class="sub">{{branch_line}}</div></div><div class="r"><h2>{{title}}</h2><div class="no">{{bill_no}}</div></div></div>
{{meta}}
{{rent_section}}
{{handling_section}}
{{stock_section}}
{{summary}}
{{terms}}
{{signatures}}
</div></body></html>`;

/** Fill a bill template. Scripts / inline handlers in an edited template are removed (the print preview never runs code). */
export function applyWarehouseBillTemplate(template: string, parts: Record<string, string>): string {
  const safe = String(template)
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  return safe.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k: string) => (k in parts ? parts[k] : ""));
}
