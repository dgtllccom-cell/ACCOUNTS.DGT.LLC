import { withGroupSeal } from "@/lib/print-templates/group-seal";
import { generateReportHtml, escapeHtml, formatMoney, formatNumber, formatDate, type ERPCompanyInfo, type ERPFilterPill, type ERPKpiCard } from "./erp-report-template-builder";
import { printStore } from "@/lib/store/print-store";
import { t as tUi } from "@/lib/i18n/ui";

export type PurchaseLoadingReportRow = {
  id: string;
  country: string;
  branch: string;
  purchaseBookingNo: string;
  salesAccount: string;
  purchaseAccount: string;
  goods: string;
  contractQty: number;
  grossWeight: number;
  tareWeight: number;
  netWeight: number;
  purchasePriceRate: number;
  totalPurchaseFc: number;
  advanceFc: number;
  remainingFc: number;
  currencyFc?: string;
  exchangeRate: number;
  finalAmountLc: number;
  finalAdvanceLc: number;
  finalRemainingLc: number;
  currencyLc?: string;
  loadedQty: number;
  remainingToLoad: number;
  loadingStatus: "Completed" | "Almost Complete" | "Partially Loaded" | "Not Loaded" | string;
};

export function openLoadingRecordsPrintReport(input: {
  rows: PurchaseLoadingReportRow[];
  companyInfo?: ERPCompanyInfo;
  filters?: ERPFilterPill[];
  lang?: string;
}) {
  if (typeof window === "undefined") return;

  const { rows, companyInfo = {}, filters = [], lang = "en" } = input;

  const totalContractQty = rows.reduce((sum, r) => sum + (r.contractQty || 0), 0);
  const totalGrossWt = rows.reduce((sum, r) => sum + (r.grossWeight || 0), 0);
  const totalTareWt = rows.reduce((sum, r) => sum + (r.tareWeight || 0), 0);
  const totalNetWt = rows.reduce((sum, r) => sum + (r.netWeight || 0), 0);
  const totalFcAmount = rows.reduce((sum, r) => sum + (r.totalPurchaseFc || 0), 0);
  const totalFcAdvance = rows.reduce((sum, r) => sum + (r.advanceFc || 0), 0);
  const totalFcRemaining = rows.reduce((sum, r) => sum + (r.remainingFc || 0), 0);
  const totalLcAmount = rows.reduce((sum, r) => sum + (r.finalAmountLc || 0), 0);
  const totalLcAdvance = rows.reduce((sum, r) => sum + (r.finalAdvanceLc || 0), 0);
  const totalLcRemaining = rows.reduce((sum, r) => sum + (r.finalRemainingLc || 0), 0);
  const totalLoadedQty = rows.reduce((sum, r) => sum + (r.loadedQty || 0), 0);
  const totalRemainingToLoad = rows.reduce((sum, r) => sum + (r.remainingToLoad || 0), 0);
  const fcCurrencies = Array.from(new Set(rows.map((row) => String(row.currencyFc || "USD").toUpperCase())));
  const lcCurrencies = Array.from(new Set(rows.map((row) => String(row.currencyLc || "LC").toUpperCase())));
  const reportFcCurrency = fcCurrencies.length === 1 ? fcCurrencies[0] : "FC";
  const reportLcCurrency = lcCurrencies.length === 1 ? lcCurrencies[0] : "LC";

  function getStatusBadge(status: string) {
    const s = status.toLowerCase();
    if (s.includes("completed") || s.includes("100%")) {
      return `<span class="badge badge-green">Completed</span>`;
    }
    if (s.includes("almost") || s.includes("99%")) {
      return `<span class="badge badge-green" style="background:#e0f2fe; color:#0369a1; border-color:#7dd3fc;">Almost Complete</span>`;
    }
    if (s.includes("partial") || s.includes("loaded")) {
      return `<span class="badge badge-amber">Partially Loaded</span>`;
    }
    return `<span class="badge badge-red">Not Loaded</span>`;
  }

  const mainTableHtml = `
    <table class="data-table">
      <thead>
        <tr>
          <th style="width: 15px;">+</th>
          <th style="width: 20px;">SR#</th>
          <th>Country</th>
          <th>Branch</th>
          <th>Purchase Booking No.</th>
          <th>Sales Account</th>
          <th>Purchase Account</th>
          <th>Goods</th>
          <th>Contract Qty</th>
          <th>Gross Wt</th>
          <th>Tare Wt (Empty)</th>
          <th>Net Wt</th>
          <th>Purchase Price Rate</th>
          <th>Total Purchase Amount (FC)</th>
          <th>Purchase Advance (FC)</th>
          <th>Purchase Remaining (FC)</th>
          <th>Ex. Rate</th>
          <th>Final Amount (LC)</th>
          <th>Final Advance (LC)</th>
          <th>Final Remaining (LC)</th>
          <th>Loaded Qty</th>
          <th>Remaining to Load</th>
          <th>Loading Status</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map((r, i) => `
          <tr>
            <td style="text-align: center; font-weight: 900; color: #64748b;">+</td>
            <td style="text-align: center; font-weight: 800;">${i + 1}</td>
            <td style="text-align: center;">${escapeHtml(r.country)}</td>
            <td style="text-align: center; font-weight: 700;">${escapeHtml(r.branch)}</td>
            <td style="font-family: monospace; font-weight: 900; color: #1e3a8a;">${escapeHtml(r.purchaseBookingNo)}</td>
            <td style="font-size: 7px;">${escapeHtml(r.salesAccount)}</td>
            <td style="font-size: 7px;">${escapeHtml(r.purchaseAccount)}</td>
            <td style="font-weight: 700; max-width: 90px;">${escapeHtml(r.goods)}</td>
            <td style="text-align: right; font-weight: 800;">${formatNumber(r.contractQty)} KG</td>
            <td style="text-align: right;">${formatNumber(r.grossWeight)} KG</td>
            <td style="text-align: right;">${formatNumber(r.tareWeight)} KG</td>
            <td style="text-align: right; font-weight: 800;">${formatNumber(r.netWeight)} KG</td>
            <td style="text-align: right; font-family: monospace;">${Number(r.purchasePriceRate || 0).toFixed(2)} ${escapeHtml(r.currencyFc || reportFcCurrency)}</td>
            <td style="text-align: right; font-family: monospace; font-weight: 800; color: #2563eb;">${formatMoney(r.totalPurchaseFc, r.currencyFc || reportFcCurrency)}</td>
            <td style="text-align: right; font-family: monospace; color: #059669;">${formatMoney(r.advanceFc, r.currencyFc || reportFcCurrency)}</td>
            <td style="text-align: right; font-family: monospace; color: #dc2626; font-weight: 800;">${formatMoney(r.remainingFc, r.currencyFc || reportFcCurrency)}</td>
            <td style="text-align: center; font-family: monospace;">${r.exchangeRate}</td>
            <td style="text-align: right; font-family: monospace; font-weight: 900; color: #059669;">${formatMoney(r.finalAmountLc, r.currencyLc || reportLcCurrency)}</td>
            <td style="text-align: right; font-family: monospace;">${formatMoney(r.finalAdvanceLc, r.currencyLc || reportLcCurrency)}</td>
            <td style="text-align: right; font-family: monospace; color: #dc2626; font-weight: 900;">${formatMoney(r.finalRemainingLc, r.currencyLc || reportLcCurrency)}</td>
            <td style="text-align: right; font-weight: 900; color: #059669;">${formatNumber(r.loadedQty)} KG</td>
            <td style="text-align: right; font-weight: 900; color: #dc2626;">${formatNumber(r.remainingToLoad)} KG</td>
            <td style="text-align: center;">${getStatusBadge(r.loadingStatus)}</td>
          </tr>
        `).join("")}

        <!-- Total Row -->
        <tr class="total-row">
          <td colspan="8" style="text-align: center;">TOTAL (${rows.length} RECORDED BILLS)</td>
          <td style="text-align: right;">${formatNumber(totalContractQty)} KG</td>
          <td style="text-align: right;">${formatNumber(totalGrossWt)} KG</td>
          <td style="text-align: right;">${formatNumber(totalTareWt)} KG</td>
          <td style="text-align: right;">${formatNumber(totalNetWt)} KG</td>
          <td></td>
          <td style="text-align: right; color: #2563eb;">${formatMoney(totalFcAmount, reportFcCurrency)}</td>
          <td style="text-align: right; color: #059669;">${formatMoney(totalFcAdvance, reportFcCurrency)}</td>
          <td style="text-align: right; color: #dc2626;">${formatMoney(totalFcRemaining, reportFcCurrency)}</td>
          <td></td>
          <td style="text-align: right; color: #059669;">${formatMoney(totalLcAmount, reportLcCurrency)}</td>
          <td style="text-align: right;">${formatMoney(totalLcAdvance, reportLcCurrency)}</td>
          <td style="text-align: right; color: #dc2626;">${formatMoney(totalLcRemaining, reportLcCurrency)}</td>
          <td style="text-align: right; color: #059669;">${formatNumber(totalLoadedQty)} KG</td>
          <td style="text-align: right; color: #dc2626;">${formatNumber(totalRemainingToLoad)} KG</td>
          <td></td>
        </tr>
      </tbody>
    </table>
  `;

  const kpis: ERPKpiCard[] = [
    { label: "TOTAL PURCHASE (FC)", value: `${formatMoney(totalFcAmount, reportFcCurrency)}`, color: "blue" },
    { label: "TOTAL ADVANCE (FC)", value: `${formatMoney(totalFcAdvance, reportFcCurrency)}`, color: "green" },
    { label: "TOTAL REMAINING (FC)", value: `${formatMoney(totalFcRemaining, reportFcCurrency)}`, color: "red" },
    { label: "TOTAL PURCHASE (LC)", value: `${formatMoney(totalLcAmount, reportLcCurrency)}`, color: "blue" },
    { label: "TOTAL ADVANCE (LC)", value: `${formatMoney(totalLcAdvance, reportLcCurrency)}`, color: "green" },
    { label: "TOTAL REMAINING (LC)", value: `${formatMoney(totalLcRemaining, reportLcCurrency)}`, color: "red" },
    { label: "TOTAL LOADED QTY", value: `${formatNumber(totalLoadedQty)} KG`, color: "green" },
    { label: "REMAINING TO LOAD", value: `${formatNumber(totalRemainingToLoad)} KG`, color: "amber" }
  ];

  const legendHtml = `
    <b>LOADING STATUS LEGEND:</b><br />
    [COMPLETE] Completed (100% Loaded)<br />
    [ALMOST] Almost Complete (75% - 99%)<br />
    [PARTIAL] Partially Loaded (1% - 74%)<br />
    [PENDING] Not Loaded (0%)
  `;

  // CSV Data for Export
  const csvHeaders = ["SR", "Country", "Branch", "Purchase Booking No", "Sales Account", "Purchase Account", "Goods", "Contract Qty", "Gross Wt", "Tare Wt", "Net Wt", "Rate", "Total Purchase FC", "Advance FC", "Remaining FC", "Ex Rate", "Total Purchase LC", "Advance LC", "Remaining LC", "Loaded Qty", "Remaining to Load", "Loading Status"];
  const csvRows = rows.map((r, i) => [
    i + 1, r.country, r.branch, r.purchaseBookingNo, r.salesAccount, r.purchaseAccount, r.goods, r.contractQty, r.grossWeight, r.tareWeight, r.netWeight, r.purchasePriceRate, r.totalPurchaseFc, r.advanceFc, r.remainingFc, r.exchangeRate, r.finalAmountLc, r.finalAdvanceLc, r.finalRemainingLc, r.loadedQty, r.remainingToLoad, r.loadingStatus
  ]);
  const csvData = [csvHeaders.join(","), ...csvRows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","))].join("\n");

  const html = generateReportHtml({
    reportKind: "accounting",
    title: tUi(lang, "prep.loading_records_title", "Purchase Loading Records Report").toUpperCase(),
    orientation: "landscape",
    companyInfo,
    filters: [
      { label: "Country", value: companyInfo.country || "All Countries" },
      { label: "Branch", value: companyInfo.branch || "All Branches" },
      { label: "Currency (FC)", value: reportFcCurrency },
      { label: "Local Currency (LC)", value: reportLcCurrency },
      { label: "Exchange Rate Type", value: "Daily Rate" },
      ...filters
    ],
    kpis,
    mainTableHtml,
    legendHtml,
    csvData,
    lang
  });

  try {
    printStore.openPrint(html, tUi(lang, "prep.loading_records_title", "Purchase Loading Records Report"), { lang });
    return;
  } catch (e) {
    console.warn("Could not open in printStore, falling back to window.open", e);
  }

  const printWindow = window.open("", "_blank");
  if (printWindow) {
    printWindow.document.open();
    printWindow.document.write(withGroupSeal(html));
    printWindow.document.close();
  }
}

