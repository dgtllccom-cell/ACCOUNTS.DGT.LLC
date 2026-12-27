/**
 * Warehouse Stock Register — bill view A4 print / PDF document (pure HTML builder, server-safe).
 * Opened through the shared print preview (printStore → PdfPreviewModal), which adds the template
 * picker, the per-form design (DGT Office Studio), language / orientation rebuild, Print and PDF download.
 *
 * Layout rules (owner, 27-Dec): A4 portrait that fits without changing scale or margins, slim narrow
 * fonts (9pt body, 8pt dense cells), thin 0.5pt full grid lines, repeated table headers, no screen chrome, RTL.
 */

import { getLanguageDirection, normalizeLanguage, type SupportedLanguage } from "@/lib/i18n/languages";
import { translateValue } from "@/lib/i18n/table-values";
import { t } from "@/lib/i18n/ui";
import type { BillDetail } from "@/lib/stock/register-detail";
import {
  billSummaryCards, fillLoadUnits, fmtNum, goodsLoadingSummary, groupBillLoadings, loadState, qtyText, type GroupState, type LoadState,
} from "@/lib/stock/register-bill-view";

const DASH = "—";
const esc = (v: unknown): string =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export type BillPrintOptions = { lang?: string; orientation?: "portrait" | "landscape"; printedAt?: string; printedBy?: string };

export function billViewTranslator(lang: string) {
  return (k: string, fallback: string) => t(lang as SupportedLanguage, `wsrb.${k}` as never, fallback);
}

export function groupStateLabel(tr: (k: string, f: string) => string, s: GroupState | LoadState): string {
  return s === "received" ? tr("st_received", "Received")
    : s === "partly_received" ? tr("st_partly", "Partly received")
    : s === "on_the_way" ? tr("st_on_the_way", "On the way") : tr("st_pending", "Pending");
}

