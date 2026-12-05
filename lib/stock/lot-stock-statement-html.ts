import { getLanguageDirection, normalizeLanguage, type SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import type { PaperOrientation } from "@/lib/reports/print-paginate";
import type {
  LotStatementPaymentSummary,
  LotStatementPurchaseBill,
  LotStatementSaleBill,
  LotStockStatementPayload,
} from "@/lib/services/lot-stock-statement-service";
import type { PsContainerItem } from "@/lib/stock/ps-journal-model";

const esc = (v: unknown): string =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const fmtMoney = (v: number | null | undefined): string => {
  if (v == null || !Number.isFinite(v)) return "—";
  return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const fmtKg = (v: number | null | undefined): string => {
  if (v == null || !Number.isFinite(v)) return "0.00";
  return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const fmtQty = (qty: number, unit: string, minus = false): string => {
  const q = Math.abs(qty).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const u = unit && unit !== "UNIT" ? ` ${esc(unit)}` : "";
  return `${minus && qty !== 0 ? "− " : ""}${q}${u}`;
};

function formatPrintedTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatFxBadge(
  currencyCode: string | null,
  rate: number | null,
  op: "*" | "/",
  finalCurrency: string | null,
): string {
  if (!currencyCode) return "—";
  const c = currencyCode.toUpperCase();
  const f = (finalCurrency || c).toUpperCase();
  const r = rate && Number.isFinite(rate) ? rate : 1;
  if (c === f || Math.abs(r - 1) < 0.00001) {
    return `${esc(c)} · 1.00`;
  }
  const sym = op === "/" ? "÷" : "×";
  const rStr = r.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  return `${esc(c)} ${sym} ${rStr} → ${esc(f)}`;
}

export function renderLotStockStatementHtml(
  statement: LotStockStatementPayload,
  opts?: {
    lang?: string;
    orientation?: PaperOrientation;
  },
): string {
  const lang: SupportedLanguage = normalizeLanguage(opts?.lang || "en");
  const dir = getLanguageDirection(lang);
  const rtl = dir === "rtl";
  const orientation: PaperOrientation = opts?.orientation === "landscape" ? "landscape" : "portrait";
  const infoCols = orientation === "landscape" ? 6 : 4;

  const tr = (key: string, fallback: string) => t(lang, `psj.${key}` as never, fallback);

  const statusBadge =
    statement.lot.status === "sold_out"
      ? `<span class="badge badge-sold">${esc(tr("lss_status_sold_out", "Sold out"))}</span>`
      : statement.lot.status === "negative"
        ? `<span class="badge badge-neg">${esc(tr("status_negative", "Negative"))}</span>`
        : `<span class="badge badge-stock">${esc(tr("lss_status_in_stock", "In stock"))}</span>`;

  const paymentStatusLabel = (pay: LotStatementPaymentSummary | null): string => {
    if (!pay) return "—";
    if (pay.status === "paid") {
      return `<span class="badge badge-stock">${esc(tr("lss_pay_paid", "Paid"))}</span>`;
    }
    if (pay.status === "part_paid") {
      return `<span class="badge badge-warn">${esc(tr("lss_pay_part_paid", "Part paid"))} (${pay.progressPct ?? 0}%)</span>`;
    }
    return `<span class="badge badge-muted">${esc(tr("lss_pay_unpaid", "Unpaid"))}</span>`;
  };

  const renderContainersTable = (
    title: string,
    containers: PsContainerItem[],
    isMinus: boolean,
  ): string => {
    if (!containers || containers.length === 0) return "";
    const totQty = containers.reduce((s, c) => s + c.qty, 0);
    const totGross = containers.reduce((s, c) => s + c.grossKg, 0);
    const totNet = containers.reduce((s, c) => s + c.netKg, 0);
    const leadUnit = containers[0]?.unit || "";

    return `
      <div class="sub-section">
        <div class="sub-title">${esc(title)}</div>
        <table class="data-table">
          <thead>
            <tr>
              <th class="w-num">#</th>
              <th>${esc(tr("lss_col_container", "Container"))}</th>
              <th>${esc(tr("lss_col_seal", "Seal"))}</th>
              <th>${esc(tr("col_size", "Size"))}</th>
              <th class="num">${esc(isMinus ? tr("col_qty_out", "Qty out") : tr("lbl_qty", "Qty"))}</th>
              <th class="num">${esc(tr("lbl_gross_wt_kg", "Gross Wt (Kg)"))}</th>
              <th class="num">${esc(tr("lbl_net_wt_kg", "Net Wt (Kg)"))}</th>
            </tr>
          </thead>
          <tbody>
            ${containers
              .map(
                (c, i) => `
              <tr>
                <td class="num ltr">${c.no || i + 1}</td>
                <td class="mono ltr bold">${esc(c.containerNo || "—")}</td>
                <td class="mono ltr">${esc(c.seal || "—")}</td>
                <td class="ltr">${esc(c.size || "—")}</td>
                <td class="num ltr bold ${isMinus ? "txt-red" : "txt-emerald"}">${fmtQty(c.qty, c.unit, isMinus)}</td>
                <td class="num ltr">${fmtKg(c.grossKg)}</td>
                <td class="num ltr">${fmtKg(c.netKg)}</td>
              </tr>`,
              )
              .join("")}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="4" class="bold">${esc(tr("lbl_total", "Total"))} (${containers.length})</td>
              <td class="num ltr bold ${isMinus ? "txt-red" : "txt-emerald"}">${fmtQty(totQty, leadUnit, isMinus)}</td>
              <td class="num ltr bold">${fmtKg(totGross)}</td>
              <td class="num ltr bold">${fmtKg(totNet)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  };

  const renderPaymentSection = (
    pay: LotStatementPaymentSummary | null,
    kind: "purchase" | "sale",
    billCurr: string | null,
    finalCurr: string | null,
  ): string => {
    if (!statement.canViewFinancials || !pay) return "";
    const isPurchase = kind === "purchase";
    const sectionHeading = isPurchase
      ? tr("lss_payments_made", "Payments made (purchase)")
      : tr("lss_payments_received", "Payments received");
    const emptyMsg = isPurchase
      ? tr("lss_no_paid_yet", "No paid yet")
      : tr("lss_no_received_yet", "No received yet");
    const bc = esc((billCurr || finalCurr || "").toUpperCase());
    const fc = esc((finalCurr || billCurr || "").toUpperCase());
    const pct = Math.min(100, Math.max(0, pay.progressPct ?? 0));

    return `
      <div class="sub-section">
        <div class="sub-title">${esc(sectionHeading)}</div>
        <table class="data-table">
          <thead>
            <tr>
              <th class="w-num">#</th>
              <th>${esc(tr("col_date", "Date"))}</th>
              <th>${esc(tr("lss_col_voucher", "Voucher no."))}</th>
              <th>${esc(tr("lss_col_mode", "Mode"))}</th>
              <th>${esc(tr("lss_col_account_ref", "Account / Reference"))}</th>
              <th class="num">${esc(tr("lss_col_amount", "Amount"))} (${bc})</th>
              <th class="num">${esc(tr("lss_col_final", "Final"))} (${fc})</th>
              <th class="num">${esc(tr("lss_col_balance_after", "Balance after"))} (${bc})</th>
            </tr>
          </thead>
          <tbody>
            ${
              pay.vouchers.length === 0
                ? `<tr><td colspan="8" class="empty-cell">${esc(emptyMsg)}</td></tr>`
                : pay.vouchers
                    .map(
                      (v) => `
                  <tr>
                    <td class="num ltr">${v.no}</td>
                    <td class="mono ltr">${esc(v.date)}</td>
                    <td class="mono ltr bold">${esc(v.voucherNo)}</td>
                    <td>${esc(v.mode)}</td>
                    <td>${esc(v.accountRef)}</td>
                    <td class="num ltr bold">${esc(v.currencyCode)} ${fmtMoney(v.amount)}</td>
                    <td class="num ltr">${fc} ${fmtMoney(v.finalAmount)}</td>
                    <td class="num ltr bold">${bc} ${fmtMoney(v.balanceAfter)}</td>
                  </tr>`,
                    )
                    .join("")
            }
          </tbody>
        </table>
        <div class="pay-summary-strip">
          <div class="pay-metric">
            <span class="lbl">${esc(isPurchase ? tr("lss_total_purchase", "Total purchase") : tr("lss_total_sale", "Total sale"))}</span>
            <span class="val ltr">${bc} ${fmtMoney(pay.totalBill)}${bc !== fc ? ` (${fc} ${fmtMoney(pay.totalBillFinal)})` : ""}</span>
          </div>
          <div class="pay-metric">
            <span class="lbl">${esc(isPurchase ? tr("lss_paid_so_far", "Paid so far") : tr("lss_received_so_far", "Received"))}</span>
            <span class="val ltr txt-emerald">${bc} ${fmtMoney(pay.paidAmount)}</span>
          </div>
          <div class="pay-metric">
            <span class="lbl">${esc(isPurchase ? tr("lss_remaining_to_pay", "Remaining to pay") : tr("lss_remaining_to_receive", "Remaining"))}</span>
            <span class="val ltr ${(pay.remainingAmount ?? 0) > 0.05 ? "txt-red" : ""}">${bc} ${fmtMoney(pay.remainingAmount)}</span>
          </div>
          <div class="pay-metric pay-progress-wrap">
            <div class="pay-progress-lbl">
              <span class="lbl">${esc(tr("lss_payment_progress", "Payment progress"))}</span>
              <span class="val ltr">${pct}%</span>
            </div>
            <div class="progress-track"><div class="progress-fill ${isPurchase ? "fill-navy" : "fill-crimson"}" style="width:${pct}%"></div></div>
          </div>
        </div>
      </div>
    `;
  };

  const renderPurchaseBill = (pb: LotStatementPurchaseBill, index: number): string => {
    const bc = esc((pb.currencyCode || "").toUpperCase());
    const fc = esc((pb.finalCurrencyCode || "").toUpperCase());
    const salesAccountsHtml =
      pb.salesAccounts.length > 0
        ? pb.salesAccounts
            .map(
              (acc, idx) => `
            <div class="kv-row">
              <span class="kv-k">${esc(tr("lss_sales_account", "Sales account"))} ${idx + 1}</span>
              <span class="kv-v">${esc(acc)}</span>
            </div>`,
            )
            .join("")
        : `
          <div class="kv-row">
            <span class="kv-k">${esc(tr("lss_sales_account", "Sales account"))}</span>
            <span class="kv-v">—</span>
          </div>`;

    const infoCells = [
      { k: tr("lss_bill_no", "Bill no."), v: `<span class="mono ltr bold">${esc(pb.billNo)}</span>` },
      { k: tr("col_date", "Date"), v: `<span class="mono ltr">${esc(pb.date)}</span>` },
      ...(statement.canViewFinancials
        ? [
            {
              k: tr("lss_currency_rate", "Currency / rate"),
              v: `<span class="ltr">${formatFxBadge(pb.currencyCode, pb.exchangeRate, pb.fxOperator, pb.finalCurrencyCode)}</span>`,
            },
            { k: tr("col_status", "Status"), v: paymentStatusLabel(pb.payments) },
          ]
        : []),
      {
        k: tr("col_loading_bl", "Loading / B-L"),
        v: `<span class="mono ltr">${esc([pb.loadingNo !== "—" ? pb.loadingNo : "", pb.blNo !== "—" ? `B/L ${pb.blNo}` : ""].filter(Boolean).join(" · ") || "—")}</span>`,
      },
      { k: tr("lss_containers", "Containers"), v: `<span class="ltr bold">${pb.containerCount}</span>` },
    ];

    return `
      <section class="bill-card bill-purchase" data-bill-kind="purchase" data-bill-index="${index + 1}">
        <div class="bill-banner banner-navy">
          <span>${esc(tr("lss_purchase_bill_heading", "PURCHASE BILL"))} — <span class="ltr">${esc(pb.billNo)}</span> · ${esc(pb.billType)}</span>
          <span class="ltr">${esc(pb.date)}</span>
        </div>

        <div class="info-grid cols-${infoCols}">
          ${infoCells
            .map(
              (c) => `
            <div class="info-cell">
              <div class="info-k">${esc(c.k)}</div>
              <div class="info-v">${c.v}</div>
            </div>`,
            )
            .join("")}
        </div>

        <div class="kv-two-col">
          <div class="kv-col">
            <div class="kv-row"><span class="kv-k">${esc(tr("lss_purchase_account", "Purchase account"))}</span><span class="kv-v">${esc(pb.purchaseAccount)}</span></div>
            <div class="kv-row"><span class="kv-k">${esc(tr("lss_supplier_company", "Supplier (company)"))}</span><span class="kv-v">${esc(pb.supplierCompany)}</span></div>
            <div class="kv-row"><span class="kv-k">${esc(tr("lss_payment_condition", "Payment condition"))}</span><span class="kv-v">${esc(pb.paymentCondition)}</span></div>
            <div class="kv-row"><span class="kv-k">${esc(tr("lss_branch_condition", "Branch condition"))}</span><span class="kv-v">${esc(pb.branchCondition)}</span></div>
          </div>
          <div class="kv-col">
            ${salesAccountsHtml}
            <div class="kv-row"><span class="kv-k">${esc(tr("col_notify_party", "Notify party"))}</span><span class="kv-v">${esc(pb.notifyParty)}</span></div>
          </div>
        </div>

        <div class="sub-section">
          <div class="sub-title">${esc(tr("lss_goods_purchase", "Goods — purchase"))}</div>
          <table class="data-table">
            <thead>
              <tr>
                <th class="w-num">#</th>
                <th>${esc(tr("col_goods_name", "Goods"))}</th>
                <th>${esc(`${tr("col_brand", "Brand")} / ${tr("col_size", "Size")}`)}</th>
                <th>${esc(tr("col_origin", "Origin"))}</th>
                <th class="num">${esc(tr("lbl_qty", "Qty"))}</th>
                <th class="num">${esc(tr("lbl_gross_wt_kg", "Gross Wt (Kg)"))}</th>
                <th class="num">${esc(tr("lbl_net_wt_kg", "Net Wt (Kg)"))}</th>
                ${
                  statement.canViewFinancials
                    ? `
                  <th class="num">${esc(tr("lss_col_price", "Price"))} (${bc})</th>
                  <th class="num">${esc(tr("lss_col_amount", "Amount"))} (${bc})</th>
                  <th class="num">${esc(tr("lss_col_final", "Final"))} (${fc})</th>
                `
                    : ""
                }
              </tr>
            </thead>
            <tbody>
              ${pb.goodsLines
                .map(
                  (g) => `
                <tr>
                  <td class="num ltr">${g.no}</td>
                  <td class="bold">${esc(g.goodsName)}</td>
                  <td>${esc(g.brandSize)}</td>
                  <td>${esc(g.origin)}</td>
                  <td class="num ltr bold txt-emerald">${fmtQty(g.qty, g.unit, false)}</td>
                  <td class="num ltr">${fmtKg(g.grossKg)}</td>
                  <td class="num ltr">${fmtKg(g.netKg)}</td>
                  ${
                    statement.canViewFinancials
                      ? `
                    <td class="num ltr">${fmtMoney(g.unitPrice)}</td>
                    <td class="num ltr bold">${fmtMoney(g.amount)}</td>
                    <td class="num ltr bold">${fmtMoney(g.finalAmount)}</td>
                  `
                      : ""
                  }
                </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>

        ${renderPaymentSection(pb.payments, "purchase", pb.currencyCode, pb.finalCurrencyCode)}
        ${renderContainersTable(
          `${tr("lss_containers_purchase_loading", "Containers — purchase loading")} (${pb.loadingNo !== "—" ? pb.loadingNo : pb.billNo})`,
          pb.containers,
          false,
        )}
      </section>
    `;
  };

  const renderSaleBill = (sb: LotStatementSaleBill): string => {
    const bc = esc((sb.currencyCode || "").toUpperCase());
    const fc = esc((sb.finalCurrencyCode || "").toUpperCase());

    const infoCells = [
      { k: tr("lss_bill_no", "Bill no."), v: `<span class="mono ltr bold">${esc(sb.billNo)}</span>` },
      { k: tr("col_date", "Date"), v: `<span class="mono ltr">${esc(sb.date)}</span>` },
      ...(statement.canViewFinancials
        ? [
            {
              k: tr("lss_currency_rate", "Currency / rate"),
              v: `<span class="ltr">${formatFxBadge(sb.currencyCode, sb.exchangeRate, sb.fxOperator, sb.finalCurrencyCode)}</span>`,
            },
          ]
        : []),
      { k: tr("col_invoice_type", "Invoice type"), v: `<span class="bold">${esc(sb.invoiceType)}</span>` },
      {
        k: tr("col_loading_bl", "Loading / B-L"),
        v: `<span class="mono ltr">${esc([sb.loadingNo !== "—" ? sb.loadingNo : "", sb.blNo !== "—" ? `B/L ${sb.blNo}` : ""].filter(Boolean).join(" · ") || "—")}</span>`,
      },
      {
        k: tr("lss_stock_after_sale", "Stock after sale"),
        v: `<span class="mono ltr bold txt-navy">${esc(sb.stockAfterSaleLabel)}</span>`,
      },
    ];

    return `
      <section class="bill-card bill-sale" data-bill-kind="sale" data-sale-index="${sb.saleIndex}">
        <div class="bill-banner banner-crimson">
          <span>${esc(tr("lss_sales_bill_heading", "SALES BILL"))} ${sb.saleIndex} — <span class="ltr">${esc(sb.billNo)}</span> · ${esc(sb.saleType)}</span>
          <span class="ltr">${esc(sb.date)}</span>
        </div>

        <div class="info-grid cols-${infoCols}">
          ${infoCells
            .map(
              (c) => `
            <div class="info-cell">
              <div class="info-k">${esc(c.k)}</div>
              <div class="info-v">${c.v}</div>
            </div>`,
            )
            .join("")}
        </div>

        <div class="kv-two-col">
          <div class="kv-col">
            <div class="kv-row"><span class="kv-k">${esc(tr("lss_sales_customer", "Sales account (customer)"))}</span><span class="kv-v">${esc(sb.customerAccount)}</span></div>
            <div class="kv-row"><span class="kv-k">${esc(tr("col_notify_party", "Notify party"))}</span><span class="kv-v">${esc(sb.notifyParty)}</span></div>
            <div class="kv-row"><span class="kv-k">${esc(tr("lss_source_purchase", "Source purchase"))}</span><span class="kv-v ltr">${esc([sb.sourcePurchaseNo, sb.sourcePurchaseAccount !== "—" ? sb.sourcePurchaseAccount : ""].filter(Boolean).join(" · "))}</span></div>
          </div>
          <div class="kv-col">
            <div class="kv-row"><span class="kv-k">${esc(tr("lss_payment_condition", "Payment condition"))}</span><span class="kv-v">${esc(sb.paymentCondition)}</span></div>
            <div class="kv-row"><span class="kv-k">${esc(tr("lss_branch_condition", "Branch condition"))}</span><span class="kv-v">${esc(sb.branchCondition)}</span></div>
            <div class="kv-row"><span class="kv-k">${esc(tr("lss_sold_out_of_lot", "Sold (out of lot)"))}</span><span class="kv-v ltr bold txt-red">${fmtQty(sb.soldQty, sb.soldUnit, true)} · G: ${fmtKg(sb.soldGrossKg)} / N: ${fmtKg(sb.soldNetKg)} kg</span></div>
          </div>
        </div>

        <div class="sub-section">
          <div class="sub-title">${esc(tr("lss_goods_sold", "Goods — sold"))}</div>
          <table class="data-table">
            <thead>
              <tr>
                <th class="w-num">#</th>
                <th>${esc(tr("col_goods_name", "Goods"))}</th>
                <th>${esc(`${tr("col_brand", "Brand")} / ${tr("col_size", "Size")}`)}</th>
                <th>${esc(tr("col_origin", "Origin"))}</th>
                <th class="num">${esc(tr("col_qty_out", "Qty out"))}</th>
                <th class="num">${esc(tr("lbl_gross_wt_kg", "Gross Wt (Kg)"))}</th>
                <th class="num">${esc(tr("lbl_net_wt_kg", "Net Wt (Kg)"))}</th>
                ${
                  statement.canViewFinancials
                    ? `
                  <th class="num">${esc(tr("lss_col_price", "Price"))} (${bc})</th>
                  <th class="num">${esc(tr("lss_col_amount", "Amount"))} (${bc})</th>
                  <th class="num">${esc(tr("lss_col_final", "Final"))} (${fc})</th>
                `
                    : ""
                }
              </tr>
            </thead>
            <tbody>
              ${sb.goodsLines
                .map(
                  (g) => `
                <tr>
                  <td class="num ltr">${g.no}</td>
                  <td class="bold">${esc(g.goodsName)}</td>
                  <td>${esc(g.brandSize)}</td>
                  <td>${esc(g.origin)}</td>
                  <td class="num ltr bold txt-red">${fmtQty(g.qty, g.unit, true)}</td>
                  <td class="num ltr">${fmtKg(g.grossKg)}</td>
                  <td class="num ltr">${fmtKg(g.netKg)}</td>
                  ${
                    statement.canViewFinancials
                      ? `
                    <td class="num ltr">${fmtMoney(g.unitPrice)}</td>
                    <td class="num ltr bold">${fmtMoney(g.amount)}</td>
                    <td class="num ltr bold">${fmtMoney(g.finalAmount)}</td>
                  `
                      : ""
                  }
                </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>

        ${renderPaymentSection(sb.payments, "sale", sb.currencyCode, sb.finalCurrencyCode)}
        ${renderContainersTable(
          `${tr("lss_containers_sale_loading", "Containers — sale")} (${sb.billNo})`,
          sb.containers,
          true,
        )}
      </section>
    `;
  };

  const fcGlobal = esc((statement.result.finalCurrencyCode || statement.company.baseCurrency || "").toUpperCase());

  const allSalesSectionHtml =
    statement.allSalesTable.rows.length > 0
      ? `
    <section class="bill-card all-sales-card" data-section="all-sales">
      <div class="bill-banner banner-navy">
        <span>${esc(tr("lss_all_sales_one_table", "ALL SALES — ONE TABLE"))} (${statement.allSalesTable.rows.length})</span>
        <span>${esc(statement.lot.lotNo)}</span>
      </div>
      <div class="sub-section">
        <table class="data-table">
          <thead>
            <tr>
              <th class="w-num">#</th>
              <th>${esc(tr("col_sales_entry", "Sales Bill"))}</th>
              <th>${esc(tr("col_date", "Date"))}</th>
              <th>${esc(tr("col_customer", "Customer"))}</th>
              <th>${esc(tr("col_notify_party", "Notify party"))}</th>
              <th>${esc(tr("col_invoice_type", "Invoice type"))}</th>
              <th>${esc(tr("col_loading_bl", "Loading / B-L"))}</th>
              <th class="num">${esc(tr("col_qty_out", "Qty out"))}</th>
              <th class="num">${esc(tr("lbl_net_wt_kg", "Net Wt (Kg)"))}</th>
              <th class="num">${esc(tr("lss_stock_after_sale", "Stock after sale"))}</th>
              ${
                statement.canViewFinancials
                  ? `
                <th class="num">${esc(tr("lss_total_sale", "Total sale"))} (${fcGlobal})</th>
                <th class="num">${esc(tr("lss_received_so_far", "Received"))} (${fcGlobal})</th>
                <th class="num">${esc(tr("lss_remaining_to_receive", "Remaining"))} (${fcGlobal})</th>
              `
                  : ""
              }
            </tr>
          </thead>
          <tbody>
            ${statement.allSalesTable.rows
              .map(
                (r) => `
              <tr>
                <td class="num ltr">${r.no}</td>
                <td class="mono ltr bold txt-red">${esc(r.billNo)}</td>
                <td class="mono ltr">${esc(r.date)}</td>
                <td>${esc(r.customer)}</td>
                <td>${esc(r.notifyParty)}</td>
                <td>${esc(r.invoiceType)}</td>
                <td class="mono ltr">${esc(r.loadingBl)}</td>
                <td class="num ltr bold txt-red">${fmtQty(r.qtyOut, r.unit, true)}</td>
                <td class="num ltr">${fmtKg(r.netKg)}</td>
                <td class="num ltr bold">${esc(r.stockAfterSaleLabel)}</td>
                ${
                  statement.canViewFinancials
                    ? `
                  <td class="num ltr bold">${fmtMoney(r.totalSaleFinal)}</td>
                  <td class="num ltr txt-emerald">${fmtMoney(r.receivedFinal)}</td>
                  <td class="num ltr ${(r.remainingFinal ?? 0) > 0.05 ? "txt-red" : ""}">${fmtMoney(r.remainingFinal)}</td>
                `
                    : ""
                }
              </tr>`,
              )
              .join("")}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="7" class="bold">${esc(tr("lss_total_sales_row", "Total sales"))}</td>
              <td class="num ltr bold txt-red">− ${esc(statement.allSalesTable.totals.qtyLabel)}</td>
              <td class="num ltr bold">${fmtKg(statement.allSalesTable.totals.netKg)}</td>
              <td class="num ltr bold">${esc(statement.result.balanceQtyLabel)}</td>
              ${
                statement.canViewFinancials
                  ? `
                <td class="num ltr bold">${fcGlobal} ${fmtMoney(statement.allSalesTable.totals.totalSalesFinal)}</td>
                <td class="num ltr bold txt-emerald">${fcGlobal} ${fmtMoney(statement.allSalesTable.totals.receivedFinal)}</td>
                <td class="num ltr bold ${(statement.allSalesTable.totals.remainingFinal ?? 0) > 0.05 ? "txt-red" : ""}">${fcGlobal} ${fmtMoney(statement.allSalesTable.totals.remainingFinal)}</td>
              `
                  : ""
              }
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  `
      : "";

  const showGrossMargin = statement.canViewFinancials && statement.result.grossMarginFinal !== null;
  const marginVal = statement.result.grossMarginFinal ?? 0;

  const orientationLabel =
    orientation === "landscape" ? tr("lss_landscape", "Landscape") : tr("lss_portrait", "Portrait");

  const companyMetaLines = [
    [statement.company.branchName, statement.company.countryName]
      .filter((x) => x && x !== "—")
      .join(" · "),
    statement.company.address,
    [statement.company.phone, statement.company.email, statement.company.website].filter(Boolean).join(" · "),
  ].filter(Boolean);

  return `<!DOCTYPE html>
<html lang="${esc(lang)}" dir="${dir}" data-erp-paginate="true">
<head>
  <meta charset="utf-8" />
  <title>${esc(tr("lss_title", "Lot Stock Statement"))} — ${esc(statement.lot.lotNo)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      font-family: "Inter", "Segoe UI", "Noto Sans Arabic", "Noto Nastaliq Urdu", Arial, sans-serif;
      font-size: ${orientation === "landscape" ? "9.5pt" : "9.2pt"};
      line-height: 1.38;
      color: #0f172a;
      background: #ffffff;
    }
    .ltr { direction: ltr; unicode-bidi: embed; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .bold { font-weight: 700; }
    .txt-navy { color: #163a70; }
    .txt-emerald { color: #047857; }
    .txt-red { color: #b91c1c; }

    #__frag {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 14px;
      border-bottom: 2.5px solid #163a70;
      padding-bottom: 8px;
    }
    .brand-side {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }
    .brand-logo {
      width: 46px;
      height: 46px;
      border-radius: 6px;
      border: 1px solid #cbd5e1;
      background: #163a70;
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 10pt;
      overflow: hidden;
      flex-shrink: 0;
    }
    .brand-logo img { width: 100%; height: 100%; object-fit: contain; background: #fff; }
    .brand-name { font-size: 13pt; font-weight: 800; color: #0f172a; margin: 0; }
    .brand-line { font-size: 8.5pt; color: #475569; margin-top: 1px; }
    .title-side { text-align: ${rtl ? "left" : "right"}; }
    .doc-title { font-size: 14pt; font-weight: 900; color: #163a70; margin: 0; letter-spacing: 0.02em; }
    .doc-subtitle { font-size: 8.5pt; font-weight: 600; color: #475569; margin-top: 2px; }

    .lot-strip {
      display: grid;
      grid-template-columns: repeat(${infoCols}, minmax(0, 1fr));
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      background: #f8fafc;
      overflow: hidden;
    }
    .lot-cell {
      padding: 6px 8px;
      border-inline-end: 1px solid #e2e8f0;
      border-bottom: 1px solid #e2e8f0;
    }
    .lot-k { font-size: 7.5pt; font-weight: 700; text-transform: uppercase; color: #64748b; }
    .lot-v { font-size: 9.5pt; font-weight: 800; color: #0f172a; margin-top: 1px; }

    .badge {
      display: inline-block;
      padding: 1px 6px;
      border-radius: 999px;
      font-size: 7.8pt;
      font-weight: 800;
    }
    .badge-stock { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
    .badge-sold { background: #dbeafe; color: #1e40af; border: 1px solid #93c5fd; }
    .badge-warn { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; }
    .badge-neg { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
    .badge-muted { background: #f1f5f9; color: #475569; border: 1px solid #cbd5e1; }

    .bill-card {
      border: 1.5px solid #cbd5e1;
      border-radius: 6px;
      overflow: hidden;
      background: #ffffff;
    }
    .bill-purchase { border-color: #93c5fd; }
    .bill-sale { border-color: #fca5a5; }

    .bill-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 10px;
      color: #ffffff;
      font-size: 9.5pt;
      font-weight: 800;
    }
    .banner-navy { background: #163a70; }
    .banner-crimson { background: #b91c1c; }

    .info-grid {
      display: grid;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
    }
    .info-grid.cols-4 { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .info-grid.cols-6 { grid-template-columns: repeat(6, minmax(0, 1fr)); }
    .info-cell {
      padding: 5px 8px;
      border-inline-end: 1px solid #e2e8f0;
      border-bottom: 1px solid #e2e8f0;
    }
    .info-k { font-size: 7.3pt; font-weight: 700; text-transform: uppercase; color: #64748b; }
    .info-v { font-size: 9pt; font-weight: 700; color: #0f172a; margin-top: 1px; }

    .kv-two-col {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      border-bottom: 1px solid #e2e8f0;
    }
    .kv-col {
      padding: 5px 10px;
      border-inline-end: 1px solid #e2e8f0;
    }
    .kv-row {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      padding: 2px 0;
      border-bottom: 1px dashed #f1f5f9;
      font-size: 8.6pt;
    }
    .kv-row:last-child { border-bottom: none; }
    .kv-k { color: #64748b; font-weight: 600; flex-shrink: 0; }
    .kv-v { color: #0f172a; font-weight: 700; text-align: ${rtl ? "left" : "right"}; }

    .sub-section { padding: 6px 8px; }
    .sub-title {
      font-size: 8.2pt;
      font-weight: 800;
      text-transform: uppercase;
      color: #334155;
      margin-bottom: 4px;
      letter-spacing: 0.03em;
    }

    table.data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.5pt;
    }
    table.data-table th,
    table.data-table td {
      border: 1px solid #cbd5e1;
      padding: 4px 6px;
      text-align: start;
      vertical-align: middle;
    }
    table.data-table thead th {
      background: #f1f5f9;
      font-size: 7.8pt;
      font-weight: 800;
      text-transform: uppercase;
      color: #1e293b;
    }
    table.data-table tfoot td {
      background: #f8fafc;
      border-top: 1.5px solid #94a3b8;
    }
    table.data-table th.num,
    table.data-table td.num { text-align: end; }
    table.data-table th.w-num { width: 28px; text-align: end; }
    .empty-cell {
      text-align: center !important;
      color: #64748b;
      font-style: italic;
      padding: 7px !important;
    }

    .pay-summary-strip {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 6px;
      margin-top: 5px;
      padding: 5px 8px;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      background: #f8fafc;
    }
    .pay-metric .lbl { display: block; font-size: 7.3pt; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .pay-metric .val { display: block; font-size: 8.8pt; font-weight: 800; color: #0f172a; margin-top: 1px; }
    .pay-progress-lbl { display: flex; justify-content: space-between; align-items: baseline; }
    .progress-track {
      height: 6px;
      border-radius: 999px;
      background: #e2e8f0;
      overflow: hidden;
      margin-top: 3px;
    }
    .progress-fill { height: 100%; border-radius: 999px; }
    .fill-navy { background: #163a70; }
    .fill-crimson { background: #b91c1c; }

    .result-grid {
      display: grid;
      grid-template-columns: repeat(${showGrossMargin ? 4 : 3}, minmax(0, 1fr));
      gap: 8px;
    }
    .result-box {
      border: 1.5px solid #cbd5e1;
      border-radius: 6px;
      padding: 7px 10px;
      background: #f8fafc;
    }
    .result-box.res-p { border-color: #86efac; background: #f0fdf4; }
    .result-box.res-s { border-color: #fca5a5; background: #fef2f2; }
    .result-box.res-b { border-color: #93c5fd; background: #eff6ff; }
    .result-box.res-m { border-color: #cbd5e1; background: #f8fafc; }
    .res-k { font-size: 7.8pt; font-weight: 800; text-transform: uppercase; color: #475569; }
    .res-v { font-size: 11pt; font-weight: 900; margin-top: 2px; }
    .res-sub { font-size: 8pt; font-weight: 600; color: #475569; margin-top: 2px; }

    .remarks-box {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 10px;
      min-height: 36px;
      font-size: 8.5pt;
    }
    .signatures-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 24px;
      padding-top: 22px;
      margin-top: 4px;
    }
    .sig-line {
      border-top: 1px solid #334155;
      padding-top: 4px;
      text-align: center;
      font-size: 8.3pt;
      font-weight: 700;
      color: #334155;
    }
    .doc-meta-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-top: 1px solid #e2e8f0;
      padding-top: 5px;
      font-size: 7.8pt;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div id="__frag">
    <!-- 1. Company / Branch Header -->
    <header class="doc-header">
      <div class="brand-side">
        <div class="brand-logo">
          ${
            statement.company.logoUrl
              ? `<img src="${esc(statement.company.logoUrl)}" alt="${esc(statement.company.companyName)}" />`
              : `<span>ERP</span>`
          }
        </div>
        <div>
          <h1 class="brand-name">${esc(statement.company.companyName)}</h1>
          ${companyMetaLines.map((line) => `<div class="brand-line">${esc(line)}</div>`).join("")}
        </div>
      </div>
      <div class="title-side">
        <h2 class="doc-title">${esc(tr("lss_title", "Lot Stock Statement"))}</h2>
        <div class="doc-subtitle">${esc(tr("lss_subtitle", "Purchase bill → Loading → Sales bills"))}</div>
      </div>
    </header>

    <!-- 2. Lot Info Strip -->
    <section class="lot-strip" data-section="lot-info">
      <div class="lot-cell">
        <div class="lot-k">${esc(tr("col_lot_name", "Lot No"))}</div>
        <div class="lot-v mono ltr txt-navy">${esc(statement.lot.lotNo)}</div>
      </div>
      <div class="lot-cell">
        <div class="lot-k">${esc(tr("lss_date_range", "Date from – to"))}</div>
        <div class="lot-v mono ltr">${esc(statement.lot.dateFrom)} – ${esc(statement.lot.dateTo)}</div>
      </div>
      <div class="lot-cell">
        <div class="lot-k">${esc(tr("col_goods_name", "Goods"))}</div>
        <div class="lot-v">${esc(statement.lot.goodsName)}</div>
      </div>
      <div class="lot-cell">
        <div class="lot-k">${esc(tr("col_status", "Status"))}</div>
        <div class="lot-v">${statusBadge}</div>
      </div>
      <div class="lot-cell">
        <div class="lot-k">${esc(tr("col_origin", "Origin"))}</div>
        <div class="lot-v">${esc(statement.lot.origin)}</div>
      </div>
      <div class="lot-cell">
        <div class="lot-k">${esc(`${tr("col_brand", "Brand")} / ${tr("col_size", "Size")}`)}</div>
        <div class="lot-v">${esc([statement.lot.brand, statement.lot.size].filter((x) => x && x !== "—").join(" / ") || "—")}</div>
      </div>
    </section>

    <!-- 3. Purchase Bill Block(s) -->
    ${statement.purchaseBills.map((pb, idx) => renderPurchaseBill(pb, idx)).join("")}

    <!-- 4. Sales Bill 1..N Blocks (chronological; omitted when 0 sales) -->
    ${statement.salesBills.map((sb) => renderSaleBill(sb)).join("")}

    <!-- 5. All Sales — One Table (omitted when 0 sales) -->
    ${allSalesSectionHtml}

    <!-- 6. Lot Result -->
    <section class="result-grid" data-section="lot-result">
      <div class="result-box res-p">
        <div class="res-k">${esc(tr("lss_res_purchase_in", "Purchase (in)"))}</div>
        <div class="res-v ltr txt-emerald">${esc(statement.result.purchaseQtyLabel)}</div>
        <div class="res-sub ltr">
          G: ${fmtKg(statement.result.purchaseGrossKg)} / N: ${fmtKg(statement.result.purchaseNetKg)} kg
          ${statement.canViewFinancials ? ` · ${fcGlobal} ${fmtMoney(statement.result.totalPurchaseFinal)}` : ""}
        </div>
      </div>
      <div class="result-box res-s">
        <div class="res-k">${esc(tr("lss_res_sales_out", "Sales (out)"))}</div>
        <div class="res-v ltr txt-red">${statement.salesBills.length > 0 ? "− " : ""}${esc(statement.result.salesQtyLabel)}</div>
        <div class="res-sub ltr">
          G: ${fmtKg(statement.result.salesGrossKg)} / N: ${fmtKg(statement.result.salesNetKg)} kg
          ${statement.canViewFinancials ? ` · ${fcGlobal} ${fmtMoney(statement.result.totalSalesFinal)}` : ""}
        </div>
      </div>
      <div class="result-box res-b">
        <div class="res-k">${esc(tr("lss_res_balance_stock", "Balance stock"))}</div>
        <div class="res-v ltr txt-navy">${esc(statement.result.balanceQtyLabel)}</div>
        <div class="res-sub ltr">= ${esc(tr("lss_purchase_minus_sales", "Purchase − Sales"))} · N: ${fmtKg(statement.result.balanceNetKg)} kg</div>
      </div>
      ${
        showGrossMargin
          ? `
        <div class="result-box res-m" data-testid="lss-gross-margin">
          <div class="res-k">${esc(tr("lss_res_gross_margin", "Gross margin (sales − purchase)"))}</div>
          <div class="res-v ltr ${marginVal < 0 ? "txt-red" : "txt-emerald"}">${fcGlobal} ${fmtMoney(marginVal)}</div>
          <div class="res-sub">${esc(tr("lss_converted_saved_rates", "Converted at each bill's saved rate"))}</div>
        </div>
      `
          : ""
      }
    </section>

    <!-- 7. Remarks, Signatures & Print Metadata -->
    <section class="remarks-box">
      <span class="bold">${esc(tr("lss_remarks", "Remarks"))}:</span>
      <span>${esc(statement.remarks || "—")}</span>
    </section>

    <section class="signatures-grid">
      <div class="sig-line">${esc(tr("lss_prepared_by", "Prepared By"))}</div>
      <div class="sig-line">${esc(tr("lss_checked_by", "Checked By"))}</div>
      <div class="sig-line">${esc(tr("lss_approved_by", "Approved By"))}</div>
    </section>

    <footer class="doc-meta-footer">
      <span>${esc(tr("lss_printed_by", "Printed by"))} ${esc(statement.printedBy)} · <span class="ltr">${esc(formatPrintedTimestamp(statement.printedAtIso))}</span></span>
      <span class="ltr">${esc(statement.lot.lotNo)} · ${esc(orientationLabel)}</span>
    </footer>
  </div>
</body>
</html>`;
}
