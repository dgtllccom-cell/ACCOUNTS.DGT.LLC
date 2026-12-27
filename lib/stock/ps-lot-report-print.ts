/**
 * P/S Journal — Lot Stock Report, slim A4 print / PDF document (owner 27-Dec-2026).
 *
 * Opens through the shared print preview (printStore → PdfPreviewModal): the preview paginates `#__frag` (tables split
 * between rows, header repeated), offers Portrait / Landscape, the print templates and Save as PDF. Narrow font,
 * 9pt body / 8pt cells, 0.5pt full grid, rows never split, RTL for UR / AR / FA / PS. DISPLAY ONLY — same figures as the screen.
 */
import { getLanguageDirection, normalizeLanguage, type SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import { formatUnitQty, summarizeLotQuantityFlow, type PsLotDetailView, type PsLotFlowFigure } from "@/lib/stock/ps-journal-model";
import {
  lotBillLines,
  lotTopCards,
  purchaseLoadingEntries,
  saleLoadState,
  saleLoadingEntries,
  type PsLoadingEntryStatus,
} from "@/lib/stock/ps-lot-report-view";

const esc = (v: unknown): string =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const n2 = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? "—" : v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyOf = (qty: number | null, unit: string, minus = false) => {
  if (qty == null) return "—";
  const q = Math.abs(qty).toLocaleString("en-US", { maximumFractionDigits: 2 });
  return `${minus && qty !== 0 ? "− " : ""}${q}${unit && unit !== "UNIT" ? ` ${unit}` : ""}`;
};
const d = (v: string | null | undefined) => esc(v || "—");
const L = (v: unknown) => `<span class="ltr">${esc(v || "—")}</span>`;

export interface PsLotReportPrintOptions {
  lang?: string;
  orientation?: "portrait" | "landscape";
  showAmounts?: boolean;
  printedBy?: string;
}

export function renderPsLotReportHtml(detail: PsLotDetailView, opts: PsLotReportPrintOptions = {}): string {
  const lang: SupportedLanguage = normalizeLanguage(opts.lang || "en");
  const dir = getLanguageDirection(lang);
  const orientation = opts.orientation === "portrait" ? "portrait" : "landscape";
  const tr = (key: string, fb: string) => t(lang, `psj.${key}` as never, fb);
  const lot = detail.lot;
  const flow = summarizeLotQuantityFlow(detail);
  const cards = lotTopCards(flow);
  const bills = lotBillLines(detail.purchasedItems);
  const fig = (f: PsLotFlowFigure, minus = false) =>
    `<div class="big ltr">${minus && Object.values(f.qty).some((v) => Math.abs(v) > 1e-6) ? "− " : ""}${esc(formatUnitQty(f.qty))}</div>` +
    `<div class="sub ltr">${esc(tr("lr_gross_kg", "Gross kg"))} ${n2(f.grossKg)} · ${esc(tr("lr_net_kg", "Net kg"))} ${n2(f.netKg)}</div>`;

  const statusText = (st: PsLoadingEntryStatus) =>
    st === "in_warehouse"
      ? tr("lr_st_in_warehouse", "In warehouse (confirmed)")
      : st === "received"
        ? tr("lr_st_received", "Received")
        : st === "partly_received"
          ? tr("lr_st_partly", "Partly received")
          : st === "on_the_way"
            ? tr("lr_st_on_way_us", "On the way")
            : st === "not_loaded"
              ? tr("lr_st_not_loaded", "Not loaded yet")
              : tr("lr_st_planned", "Planned — not loaded");

  const cardsHtml = `
  <table class="cards"><tbody><tr>
    <td><div class="k">1 · ${esc(tr("l4_card_total", "Total purchased"))}</div>${fig(cards.total)}
      <div class="eq">${esc(tr("l4_eq_total", "= Received + On the way + Not loaded"))}</div></td>
    <td><div class="k">2 · ${esc(tr("lr_received", "Received"))}</div>${fig(cards.received)}</td>
    <td><div class="k">3 · ${esc(tr("lr_on_the_way", "On the way"))}</div>${fig(cards.onTheWay)}
      <div class="eq">${esc(tr("lr_not_loaded", "Not loaded yet"))}: <span class="ltr">${esc(formatUnitQty(cards.notLoaded.qty))}</span></div></td>
    <td><div class="k">4 · ${esc(tr("l4_card_sold_balance", "Sold / remaining balance"))}</div>${fig(cards.sold, true)}
      <div class="eq">${esc(tr("lr_balance", "Remaining (balance)"))}: <b class="ltr">${esc(formatUnitQty(cards.balance.qty))}</b></div></td>
  </tr></tbody></table>`;

  const billRows = bills
    .map(
      (b) => `<tr>
      <td>${L(b.billNo)}<div class="muted">${d(b.date)}</div></td>
      <td>${esc(b.entryType)}</td>
      <td class="ltr wrap">${esc([b.serials.global, b.serials.country, b.serials.branch].filter(Boolean).join(" / ") || "—")}</td>
      <td>${L(b.supplierNo)}<div>${esc(b.supplierName || "—")}</div></td>
      <td>${L(b.purchaseAccountNo)}<div>${esc(b.purchaseAccountName || "—")}</div></td>
      <td class="ltr">${esc(b.currency || "—")}</td>
      ${opts.showAmounts ? `<td class="num">${b.amount != null ? `${n2(b.amount)} ${esc(b.currency)}` : "—"}${b.finalAmount != null ? `<div class="muted">${n2(b.finalAmount)} ${esc(b.finalCurrency)}</div>` : ""}</td>` : ""}
    </tr>`,
    )
    .join("");

  const info: Array<[string, string]> = [
    [tr("f_country", "Country"), lot.countryName],
    [tr("f_branch", "Branch"), lot.branchName],
    [tr("f_warehouse", "Warehouse"), lot.warehouseName || "—"],
    [tr("col_goods_name", "Goods Name"), lot.goodsName],
    [tr("col_origin", "Origin"), lot.origin],
    [`${tr("col_brand", "Brand")} / ${tr("col_size", "Size")}`, [lot.brand, lot.size].filter((x) => x && x !== "—").join(" · ") || "—"],
  ];

  const purchasedRows = detail.purchasedItems
    .map((p) => {
      const transit = p.notLoaded ? 0 : p.inTransitQty ?? 0;
      const received = p.notLoaded ? 0 : Math.max(0, p.qty - transit);
      return `<tr>
        <td>${L(p.entryRef)}<div class="muted">${esc(p.entryType)}</div></td>
        <td class="ltr">${d(p.date)}</td>
        <td>${L(p.purchaseAccountNo)}<div>${esc(p.purchaseAccountName)}</div></td>
        <td>${esc(p.supplierName)}</td>
        <td>${L(p.blNo && p.blNo !== "—" ? p.blNo : p.loadingNo)}</td>
        <td>${esc(p.goodsName)}<div class="muted">${esc([p.size, p.brand, p.origin].filter((x) => x && x !== "—").join(" · "))}</div></td>
        <td class="num">${qtyOf(p.qty, p.unit)}<div class="muted">${n2(p.grossKg)} / ${n2(p.netKg)}</div></td>
        <td class="num">${qtyOf(received, p.unit)} / ${qtyOf(transit, p.unit)}</td>
      </tr>`;
    })
    .join("");

  const loadingRows = detail.purchasedItems
    .flatMap((p) =>
      purchaseLoadingEntries(p).map(
        (r) => `<tr>
        <td>${L(p.entryRef)}</td>
        <td>${L(r.loadingNo)}<div class="muted ltr">${d(r.loadingDate)}</div></td>
        <td>${esc(r.truck || "—")}</td>
        <td class="ltr wrap">${esc(r.containerNos.join(", ") || "—")}${r.containerSize ? `<div class="muted">${esc(r.containerSize)}</div>` : ""}</td>
        <td class="ltr">${esc(r.blNo || "—")}</td>
        <td class="ltr wrap">${esc(r.seals.join(", ") || "—")}</td>
        <td>${esc(r.from || "—")} → ${esc(r.to || "—")}</td>
        <td class="num">${qtyOf(r.qty, r.unit)}</td>
        <td class="num">${r.grossKg == null ? "—" : `${n2(r.grossKg)} / ${n2(r.netKg)}`}</td>
        <td class="ltr">${r.receivedDate ? esc(r.receivedDate) : r.expectedDate ? `${esc(tr("lr_st_expected", "Expected"))} ${esc(r.expectedDate)}` : "—"}</td>
        <td>${esc(statusText(r.status))}</td>
      </tr>`,
      ),
    )
    .join("");

  const soldRows = detail.soldItems
    .map((si) => {
      const st = saleLoadState(si);
      return `<tr class="${st === "loaded" ? "s-green" : "s-red"}">
        <td>${L(si.salesBillNo)}<div class="muted ltr">${d(si.date)}</div></td>
        <td>${esc(si.warehouseName && si.warehouseName !== "—" ? si.warehouseName : "—")}</td>
        <td>${esc(si.soldByBranch || "—")}</td>
        <td>${L(si.accountNo && si.accountNo !== "—" ? si.accountNo : "")}<div>${esc(si.accountName)}</div></td>
        <td>${L(si.linkedPurchaseNo)}</td>
        <td class="ltr">${esc(si.loadingId ? [si.loadingNo, si.blNo].filter(Boolean).join(" · ") || "—" : "—")}</td>
        <td class="num">${qtyOf(si.qty, si.unit, true)}</td>
        <td class="num">${n2(si.grossKg)} / ${n2(si.netKg)}</td>
        <td>${esc(si.invoiceTypeName || tr("doc_invoice", "Invoice"))}</td>
        <td><b>${esc(st === "loaded" ? tr("l4_sale_loaded", "Loaded / dispatched") : tr("l4_sale_booked", "Booked — not loaded yet"))}</b></td>
      </tr>`;
    })
    .join("");

  const saleLoadingRows = detail.soldItems
    .flatMap((si) =>
      saleLoadingEntries(si)
        .filter((r) => r.loadingNo || r.containerNo)
        .map(
          (r) => `<tr>
        <td>${L(si.salesBillNo)}</td>
        <td>${L(r.loadingNo)}<div class="muted ltr">${d(r.loadingDate)}</div></td>
        <td class="ltr">${esc(r.containerNo || "—")}${r.size ? `<div class="muted">${esc(r.size)}</div>` : ""}</td>
        <td class="ltr">${esc(r.seal || "—")}</td>
        <td class="ltr">${esc(r.blNo || "—")}</td>
        <td>${esc(r.warehouseName || "—")}</td>
        <td class="num">${qtyOf(r.qty, r.unit, true)}</td>
        <td class="num">${n2(r.grossKg)} / ${n2(r.netKg)}</td>
      </tr>`,
        ),
    )
    .join("");

  const empty = (cols: number, text: string) => `<tr><td colspan="${cols}" class="empty">${esc(text)}</td></tr>`;
  const printedAt = new Date().toISOString().slice(0, 16).replace("T", " ");

  return `<!DOCTYPE html>
<html lang="${esc(lang)}" dir="${dir}" data-erp-paginate="true">
<head>
<meta charset="utf-8" />
<title>${esc(tr("lot_detail_title", "Lot Stock Report"))} — ${esc(lot.lotDisplayName || lot.lotName)}</title>
<style>
  @page { size: A4 ${orientation}; margin: 8mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; background: #fff; color: #0f172a; }
  body { font-family: "Arial Narrow", "Roboto Condensed", "Noto Sans Arabic", "Noto Nastaliq Urdu", Arial, sans-serif; font-size: 9pt; line-height: 1.25; }
  .ltr { direction: ltr; unicode-bidi: isolate; white-space: nowrap; }
  .ltr.wrap { white-space: normal; }
  #__frag { display: block; }
  #__frag > * { margin: 0 0 5px 0; }
  h1 { font-size: 12.5pt; margin: 0; color: #163a70; }
  h2 { font-size: 9pt; margin: 6px 0 2px; text-transform: uppercase; letter-spacing: .03em; }
  .h-green { color: #047857; } .h-red { color: #b91c1c; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.2pt solid #163a70; padding-bottom: 3px; }
  .head .meta { font-size: 8pt; color: #475569; text-align: end; }
  table { width: 100%; border-collapse: collapse; table-layout: auto; }
  th, td { border: 0.5pt solid #64748b; padding: 2px 3px; font-size: 8pt; vertical-align: top; text-align: start; }
  th { background: #eef2f7; font-weight: 700; font-size: 7.6pt; text-transform: uppercase; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  td.num, th.num { text-align: end; white-space: nowrap; }
  .muted { color: #64748b; font-size: 7.4pt; }
  .empty { text-align: center; color: #94a3b8; padding: 6px; }
  table.cards td { width: 25%; padding: 3px 5px; }
  table.cards .k { font-size: 7.4pt; font-weight: 700; text-transform: uppercase; color: #475569; }
  table.cards .big { font-size: 10.5pt; font-weight: 800; }
  table.cards .sub, table.cards .eq { font-size: 7.4pt; color: #475569; }
  table.info td { width: 16.66%; }
  table.info .k { font-size: 7.2pt; color: #64748b; text-transform: uppercase; }
  table.info .v { font-weight: 700; }
  .t-green th { background: #d1fae5; color: #064e3b; }
  .t-red th { background: #ffe4e6; color: #881337; }
  tr.s-red td { background: #fff1f2; }
  tr.s-green td { background: #ecfdf5; }
  .legend { font-size: 7.6pt; color: #475569; }
  .legend i { display: inline-block; width: 8px; height: 8px; border: 0.5pt solid #64748b; margin: 0 3px; vertical-align: middle; }
  .foot { font-size: 7.4pt; color: #64748b; border-top: 0.5pt solid #94a3b8; padding-top: 2px; }
  @media print { a { color: inherit; text-decoration: none; } }
</style>
</head>
<body>
<div id="__frag">
  <div class="head">
    <div>
      <div class="muted">${esc(tr("psj_title", "P/S Journal — Purchase & Sales"))}</div>
      <h1>${esc(tr("lot_detail_title", "Lot Stock Report"))} — <span class="ltr">${esc(lot.lotDisplayName || lot.lotName)}</span></h1>
    </div>
    <div class="meta">${esc(tr("lss_printed_by", "Printed by"))}: ${esc(opts.printedBy || "—")}<br/><span class="ltr">${esc(printedAt)}</span></div>
  </div>
  ${cardsHtml}
  <table class="t-green">
    <thead><tr>
      <th>${esc(tr("lp_col_bill", "Bill no. / date"))}</th>
      <th>${esc(tr("col_entry_type", "Type"))}</th>
      <th>${esc(tr("l4_serials", "Serials (global / country / branch)"))}</th>
      <th>${esc(tr("col_supplier_shipper", "Supplier (Shipper)"))}</th>
      <th>${esc(tr("col_purchase_account", "Purchase Account No. / Name"))}</th>
      <th>${esc(tr("l4_currency", "Currency"))}</th>
      ${opts.showAmounts ? `<th class="num">${esc(tr("lss_col_amount", "Amount"))}</th>` : ""}
    </tr></thead>
    <tbody>${billRows || empty(opts.showAmounts ? 7 : 6, tr("no_purchased_items", "No purchased item entries recorded on this lot."))}</tbody>
  </table>
  <table class="info"><tbody><tr>${info.map(([k, v]) => `<td><div class="k">${esc(k)}</div><div class="v">${esc(v || "—")}</div></td>`).join("")}</tr></tbody></table>

  <h2 class="h-green">${esc(tr("sec_purchased_items", "Purchased Items"))}</h2>
  <table class="t-green">
    <thead><tr>
      <th>${esc(tr("col_purchase_entry", "Purchase Entry"))}</th>
      <th>${esc(tr("col_date", "Date"))}</th>
      <th>${esc(tr("col_purchase_account", "Purchase Account No. / Name"))}</th>
      <th>${esc(tr("col_supplier_shipper", "Supplier (Shipper)"))}</th>
      <th>${esc(tr("col_bl_no", "B/L No."))}</th>
      <th>${esc(tr("col_goods_name", "Goods Name"))}</th>
      <th class="num">${esc(tr("col_booked_qty", "Booked qty"))}</th>
      <th class="num">${esc(tr("col_received_coming", "Received / coming"))}</th>
    </tr></thead>
    <tbody>${purchasedRows || empty(8, tr("no_purchased_items", "No purchased item entries recorded on this lot."))}</tbody>
  </table>

  <h2 class="h-green">${esc(tr("l4_loading_entries", "Loading entries"))}</h2>
  <table class="t-green">
    <thead><tr>
      <th>${esc(tr("col_purchase_entry", "Purchase Entry"))}</th>
      <th>${esc(tr("lr_col_loading", "Loading no. / date"))}</th>
      <th>${esc(tr("lp_col_container_truck", "Container / truck no."))}</th>
      <th>${esc(tr("lr_col_container", "Container no."))}</th>
      <th>${esc(tr("lr_col_bl", "B/L no."))}</th>
      <th>${esc(tr("lss_col_seal", "Seal"))}</th>
      <th>${esc(tr("l4_from_to", "From → To"))}</th>
      <th class="num">${esc(tr("lr_col_qty", "Quantity"))}</th>
      <th class="num">${esc(tr("col_gross_net_kg", "Gross / Net Kg"))}</th>
      <th>${esc(tr("lr_col_received_date", "Date it reached us"))}</th>
      <th>${esc(tr("col_status", "Status"))}</th>
    </tr></thead>
    <tbody>${loadingRows || empty(11, tr("lr_no_lines", "No loading recorded for this purchase entry yet."))}</tbody>
  </table>

  <h2 class="h-red">${esc(tr("sec_sold_items_minus", "Sold Items (goods out · minus)"))}</h2>
  <div class="legend"><i style="background:#fff1f2"></i>${esc(tr("l4_sale_booked", "Booked — not loaded yet"))} <i style="background:#ecfdf5"></i>${esc(tr("l4_sale_loaded", "Loaded / dispatched"))}</div>
  <table class="t-red">
    <thead><tr>
      <th>${esc(tr("lp_col_sale_entry", "Sale entry / date"))}</th>
      <th>${esc(tr("lr_col_taken_from", "Taken from (stock)"))}</th>
      <th>${esc(tr("lr_col_sold_by", "Sold by (branch / shop)"))}</th>
      <th>${esc(tr("col_customer", "Customer No. / Name"))}</th>
      <th>${esc(tr("col_linked_purchase", "Linked Purchase"))}</th>
      <th>${esc(tr("col_loading_bl", "Loading / B-L"))}</th>
      <th class="num">${esc(tr("col_qty_out", "Qty Out"))}</th>
      <th class="num">${esc(tr("col_gross_net_kg", "Gross / Net Kg"))}</th>
      <th>${esc(tr("col_invoice_type", "Invoice Type"))}</th>
      <th>${esc(tr("col_status", "Status"))}</th>
    </tr></thead>
    <tbody>${soldRows || empty(10, tr("no_sold_items", "No sales recorded against this lot yet."))}</tbody>
  </table>
  ${
    saleLoadingRows
      ? `<h2 class="h-red">${esc(tr("l4_sale_loading_entries", "Sales loading entries"))}</h2>
  <table class="t-red">
    <thead><tr>
      <th>${esc(tr("col_sales_entry", "Sales Entry"))}</th>
      <th>${esc(tr("lr_col_loading", "Loading no. / date"))}</th>
      <th>${esc(tr("lr_col_container", "Container no."))}</th>
      <th>${esc(tr("lss_col_seal", "Seal"))}</th>
      <th>${esc(tr("lr_col_bl", "B/L no."))}</th>
      <th>${esc(tr("psj_loaded_from_wh", "Loaded from warehouse"))}</th>
      <th class="num">${esc(tr("col_qty_out", "Qty Out"))}</th>
      <th class="num">${esc(tr("col_gross_net_kg", "Gross / Net Kg"))}</th>
    </tr></thead>
    <tbody>${saleLoadingRows}</tbody>
  </table>`
      : ""
  }
  <div class="foot">${esc(tr("lr_balance", "Remaining (balance)"))} = ${esc(tr("l4_eq_balance", "Total purchased − Sold − Loss / transfer"))}: <b class="ltr">${esc(formatUnitQty(cards.balance.qty))}</b></div>
</div>
</body>
</html>`;
}