export function renderWarehouseBillPrintHtml(detail: BillDetail, opts: BillPrintOptions = {}): string {
  const lang = normalizeLanguage(opts.lang || "en");
  const dir = getLanguageDirection(lang);
  const orientation = opts.orientation === "landscape" ? "landscape" : "portrait";
  const tr = billViewTranslator(lang);
  const arrow = dir === "rtl" ? "←" : "→";
  const val = (v: string | null | undefined) => `<bdi>${esc(v && v.trim() ? v : DASH)}</bdi>`;
  const status = (v: string) => esc(v && v !== DASH ? translateValue(lang, v) : DASH);
  const unitLabel = (u: string) => translateValue(lang, u);
  const n = (v: number | null | undefined) => esc(fmtNum(v));
  const groups = groupBillLoadings(fillLoadUnits(detail.loads, detail.goods));
  const summary = goodsLoadingSummary(detail.goods, groups);
  const cards = billSummaryCards(detail);
  const q = (list: Parameters<typeof qtyText>[0]) => esc(qtyText(list, unitLabel));

  const table = (head: Array<[string, "s" | "e"]>, body: string, cls = "") => `
    <table class="grid ${cls}"><thead><tr>${head.map(([h, a]) => `<th class="${a}">${esc(h)}</th>`).join("")}</tr></thead>
    <tbody>${body || `<tr><td colspan="${head.length}" class="empty">${esc(tr("empty", "No entries found."))}</td></tr>`}</tbody></table>`;
  const section = (title: string, inner: string) => `<section class="sec"><h2>${esc(title)}</h2>${inner}</section>`;

  const fields: Array<[string, string]> = [
    [tr("f_purchase_no", "Purchase no."), detail.purchaseNo],
    [tr("f_date", "Purchase date"), detail.purchaseDate],
    [tr("f_type", "Bill type"), detail.billType === "booking" ? tr("type_booking", "Purchase booking") : tr("type_local", "Local purchase")],
    [tr("f_manual", "Manual bill no."), detail.manualNo],
    [tr("f_supplier", "Supplier"), detail.supplier],
    [tr("f_purchase_account", "Purchase account"), detail.purchaseAccount],
    [tr("f_sales_account", "Sales account"), detail.salesAccount],
    [tr("f_country", "Country"), detail.country],
    [tr("f_branch", "Branch"), detail.branch],
    [tr("f_currency", "Currency"), detail.currency],
    [tr("f_rate", "Exchange rate"), fmtNum(detail.exchangeRate)],
    [tr("f_amount", "Final amount"), fmtNum(detail.totalAmount)],
    [tr("f_payment_type", "Payment type"), detail.paymentType],
    [tr("f_status", "Status"), detail.status === DASH ? DASH : translateValue(lang, detail.status)],
    [tr("f_payment_status", "Payment status"), detail.paymentStatus === DASH ? DASH : translateValue(lang, detail.paymentStatus)],
  ];
  const perRow = 4;
  const fieldRows: string[] = [];
  for (let i = 0; i < fields.length; i += perRow) {
    const cells = fields.slice(i, i + perRow);
    while (cells.length < perRow) cells.push(["", ""]);
    fieldRows.push(`<tr>${cells.map(([k, v]) => `<th class="k">${esc(k)}</th><td>${k ? val(v) : ""}</td>`).join("")}</tr>`);
  }

  const goodsBody = detail.goods.map((g, i) => `<tr>
    <td class="e">${i + 1}</td><td>${val(g.goodsName)}</td><td>${val(g.brand)}</td><td>${val(g.size)}</td>
    <td>${val([g.quality && g.quality !== DASH ? g.quality : "", g.packing ? `${fmtNum(g.packing)} KG` : ""].filter(Boolean).join(" · "))}</td>
    <td class="e">${n(g.qty)}</td><td>${val(g.unit ? unitLabel(g.unit) : "")}</td><td class="e">${n(g.gross)}</td><td class="e">${n(g.net)}</td></tr>`).join("");

  const loadingTitle = (i: number) => tr("loading_n", "Loading {n}").replace("{n}", String(i));
  const vehicles = (c: number, tk: number) => [c ? tr("containers_n", "{n} containers").replace("{n}", String(c)) : "", tk ? tr("trucks_n", "{n} trucks").replace("{n}", String(tk)) : ""].filter(Boolean).join(" · ") || DASH;
  const loadingBody = groups.map((g) => `<tr class="grp">
      <td>${esc(loadingTitle(g.index))}</td><td class="d">${val(g.date)}</td><td>${val(g.loadingNo)}</td><td>${esc(vehicles(g.containers, g.trucks))}</td>
      <td class="e">${q(g.qty)}</td><td class="e">${n(g.gross)}</td><td class="e">${n(g.net)}</td><td>${val(g.from)} ${arrow} ${val(g.to)}</td>
      <td>${esc(groupStateLabel(tr, g.state))}</td></tr>
    ${g.children.map((c, ci) => {
      const st = loadState(c);
      const when = st === "received" && c.receivedAt && c.receivedAt !== DASH ? ` · ${c.receivedAt}` : "";
      return `<tr class="sub"><td class="e">${g.index}.${ci + 1}</td><td class="d">${val(c.loadingDate)}</td>
        <td>${val(c.container !== DASH ? c.container : c.truck)}${c.seal && c.seal !== DASH ? `<br><span class="mut">${esc(tr("c_seal", "Seal no."))}: <bdi class="d">${esc(c.seal)}</bdi></span>` : ""}</td>
        <td>${c.bl && c.bl !== DASH ? `${esc(tr("c_bl", "B/L no."))}: <bdi class="d">${esc(c.bl)}</bdi>` : c.truck && c.truck !== DASH && c.container !== DASH ? `${esc(tr("c_truck", "Truck no."))}: <bdi class="d">${esc(c.truck)}</bdi>` : DASH}</td>
        <td class="e">${esc(`${fmtNum(c.qty)}${c.unit ? ` ${unitLabel(c.unit)}` : ""}`)}</td><td class="e">${n(c.gross)}</td><td class="e">${n(c.net)}</td>
        <td>${val(c.loadingPort)} ${arrow} ${val(c.receivingPort)}</td><td>${esc(groupStateLabel(tr, st))}${esc(when)}</td></tr>`;
    }).join("")}`).join("");

  const sumHead: Array<[string, "s" | "e"]> = [
    [tr("c_goods", "Goods name"), "s"], [tr("c_brand", "Brand"), "s"], [tr("c_size", "Size"), "s"], [tr("c_purchased", "Purchased"), "e"],
    ...groups.map((g) => [loadingTitle(g.index), "e"] as [string, "e"]),
    [tr("c_loaded_total", "Loaded so far"), "e"], [tr("c_not_loaded", "Not loaded"), "e"],
  ];
  const u = (unit: string) => (unit ? ` ${unitLabel(unit)}` : "");
  const sumBody = summary.map((r) => `<tr><td>${r.unmatched ? esc(tr("unmatched", "Not matched to a goods line")) : val(r.goodsName)}</td><td>${val(r.brand)}</td><td>${val(r.size)}</td>
    <td class="e">${r.purchased === null ? DASH : esc(fmtNum(r.purchased) + u(r.unit))}</td>
    ${r.perLoading.map((x) => `<td class="e">${esc(fmtNum(x))}</td>`).join("")}
    <td class="e b">${esc(fmtNum(r.loaded) + u(r.unit))}</td><td class="e b">${r.notLoaded === null ? DASH : esc(fmtNum(r.notLoaded) + u(r.unit))}</td></tr>`).join("");

  const salesBody = (detail.sales ?? []).map((s) => `<tr><td>${val(s.saleNo)}</td><td>${val(s.entrySerial)}</td><td class="d">${val(s.date)}</td><td>${val(s.customer)}</td>
    <td>${val(s.goodsName)}</td><td class="e">${esc((s.quantityLines?.length ? s.quantityLines : [{ unit: s.unit, qty: s.qty }]).map((l) => `${fmtNum(l.qty)}${u(l.unit)}`).join(" · "))}</td>
    <td class="e">${n(s.gross)}</td><td class="e">${n(s.net)}</td><td>${status(s.invoiceType ?? DASH)}</td><td>${status(s.status)}</td></tr>`).join("");

  const transferBody = detail.transfers.map((x) => `<tr><td>${val(x.transferNo)}</td><td class="d">${val(x.date)}</td><td>${status(x.destination)}</td><td>${val(x.warehouse)}</td>
    <td>${val(x.goodsName)}</td><td class="e">${esc(`${fmtNum(x.qty)}${u(x.unit)}`)}</td><td>${status(x.status)}</td><td>${val(x.reference)}</td></tr>`).join("");

  const kv = (k: string, v: string, strong = false) => `<tr><th class="k">${esc(k)}</th><td class="e${strong ? " b" : ""}">${v}</td></tr>`;
  const cardsHtml = `<table class="cards"><tr>
    <td><h3>${esc(tr("card_purchased", "Total purchased in this bill"))}</h3><table class="grid kv">
      ${kv(tr("k_qty", "Quantity"), q(cards.purchased.qty), true)}${kv(tr("k_gross", "Gross weight"), n(cards.purchased.gross))}${kv(tr("k_net", "Net weight"), n(cards.purchased.net))}</table></td>
    <td><h3>${esc(tr("card_today", "As of today"))}</h3><table class="grid kv">
      ${kv(tr("k_received", "Received"), q(cards.received), true)}${kv(tr("k_on_the_way", "On the way"), q(cards.onTheWay))}
      ${kv(tr("k_not_loaded", "Not loaded yet"), q(cards.notLoaded))}${kv(tr("k_with_customers", "With customers"), q(cards.withCustomers))}</table></td>
    <td><h3>${esc(tr("card_sold", "Sold and remaining"))}</h3><table class="grid kv">
      ${kv(tr("k_sold", "Sold"), q(cards.sold), true)}${cards.shortage.some((x) => x.qty) ? kv(tr("k_shortage", "Shortage / damage"), q(cards.shortage)) : ""}
      ${kv(tr("k_remaining", "Remaining balance"), q(cards.remaining), true)}
      ${cards.stockRemaining ? kv(tr("k_stock_remaining", "Stock register balance"), q(cards.stockRemaining)) : ""}</table></td>
  </tr></table>`;

  const s = detail.serials;
  const serialLine = s ? [
    [tr("serial_global", "Global serial"), s.superAdmin], [tr("serial_country", "Country serial"), s.country],
    [tr("serial_branch", "Branch serial"), s.branch], [tr("serial_entry", "Entry serial"), s.entry],
  ].map(([k, v]) => `<span><b>${esc(k)}:</b> ${val(v)}</span>`).join("") : "";

  return `<!doctype html>
<html lang="${esc(lang)}" dir="${dir}" data-erp-paginate="true">
<head><meta charset="utf-8"><title>${esc(tr("title_bill", "Bill details"))} · ${esc(detail.purchaseNo)}</title>
<style>
  @page { size: A4 ${orientation}; margin: 8mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; background: #fff; color: #0f172a; }
  body { font-family: "Arial Narrow", "Roboto Condensed", "Noto Sans Arabic", "Noto Naskh Arabic", Arial, sans-serif; font-size: 9pt; line-height: 1.25; }
  .doc { width: 100%; }
  header.top { display: flex; justify-content: space-between; align-items: flex-end; gap: 8px; border-bottom: 1pt solid #0f766e; padding-bottom: 3px; margin-bottom: 5px; }
  header.top h1 { margin: 0; font-size: 12pt; font-weight: 800; color: #134e4a; }
  header.top .sub { font-size: 8pt; color: #334155; }
  .serials { display: flex; flex-wrap: wrap; gap: 2px 10px; font-size: 7.5pt; color: #334155; margin-bottom: 4px; }
  .sec { margin: 0 0 6px; break-inside: auto; }
  .sec h2 { margin: 0 0 2px; font-size: 9pt; font-weight: 800; color: #134e4a; text-transform: uppercase; letter-spacing: .02em; break-after: avoid; }
  table.grid { width: 100%; border-collapse: collapse; table-layout: auto; }
  table.grid th, table.grid td { border: 0.5pt solid #64748b; padding: 1.5px 3px; font-size: 8pt; vertical-align: top; text-align: start; overflow-wrap: anywhere; }
  table.grid thead th { background: #e2e8f0; font-weight: 700; font-size: 7.5pt; }
  table.grid thead { display: table-header-group; }
  table.grid tr { break-inside: avoid; }
  table.grid th.k { background: #f1f5f9; font-weight: 700; color: #334155; white-space: nowrap; width: 1%; }
  .e { text-align: end !important; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .b { font-weight: 800; }
  .d { white-space: nowrap; }
  tr.grp td { background: #fef3c7; font-weight: 700; }
  tr.sub td { font-size: 7.5pt; }
  .mut { color: #475569; font-size: 7pt; }
  .empty { text-align: center !important; color: #64748b; }
  table.cards { width: 100%; border-collapse: separate; border-spacing: 4px 0; margin: 0 -4px; break-inside: avoid; }
  table.cards > tbody > tr > td, table.cards > tr > td { width: 33.33%; vertical-align: top; padding: 0; }
  table.cards h3 { margin: 0 0 2px; font-size: 8pt; font-weight: 800; color: #134e4a; }
  footer.foot { margin-top: 6px; border-top: 0.5pt solid #94a3b8; padding-top: 2px; font-size: 7pt; color: #475569; display: flex; justify-content: space-between; gap: 8px; }
</style></head>
<body><div class="doc">
  <header class="top">
    <div><h1>${esc(tr("title_bill", "Bill details"))} · <bdi>${esc(detail.purchaseNo)}</bdi></h1>
      <div class="sub">${esc(tr("register", "Warehouse Stock Register"))} · ${esc(detail.purchaseDate)} · ${esc(detail.billType === "booking" ? tr("type_booking", "Purchase booking") : tr("type_local", "Local purchase"))}</div></div>
  </header>
  ${serialLine ? `<div class="serials">${serialLine}</div>` : ""}
  ${section(tr("sec_bill", "Bill details"), `<table class="grid fields"><tbody>${fieldRows.join("")}</tbody></table>`)}
  ${section(tr("sec_goods", "Goods"), table([
    [tr("c_no", "No."), "e"], [tr("c_goods", "Goods name"), "s"], [tr("c_brand", "Brand"), "s"], [tr("c_size", "Size"), "s"],
    [tr("c_quality", "Quality / packing"), "s"], [tr("c_qty", "Qty"), "e"], [tr("c_unit", "Unit"), "s"], [tr("c_gross", "Gross (kg)"), "e"], [tr("c_net", "Net (kg)"), "e"],
  ], goodsBody))}
  ${section(tr("sec_loadings", "Loadings"), table([
    [tr("c_loading", "Loading"), "s"], [tr("c_date", "Date"), "s"], [tr("c_loading_no", "Loading no."), "s"], [tr("c_vehicles", "Containers / trucks"), "s"],
    [tr("c_qty", "Qty"), "e"], [tr("c_gross", "Gross (kg)"), "e"], [tr("c_net", "Net (kg)"), "e"], [tr("c_from_to", "From → To"), "s"], [tr("c_status", "Status"), "s"],
  ], loadingBody))}
  ${section(tr("sec_goods_summary", "Goods loading summary"), table(sumHead, sumBody))}
  ${section(tr("sec_sales", "Sales from this bill"), table([
    [tr("c_sale_entry", "Sale entry"), "s"], [tr("c_serial", "Serial"), "s"], [tr("c_date", "Date"), "s"], [tr("c_customer", "Customer"), "s"], [tr("c_goods", "Goods name"), "s"],
    [tr("c_qty", "Qty"), "e"], [tr("c_gross", "Gross (kg)"), "e"], [tr("c_net", "Net (kg)"), "e"], [tr("c_invoice_type", "Invoice type"), "s"], [tr("c_status", "Status"), "s"],
  ], salesBody))}
  ${detail.transfers.length ? section(tr("sec_transfers", "Transfer history"), table([
    [tr("c_transfer_no", "Transfer no."), "s"], [tr("c_date", "Date"), "s"], [tr("c_destination", "Destination"), "s"], [tr("c_warehouse", "Warehouse"), "s"],
    [tr("c_goods", "Goods name"), "s"], [tr("c_qty", "Qty"), "e"], [tr("c_status", "Status"), "s"], [tr("c_reference", "Reference"), "s"],
  ], transferBody)) : ""}
  ${section(tr("sec_summary", "Summary"), cardsHtml)}
  <footer class="foot"><span>${esc(tr("footer_note", "Stock enters this register only through a confirmed warehouse transfer."))}</span>
    <span>${esc(tr("printed_on", "Printed on"))}: ${esc(opts.printedAt ?? "")}${opts.printedBy ? ` · ${esc(opts.printedBy)}` : ""}</span></footer>
</div></body></html>`;
}
