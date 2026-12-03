import { t } from "@/lib/i18n/ui";
import { translateHeader } from "@/lib/i18n/table-headers";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { printStore } from "@/lib/store/print-store";
import { toBaseAmount, type FxOperator } from "@/lib/purchases/fx-operator";

export type PurchaseReportData = {
  [key: string]: any;
  id: string;
  purchaseBookingOrderNumber: string;
  purchaseDate: string;
  bookingDate: string;
  purchaseAccountName: string;
  purchaseAccountNumber: string;
  salesAccountName: string;
  salesAccountNumber: string;
  supplierName: string;
  buyerName: string;
  productName: string;
  goodsDescription: string;
  quantity: number;
  unit: string;
  totalWeight: number;
  containerCount: number;
  purchaseRate: number;
  totalPurchaseAmount: number;
  currency: string;
  finalCurrency?: string;
  status: string;
  currentStep?: string;
  nextStep?: string;
  paymentStatus: string;
  containerStatus?: string;
  inventoryStatus?: string;
  deliveryStatus?: string;
  finalDeliveryStatus?: string;
  branchName: string;
  countryName: string;
  createdAt: string;
  totalGrossWeight?: number;
  totalNetWeight?: number;
  purchaseAmount?: number;
  finalAmount?: number;
  form_data?: any;
  supplier_company_id?: string;
  audit: {
    userName: string;
    userId: string;
    branchCode: string;
  };
  paymentHistory?: any[];
};

function escapeHtml(value: string) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const DASH = "—";

function sourceText(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  const result = String(value).trim();
  return /^(?:-|–|—|n\/?a)$/i.test(result) ? "" : result;
}

function sourceNumber(value: unknown): number | null {
  if (!sourceText(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function sourceCurrency(value: unknown): string {
  const code = sourceText(value).split(/\s+/)[0].toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : "";
}

type SourceFx = { rate: number | null; op: FxOperator | null };

function resolveSourceFx(rateValue: unknown, opValue: unknown): SourceFx {
  const rate = sourceNumber(rateValue);
  const op = sourceText(opValue);
  return { rate: rate !== null && rate > 0 ? rate : null, op: op === "*" || op === "/" ? op : null };
}

function sourceFinalAmount(
  savedFinal: unknown,
  originalAmount: number | null,
  purchaseCurrency: string,
  finalCurrency: string,
  fx: SourceFx,
): number | null {
  if (!finalCurrency) return null;
  const saved = sourceNumber(savedFinal);
  if (saved !== null) return saved;
  if (originalAmount === null || !purchaseCurrency) return null;
  if (purchaseCurrency === finalCurrency) return originalAmount;
  if (fx.rate === null || fx.op === null) return null;
  const converted = toBaseAmount(originalAmount, fx.rate, fx.op);
  return Number.isFinite(converted) ? converted : null;
}

function sourceFxLabel(purchaseCurrency: string, finalCurrency: string, fx: SourceFx) {
  if (!purchaseCurrency || !finalCurrency || purchaseCurrency === finalCurrency || fx.rate === null || fx.op === null) return DASH;
  return `${fx.op === "/" ? "÷" : "×"} ${fx.rate.toLocaleString("en-US", { maximumFractionDigits: 6 })}`;
}

function formatMoney(value: unknown) {
  return Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatNumber(value: unknown) {
  return Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatDate(value: string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function getCurrencySymbol(c: string) {
  if (!c) return "";
  const upper = c.toUpperCase();
  if (upper === "USD") return "$";
  if (upper === "AED") return "د.إ";
  if (upper === "PKR") return "₨";
  if (upper === "AFN") return "؋";
  if (upper === "INR") return "₹";
  return upper;
}

export function openPurchaseA4ReportWindow(input: {
  title: string;
  subtitle?: string;
  autoPrint?: boolean;
  purchaseData: PurchaseReportData;
  lang?: string;
  /** Source-based presentation for the Purchase Booking wizard only, independent of preview pagination. */
  presentation?: "purchase-booking-wizard";
  /** Opt the wizard template into complete, measured A4 preview/download pages. */
  paginateInPreview?: boolean;
}) {
  if (typeof window === "undefined") return;

  const lang = (input.lang || "en") as SupportedLanguage;
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);

  const now = new Date();
  const stampTime = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });

  const sourceBased = input.presentation === "purchase-booking-wizard";
  const form = input.purchaseData.form_data?.form || {};
  // Same source priority as production: the stored form's Final Currency takes precedence.
  const bookedFinalCurrency = sourceBased ? sourceCurrency(form.secondaryCurrency) : "";
  const b = bookedFinalCurrency ? { ...input.purchaseData, finalCurrency: bookedFinalCurrency } : input.purchaseData;
  const goods = b.form_data?.goodsEntries || [];
  const printField = (value: string | undefined, legacyFallback: string) =>
    escapeHtml(sourceBased ? sourceText(value) || DASH : value || legacyFallback);
  const printDate = (value: string | undefined) =>
    sourceBased ? (sourceText(value) ? escapeHtml(formatDate(value)) : DASH) : formatDate(value);
  const bookingStatus = sourceText(b.status);
  const purchaseCurrencyFor = (g: any) => sourceCurrency(g?.currencyType) || sourceCurrency(form.currencyType)
    || sourceCurrency(b.currency) || sourceCurrency(g?.purchaseCurrency) || sourceCurrency(form.purchaseCurrency);
  const storedPurchaseCurrency = purchaseCurrencyFor(goods[0]);
  const storedFinalCurrency = bookedFinalCurrency || sourceCurrency(b.finalCurrency)
    || sourceCurrency(form.purchaseAccountCurrency) || sourceCurrency(form.salesAccountCurrency);
  const fxFor = (g?: any) => resolveSourceFx(
    sourceText(g?.exchangeRate) || sourceText(form.exchangeRate) || g?.rate2,
    sourceText(g?.op) || sourceText(g?.operator) || form.operator,
  );

  // Parse items from goodsEntries list
  let items: any[] = [];
  if (goods.length > 0) {
    items = goods.map((g: any, index: number) => {
      const qtyNo = Number(g.qtyNo || 0);
      const qtyKgs = Number(g.qtyKgs || 0);
      const emptyKgs = Number(g.emptyKgs || 0);
      const grossWt = qtyNo * qtyKgs;
      const netWt = qtyNo * (qtyKgs - emptyKgs);
      const rateKg = Number(g.coursePrice || 0);
      const rateTon = rateKg * 1000;
      const amountUsd = Number(g.totalAmount || 0);
      
      const purchCurr = g.purchaseCurrency || b.currency || form.purchaseCurrency || form.currencyType || "USD";
      const finalCurr = b.finalCurrency || form.purchaseAccountCurrency || form.salesAccountCurrency || "PKR";
      const exRate = Number(g.exchangeRate || form.exchangeRate || g.rate2 || 1);

      const original = sourceBased ? sourceNumber(g.totalAmount) : amountUsd;
      const sourcePurchaseCurrency = sourceBased ? purchaseCurrencyFor(g) : "";
      const sourceFx = sourceBased ? fxFor(g) : null;
      let finalAmountPkr = Number(g.finalAmount || 0);
      if (!sourceBased && !finalAmountPkr) {
        if (purchCurr === finalCurr) {
          finalAmountPkr = amountUsd;
        } else {
          if (purchCurr === "USD" && finalCurr === "PKR") {
            finalAmountPkr = amountUsd * exRate;
          } else if (purchCurr === "PKR" && finalCurr === "AED" && exRate > 1) {
            finalAmountPkr = amountUsd / exRate;
          } else if (purchCurr === "USD") {
            finalAmountPkr = amountUsd * exRate;
          } else {
            finalAmountPkr = amountUsd * exRate;
          }
        }
      }

      return {
        srNo: index + 1,
        goodsName: g.goodsName || "N/A",
        grade: g.size || "N/A",
        origin: g.origin || "N/A",
        quantity: qtyNo,
        qtyName: g.qtyName || "BAGS",
        packing: `${qtyKgs} KG / ${emptyKgs} KG`,
        grossWt,
        netWt,
        rateKg,
        rateTon,
        amountUsd: original,
        exRate,
        purchCurr: sourceBased ? sourcePurchaseCurrency || DASH : purchCurr,
        finalCurr: sourceBased ? storedFinalCurrency || DASH : finalCurr,
        fxLabel: sourceFx ? sourceFxLabel(sourcePurchaseCurrency, storedFinalCurrency, sourceFx) : "",
        finalAmountPkr: sourceFx
          ? sourceFinalAmount(g.finalAmount, original, sourcePurchaseCurrency, storedFinalCurrency, sourceFx)
          : finalAmountPkr
      };
    });
  } else {
    // Fallback if goods entries list is empty
    const defaultPurchCurr = b.currency || form.purchaseCurrency || form.currencyType || "USD";
    const defaultFinalCurr = b.finalCurrency || form.purchaseAccountCurrency || form.salesAccountCurrency || "PKR";
    const fallbackExRate = Number(form.exchangeRate || 0);
    const fallbackAmountUsd = b.totalPurchaseAmount || 0;
    const original = sourceBased ? sourceNumber(b.totalPurchaseAmount) : fallbackAmountUsd;
    const sourceFx = sourceBased ? fxFor() : null;

    items = [{
      srNo: 1,
      // only what the booking holds — never a sample product, grade or origin
      goodsName: b.productName || "—",
      grade: "—",
      origin: b.countryName || "—",
      quantity: b.quantity || 0,
      qtyName: b.unit || "BAGS",
      packing: `${b.totalWeight / (b.quantity || 1)} KG`,
      grossWt: b.totalWeight || 0,
      netWt: b.totalWeight || 0,
      rateKg: b.purchaseRate || 0,
      rateTon: (b.purchaseRate || 0) * 1000,
      amountUsd: original,
      exRate: fallbackExRate,
      purchCurr: sourceBased ? storedPurchaseCurrency || DASH : defaultPurchCurr,
      finalCurr: sourceBased ? storedFinalCurrency || DASH : defaultFinalCurr,
      fxLabel: sourceFx ? sourceFxLabel(storedPurchaseCurrency, storedFinalCurrency, sourceFx) : "",
      finalAmountPkr: sourceFx
        ? sourceFinalAmount(b.finalAmount, original, storedPurchaseCurrency, storedFinalCurrency, sourceFx)
        : (() => {
        if (b.finalAmount) return b.finalAmount;
        if (defaultPurchCurr === defaultFinalCurr) return fallbackAmountUsd;
        if (defaultPurchCurr === "USD" && defaultFinalCurr === "PKR") return fallbackAmountUsd * fallbackExRate;
        if (defaultPurchCurr === "PKR" && defaultFinalCurr === "AED" && fallbackExRate > 1) return fallbackAmountUsd / fallbackExRate;
        if (defaultPurchCurr === "USD") return fallbackAmountUsd * fallbackExRate;
        return fallbackAmountUsd * fallbackExRate;
      })()
    }];
  }

  // Calculate Aggregates
  const totalQuantity = items.reduce((sum, item) => sum + (item.quantity || 0), 0);
  const totalGrossWeight = items.reduce((sum, item) => sum + (item.grossWt || 0), 0);
  const totalNetWeight = items.reduce((sum, item) => sum + (item.netWt || 0), 0);
  const totalDeductions = Math.max(0, totalGrossWeight - totalNetWeight);
  const totalAmountUsd = items.reduce((sum, item) => sum + (item.amountUsd || 0), 0);
  const totalAmountPkr = items.reduce((sum, item) => sum + (item.finalAmountPkr || 0), 0);
  const avgRateKg = items.length > 0 ? items.reduce((sum, item) => sum + (item.rateKg || 0), 0) / items.length : 0;
  const avgRateTon = avgRateKg * 1000;

  const exRateVal = Number(form.exchangeRate || items[0]?.exRate || 0);
  const storedAdvance = sourceNumber(form.advancePercent);
  const advancePercentVal = sourceBased
    ? storedAdvance !== null && storedAdvance >= 0 && storedAdvance <= 100 ? storedAdvance : null
    : Number(form.advancePercent || 10);
  const advanceUsd = (totalAmountUsd * (advancePercentVal ?? 0)) / 100;
  const advancePkr = (totalAmountPkr * (advancePercentVal ?? 0)) / 100;
  const remainingUsd = totalAmountUsd - advanceUsd;
  const remainingPkr = totalAmountPkr - advancePkr;

  // A missing line must not turn a partial sum into a booking total.
  const hasPurchaseTotal = !!storedPurchaseCurrency && Number.isFinite(totalAmountUsd)
    && items.every((item) => item.amountUsd !== null && item.purchCurr === storedPurchaseCurrency);
  const hasFinalTotal = !!storedFinalCurrency && Number.isFinite(totalAmountPkr)
    && items.every((item) => item.finalAmountPkr !== null);
  const printPurchaseTotal = sourceBased && !hasPurchaseTotal ? DASH : formatMoney(totalAmountUsd);
  const printFinalTotal = sourceBased && !hasFinalTotal ? DASH : formatMoney(totalAmountPkr);
  const printRowMoney = (amount: number | null) => sourceBased && amount === null ? DASH : formatMoney(amount);
  const printRatio = advancePercentVal === null ? DASH : `${advancePercentVal}%`;
  const printPlannedMoney = (purchaseAmount: number, finalAmount: number) => {
    if (!sourceBased) {
      return `${formatMoney(purchaseAmount)} ${escapeHtml(items[0]?.purchCurr || "USD")} / ${formatMoney(finalAmount)} ${escapeHtml(items[0]?.finalCurr || "PKR")}`;
    }
    if (advancePercentVal === null) return DASH;
    const values = [
      hasPurchaseTotal ? `${formatMoney(purchaseAmount)} ${escapeHtml(storedPurchaseCurrency)}` : "",
      hasFinalTotal ? `${formatMoney(finalAmount)} ${escapeHtml(storedFinalCurrency)}` : "",
    ];
    return values.some(Boolean) ? values.map((value) => value || DASH).join(" / ") : DASH;
  };
  const printTermLabel = (name: string) => sourceBased
    ? `${translateHeader(lang, "Scheduled")} ${translateHeader(lang, name)}`
    : translateHeader(lang, name);
  const firstFxLabel = items[0]?.fxLabel || DASH;
  const printExchangeRate = sourceBased
    ? (items.every((item) => item.fxLabel === firstFxLabel) ? escapeHtml(firstFxLabel) : DASH)
    : exRateVal;

  const commonSessionHtml = `
    <!-- Branch Details Box Section -->
    <div class="border-box">
      <div class="box-header">🏢 Branch Details & User Session</div>
      <div class="session-grid">
        <div class="session-item"><span>${translateHeader(lang, "User ID")}:</span><span>${printField(b.audit?.userId, "USR-1001")}</span></div>
        <div class="session-item"><span>${translateHeader(lang, "Branch Name")}:</span><span>${escapeHtml(b.branchName || "—")}</span></div>
        <div class="session-item"><span>${translateHeader(lang, "Date")}:</span><span>${formatDate(b.bookingDate || b.purchaseDate)}</span></div>
        <div class="session-item"><span>${translateHeader(lang, "User Name")}:</span><span>${printField(b.audit?.userName, "SUPER ADMIN")}</span></div>
        <div class="session-item"><span>${translateHeader(lang, "Branch Code")}:</span><span>${printField(b.audit?.branchCode, "QTA-01")}</span></div>
        <div class="session-item"><span>${translateHeader(lang, sourceBased ? "Print Time" : "Time")}:</span><span>${stampTime}</span></div>
      </div>
    </div>
  `;

  const commonFooterHtml = `
    <!-- Stamp & Signatures -->
    <div class="footer-sign">
      <div class="disclaimer">
        ${sourceBased
          ? `${translateHeader(lang, "Booking Status")}: ${bookingStatus ? escapeHtml(translateHeader(lang, bookingStatus)) : DASH}`
          : "This is a system generated print sheet of Daman Business Group ERP accounts registry ledger. Double-entry transaction postings have been validated."}
      </div>
      <div class="stamp-box">
        <div class="stamp-circle">
          STAMP${sourceBased ? "" : `<br/><span style="font-size: 4px; color: #cbd5e1;">${translateHeader(lang, "VERIFIED")}</span>`}
        </div>
      </div>
      <div class="sign-box">
        <div class="sign-line">${printField(b.audit?.userName, "Admin User")}</div>
        <div class="sign-lbl">${translateHeader(lang, "PREPARED BY")}</div>
      </div>
      <div class="sign-box">
        <div class="sign-line">${sourceBased ? DASH : translateHeader(lang, "ERP Registrar")}</div>
        <div class="sign-lbl">${translateHeader(lang, "AUTHORIZED BY")}</div>
      </div>
    </div>
  `;

  // Template HTML containing 3 sequential sheets
  const html = `<!doctype html>
<html lang="${lang}" dir="${isRtl ? "rtl" : "ltr"}"${input.paginateInPreview ? ' data-erp-paginate="true"' : ""}>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${translateHeader(lang, sourceBased ? "Purchase Booking Order" : "Purchase Master Verification Report")}</title>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800;900&display=swap');
      @page { size: A4; margin: 8mm; }
      html, body { height: 100%; margin: 0; padding: 0; }
      body { background: #f1f5f9; color: #1e293b; font-family: 'Outfit', sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; font-size: 8.5px; }
      .wrap { padding: 20px; display: flex; flex-direction: column; gap: 20px; align-items: center; }
      .sheet {
        width: 210mm;
        max-width: 100%;
        min-height: 297mm;
        padding: 10mm;
        background: #ffffff;
        border: 1px solid #cbd5e1;
        box-shadow: 0 10px 30px rgba(15, 23, 42, 0.05);
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        gap: 12px;
        position: relative;
        text-align: left;
        overflow: hidden;
      }
      .border-box {
        border: 1px solid #e2e8f0;
        border-radius: 4px;
        overflow: hidden;
      }
      .box-header {
        background: #f8fafc;
        border-bottom: 1px solid #e2e8f0;
        padding: 5px 8px;
        font-size: 8px;
        font-weight: 800;
        color: #1e3a8a;
        text-transform: uppercase;
        letter-spacing: 0.3px;
      }
      
      /* Branding Header */
      .brand-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-bottom: 1px solid #cbd5e1;
        padding-bottom: 8px;
      }
      .brand-logo-title {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      .brand-logo-icon {
        width: 32px;
        height: 32px;
        color: #1e3a8a;
      }
      .brand-name {
        font-size: 13px;
        font-weight: 900;
        color: #1e3a8a;
        letter-spacing: 0.5px;
        line-height: 1;
      }
      .brand-tagline {
        font-size: 7px;
        color: #64748b;
        font-weight: 600;
        text-transform: uppercase;
        margin-top: 2px;
      }
      .doc-title-sec {
        text-align: right;
      }
      .doc-title {
        font-size: 13px;
        font-weight: 900;
        color: #1e3a8a;
        margin: 0;
        text-transform: uppercase;
        letter-spacing: 0.5px;
      }
      .doc-serial {
        font-size: 8px;
        font-weight: 700;
        color: #475569;
        font-family: monospace;
        margin-top: 3px;
      }
      
      /* Branch & Session Details Grid */
      .session-grid {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px 16px;
        padding: 8px;
        font-size: 8px;
        font-weight: 700;
        text-transform: uppercase;
        color: #64748b;
      }
      .session-item {
        display: flex;
        justify-content: space-between;
        border-bottom: 1px solid #f1f5f9;
        padding-bottom: 2px;
      }
      .session-item span:last-child {
        color: #0f172a;
      }

      /* Inner Details grid/tables */
      .grid-3 {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 10px;
      }
      .grid-2 {
        display: grid;
        grid-template-columns: repeat(2, 1fr);
        gap: 10px;
      }
      .info-table {
        width: 100%;
        border-collapse: collapse;
      }
      .info-table td {
        padding: 4px 6px;
        font-size: 7.5px;
        border-bottom: 1px solid #f1f5f9;
      }
      .info-table tr:last-child td {
        border-bottom: none;
      }
      .info-table td.lbl {
        color: #64748b;
        font-weight: 500;
        width: 45%;
      }
      .info-table td.val {
        font-weight: 700;
        color: #0f172a;
      }

      /* Data Tables */
      .data-table {
        width: 100%;
        border-collapse: collapse;
        text-align: left;
      }
      .data-table th {
        background: #1e3a8a;
        color: #ffffff;
        font-size: 7px;
        font-weight: 700;
        text-transform: uppercase;
        padding: 5px 8px;
        letter-spacing: 0.2px;
      }
      .data-table td {
        padding: 5px 8px;
        font-size: 7.5px;
        border-bottom: 1px solid #cbd5e1;
      }
      .data-table tr:last-child td {
        border-bottom: none;
      }

      /* Totaling Aggregates */
      .aggregates-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        border: 1px solid #e2e8f0;
        border-radius: 4px;
        overflow: hidden;
      }
      .aggregate-box {
        border-right: 1px solid #e2e8f0;
        border-bottom: 1px solid #e2e8f0;
        padding: 6px 8px;
        text-align: center;
      }
      .aggregate-box:nth-child(4n) { border-right: none; }
      .aggregate-box:nth-child(n+5) { border-bottom: none; }
      .aggregate-lbl { font-size: 6.5px; color: #64748b; font-weight: 700; text-transform: uppercase; }
      .aggregate-val { font-size: 9.5px; font-weight: 800; color: #0f172a; margin-top: 1px; }

      /* Stamp & signatures */
      .footer-sign {
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-top: 1px solid #cbd5e1;
        padding-top: 8px;
        margin-top: auto;
        font-size: 7.5px;
      }
      .disclaimer { width: 40%; color: #64748b; line-height: 1.3; }
      .stamp-circle {
        border: 1.5px dashed #cbd5e1;
        border-radius: 50%;
        width: 42px;
        height: 42px;
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        font-size: 5.5px;
        color: #94a3b8;
        font-weight: 800;
        text-transform: uppercase;
        line-height: 1.2;
      }
      .sign-box { width: 20%; text-align: center; }
      .sign-line { border-bottom: 1px solid #cbd5e1; height: 16px; margin-bottom: 3px; font-weight: bold; color: #0f172a; display: flex; align-items: flex-end; justify-content: center; font-style: italic; }
      .sign-lbl { font-size: 6.5px; font-weight: 700; color: #64748b; }

      @media print {
        body { background: #ffffff; }
        .wrap { padding: 0; gap: 0; }
        .sheet {
          border: none !important;
          box-shadow: none !important;
          margin: 0 !important;
          padding: 8mm 0 !important;
          page-break-after: always;
          min-height: 100vh !important;
          height: auto !important;
        }
        .sheet:last-child {
          page-break-after: avoid;
        }
      }
      ${input.paginateInPreview ? `
      /* The shared paginator measures content blocks at the actual A4 width. Its flow
         must not inherit the legacy template's full-viewport .sheet minimum. */
      html[data-erp-paginate], html[data-erp-paginate] body,
      html[data-erp-paginate] .wrap, html[data-erp-paginate] .sheet {
        min-height: 0 !important;
        height: auto !important;
        overflow: visible !important;
      }
      html[data-erp-paginate] .wrap, html[data-erp-paginate] .sheet {
        width: 100% !important;
        max-width: 100% !important;
        padding: 0 !important;
        margin: 0 !important;
        border: 0 !important;
        box-shadow: none !important;
        break-after: auto !important;
        page-break-after: auto !important;
      }
      ` : ""}
    </style>
  </head>
  <body>
    <div class="wrap">
      
      <!-- SHEET 1: BRANCH LOGISTICS REPORT -->
      <div class="sheet">
        <!-- Branding Header -->
        <div class="brand-header">
          <div class="brand-logo-title">
            <div class="brand-logo-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="width: 32px; height: 32px;">
                <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"></path>
              </svg>
            </div>
            <div>
              ${(b.companyName || b.purchaseCompanyName || b.countryName) ? `<div class="brand-name">${escapeHtml(b.companyName || b.purchaseCompanyName || b.countryName)}</div>` : ""}
              <div class="brand-tagline">${translateHeader(lang, "Enterprise ERP / Logistics Platform")}</div>
            </div>
          </div>
          <div class="doc-title-sec">
            <h2 class="doc-title">${translateHeader(lang, "BRANCH LOGISTICS REPORT")}</h2>
            <div class="doc-serial">Serial: PO-${escapeHtml(b.purchaseBookingOrderNumber)}</div>
          </div>
        </div>

        ${commonSessionHtml}

        <!-- Logistics cards -->
        <div class="grid-3">
          <!-- Card 1: BOOKING DETAILS -->
          <div class="border-box">
            <div class="box-header">👤 Booking Information</div>
            <table class="info-table">
              <tbody>
                <tr><td class="lbl">${translateHeader(lang, "Reference (Order ID)")}:</td><td class="val font-mono">${escapeHtml(b.purchaseBookingOrderNumber)}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Super S/N")}:</td><td class="val font-mono text-blue-700">${escapeHtml((b as any).super_admin_serial_number || (b as any).superAdminSerialNo || (b as any).form_data?.form?.superAdminSerialNo || "-")}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Cty S/N")}:</td><td class="val font-mono text-emerald-700">${escapeHtml((b as any).country_transaction_serial_number || (b as any).countrySerialNo || (b as any).form_data?.form?.countrySerialNo || "-")}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Br. S/N")}:</td><td class="val font-mono text-amber-700">${escapeHtml((b as any).branch_transaction_serial_number || (b as any).branchSerialNo || (b as any).form_data?.form?.branchSerialNo || "-")}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Purchase Date")}:</td><td class="val">${formatDate(b.purchaseDate)}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Booking Date")}:</td><td class="val">${formatDate(b.bookingDate)}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Exchange Rate")}:</td><td class="val font-mono">${printExchangeRate}${sourceBased ? "" : ` ${escapeHtml(items[0]?.finalCurr || "PKR")}`}</td></tr>
              </tbody>
            </table>
          </div>

          <!-- Card 2: SUPPLIER DETAILS -->
          <div class="border-box">
            <div class="box-header">🏢 Supplier Information</div>
            <table class="info-table">
              <tbody>
                <tr><td class="lbl">${translateHeader(lang, "Name")}:</td><td class="val">${printField(b.supplierName, "N/A")}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Contact Person")}:</td><td class="val">${printField(form.supplierContact, "-")}</td></tr>
              </tbody>
            </table>
          </div>

          <!-- Card 3: BUYER DETAILS -->
          <div class="border-box">
            <div class="box-header">👤 Buyer Information</div>
            <table class="info-table">
              <tbody>
                <tr><td class="lbl">${translateHeader(lang, "Name")}:</td><td class="val">${printField(b.buyerName, "N/A")}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Contact Person")}:</td><td class="val">${printField(form.customerContact, "-")}</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Shipment and Loading details -->
        <div class="grid-2">
          <!-- Shipment -->
          <div class="border-box">
            <div class="box-header">🚢 Shipment & Logistics</div>
            <table class="info-table">
              <tbody>
                <tr><td class="lbl">${translateHeader(lang, "Containers Count")}:</td><td class="val">${sourceBased ? printField(sourceText(form.containerCount), "") : `${b.containerCount || 1} FCL`}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Container Numbers")}:</td><td class="val font-mono truncate">${printField(form.containerNumbers, "N/A")}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Vessel / Carrier")}:</td><td class="val">${printField(form.vesselName, "N/A")}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Remarks / Sea Seal")}:</td><td class="val font-mono">${printField(form.sealNumber, "N/A")}</td></tr>
              </tbody>
            </table>
          </div>

          <!-- Loading & Transit -->
          <div class="border-box">
            <div class="box-header">📅 Loading & Transit Details</div>
            <table class="info-table">
              <tbody>
                <tr><td class="lbl">${translateHeader(lang, "Shipping Mode / Mode")}:</td><td class="val font-bold">${printField(form.shippingMode, "By Sea")}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Expected Loading Date")}:</td><td class="val">${formatDate(form.expectedLoadingDate || form.loadingDate)}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Loading Country/Port")}:</td><td class="val">${printField(form.loadingCountry, "N/A")} / ${printField(form.loadingPort || form.loadingBorder, "N/A")}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Received Date at Port")}:</td><td class="val font-bold text-blue-600 font-mono">${formatDate(form.receivedDate)}</td></tr>
                <tr><td class="lbl">${translateHeader(lang, "Received Country/Port")}:</td><td class="val">${printField(form.receivedCountry, "N/A")} / ${printField(form.receivedPort || form.receivedBorder, "N/A")}</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Special Instructions Remarks -->
          <!-- Special Instructions Remarks -->
        ${(b.form_data?.form?.showRemarksOnA4 !== false) ? `
        <div class="border-box">
          <div class="box-header">📝 Special Remarks & Narration Instructions</div>
          <div style="padding: 10px; font-size: 8px; line-height: 1.4; color: #334155; min-height: 60px; white-space: pre-line;">
            ${printField(form.orderReportRemarks || b.goodsDescription, "Standard purchase order report generated.")}
          </div>
        </div>
        ` : ""}

        <!-- Detailed Goods Specification List Table -->
        <div class="border-box">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 4%; text-align: center;">SR</th>
                <th style="width: 14%;">${translateHeader(lang, "Goods Specification")}</th>
                <th style="width: 8%; text-align: center;">${translateHeader(lang, "Origin")}</th>
                <th style="width: 8%; text-align: right;">${translateHeader(lang, "Quantity")}</th>
                <th style="width: 8%; text-align: right;">${translateHeader(lang, "Net Wt")}</th>
                <th style="width: 8%; text-align: center;">${translateHeader(lang, "Purch Curr")}</th>
                <th style="width: 8%; text-align: right;">${translateHeader(lang, "Rate")}</th>
                <th style="width: 10%; text-align: right;">${translateHeader(lang, "Amount")}</th>
                <th style="width: 8%; text-align: center;">${translateHeader(lang, "Ex. Rate")}</th>
                <th style="width: 8%; text-align: center;">${translateHeader(lang, "Final Curr")}</th>
                <th style="width: 10%; text-align: right;">${translateHeader(lang, "Final Amount")}</th>
              </tr>
            </thead>
            <tbody>
              ${items.map(item => `
                <tr>
                  <td style="text-align: center;">${item.srNo}</td>
                  <td style="font-weight: bold; color: #1e3a8a;">${escapeHtml(item.goodsName)}</td>
                  <td style="text-align: center;">${escapeHtml(item.origin)}</td>
                  <td style="text-align: right; font-weight: bold;">${formatNumber(item.quantity)} ${item.qtyName}</td>
                  <td style="text-align: right; font-family: monospace; font-weight: bold;">${formatNumber(item.netWt)} kg</td>
                  <td style="text-align: center; font-weight: bold;">${escapeHtml(item.purchCurr)}</td>
                  <td style="text-align: right; font-family: monospace;">${item.rateKg.toFixed(2)}</td>
                  <td style="text-align: right; font-family: monospace; font-weight: bold;">${printRowMoney(item.amountUsd)}</td>
                  <td style="text-align: center; font-family: monospace;">${sourceBased ? escapeHtml(item.fxLabel) : item.exRate}</td>
                  <td style="text-align: center; font-weight: bold; color: #059669;">${escapeHtml(item.finalCurr)}</td>
                  <td style="text-align: right; font-family: monospace; font-weight: 800; color: #059669;">${printRowMoney(item.finalAmountPkr)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        <!-- Totaling Aggregates Panel -->
        <div class="aggregates-grid">
          <div class="aggregate-box">
            <div class="aggregate-lbl">${translateHeader(lang, "Total Quantity")}</div>
            <div class="aggregate-val">${formatNumber(totalQuantity)} Units</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl">${translateHeader(lang, "Total Gross Weight")}</div>
            <div class="aggregate-val">${formatNumber(totalGrossWeight)} kg</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl">${translateHeader(lang, "Total Net Weight")}</div>
            <div class="aggregate-val">${formatNumber(totalNetWeight)} kg</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl" style="color: #ef4444;">${translateHeader(lang, "Total Deductions")}</div>
            <div class="aggregate-val" style="color: #ef4444;">${formatNumber(totalDeductions)} kg</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl">${translateHeader(lang, "Average Rate/KG")}</div>
            <div class="aggregate-val">${getCurrencySymbol(items[0]?.purchCurr || "USD")}${avgRateKg.toFixed(2)}</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl">${translateHeader(lang, "Average Rate/Ton")}</div>
            <div class="aggregate-val">${getCurrencySymbol(items[0]?.purchCurr || "USD")}${avgRateTon.toFixed(2)}</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl" style="color: #2563eb;">Total Purchase (${escapeHtml(items[0]?.purchCurr || "USD")})</div>
            <div class="aggregate-val font-mono" style="color: #2563eb;">${printPurchaseTotal}</div>
          </div>
          <div class="aggregate-box" style="background: #ecfdf5;">
            <div class="aggregate-lbl" style="color: #059669;">Grand Final (${escapeHtml(items[0]?.finalCurr || "PKR")})</div>
            <div class="aggregate-val font-mono" style="color: #059669;">${printFinalTotal}</div>
          </div>
        </div>

        <!-- General Ledger Double Entry details -->
        <div class="border-box">
          <div class="box-header">⚙️ ${sourceBased ? translateHeader(lang, "Account Details") : "General Ledger Double-Entry Posting"}</div>
          <table class="data-table">
            <thead>
              <tr style="background: #f1f5f9; color: #475569; font-size: 7px; font-weight: 700; border-bottom: 1px solid #cbd5e1;">
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc;">${translateHeader(lang, "Debit / Credit")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc;">${translateHeader(lang, "Account Code")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc;">${translateHeader(lang, "Account Name / Branch Location")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc; text-align: right;">${translateHeader(lang, "Debit (Dr)")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc; text-align: right;">${translateHeader(lang, "Credit (Cr)")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc; text-align: center;">${translateHeader(lang, "Currency")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="font-weight: bold; color: #2563eb;">${translateHeader(lang, "DEBIT (DR)")}</td>
                <td style="font-family: monospace; font-weight: bold;">${printField(b.purchaseAccountNumber, "AE-AC-0001")}</td>
                <td>
                  <strong>${escapeHtml(b.purchaseAccountName || "—")} (DR)</strong>
                  <span style="font-size: 6.5px; color: #64748b; display: block;">${escapeHtml(b.branchName || "—")}</span>
                </td>
                <td style="text-align: right; font-family: monospace; font-weight: bold; color: #2563eb;">${printFinalTotal}</td>
                <td style="text-align: right; color: #94a3b8;">-</td>
                <td style="text-align: center; font-weight: bold;">${escapeHtml(items[0]?.finalCurr || "PKR")}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; color: #059669;">${translateHeader(lang, "CREDIT (CR)")}</td>
                <td style="font-family: monospace; font-weight: bold;">${printField(b.salesAccountNumber, "SA-2001")}</td>
                <td>
                  <strong>${escapeHtml(b.salesAccountName || "—")} (CR)</strong>
                  <span style="font-size: 6.5px; color: #64748b; display: block;">${escapeHtml(b.branchName || "—")}</span>
                </td>
                <td style="text-align: right; color: #94a3b8;">-</td>
                <td style="text-align: right; font-family: monospace; font-weight: bold; color: #059669;">${printFinalTotal}</td>
                <td style="text-align: center; font-weight: bold;">${escapeHtml(items[0]?.finalCurr || "PKR")}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Detailed Goods Specification List Table -->
        <div class="border-box">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 4%; text-align: center;">SR</th>
                <th style="width: 14%;">${translateHeader(lang, "Goods Specification")}</th>
                <th style="width: 8%; text-align: center;">${translateHeader(lang, "Origin")}</th>
                <th style="width: 8%; text-align: right;">${translateHeader(lang, "Quantity")}</th>
                <th style="width: 8%; text-align: right;">${translateHeader(lang, "Net Wt")}</th>
                <th style="width: 8%; text-align: center;">${translateHeader(lang, "Purch Curr")}</th>
                <th style="width: 8%; text-align: right;">${translateHeader(lang, "Rate")}</th>
                <th style="width: 10%; text-align: right;">${translateHeader(lang, "Amount")}</th>
                <th style="width: 8%; text-align: center;">${translateHeader(lang, "Ex. Rate")}</th>
                <th style="width: 8%; text-align: center;">${translateHeader(lang, "Final Curr")}</th>
                <th style="width: 10%; text-align: right;">${translateHeader(lang, "Final Amount")}</th>
              </tr>
            </thead>
            <tbody>
              ${items.map(item => `
                <tr>
                  <td style="text-align: center;">${item.srNo}</td>
                  <td style="font-weight: bold; color: #1e3a8a;">${escapeHtml(item.goodsName)}</td>
                  <td style="text-align: center;">${escapeHtml(item.origin)}</td>
                  <td style="text-align: right; font-weight: bold;">${formatNumber(item.quantity)} ${item.qtyName}</td>
                  <td style="text-align: right; font-family: monospace; font-weight: bold;">${formatNumber(item.netWt)} kg</td>
                  <td style="text-align: center; font-weight: bold;">${escapeHtml(item.purchCurr)}</td>
                  <td style="text-align: right; font-family: monospace;">${item.rateKg.toFixed(2)}</td>
                  <td style="text-align: right; font-family: monospace; font-weight: bold;">${printRowMoney(item.amountUsd)}</td>
                  <td style="text-align: center; font-family: monospace;">${sourceBased ? escapeHtml(item.fxLabel) : item.exRate}</td>
                  <td style="text-align: center; font-weight: bold; color: #059669;">${escapeHtml(item.finalCurr)}</td>
                  <td style="text-align: right; font-family: monospace; font-weight: 800; color: #059669;">${printRowMoney(item.finalAmountPkr)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>

        <!-- Totaling Aggregates Panel -->
        <div class="aggregates-grid">
          <div class="aggregate-box">
            <div class="aggregate-lbl">${translateHeader(lang, "Total Quantity")}</div>
            <div class="aggregate-val">${formatNumber(totalQuantity)} Units</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl">${translateHeader(lang, "Total Gross Weight")}</div>
            <div class="aggregate-val">${formatNumber(totalGrossWeight)} kg</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl">${translateHeader(lang, "Total Net Weight")}</div>
            <div class="aggregate-val">${formatNumber(totalNetWeight)} kg</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl" style="color: #ef4444;">${translateHeader(lang, "Total Deductions")}</div>
            <div class="aggregate-val" style="color: #ef4444;">${formatNumber(totalDeductions)} kg</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl">${translateHeader(lang, "Average Rate/KG")}</div>
            <div class="aggregate-val">${getCurrencySymbol(items[0]?.purchCurr || "USD")}${avgRateKg.toFixed(2)}</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl">${translateHeader(lang, "Average Rate/Ton")}</div>
            <div class="aggregate-val">${getCurrencySymbol(items[0]?.purchCurr || "USD")}${avgRateTon.toFixed(2)}</div>
          </div>
          <div class="aggregate-box">
            <div class="aggregate-lbl" style="color: #2563eb;">Total Purchase (${escapeHtml(items[0]?.purchCurr || "USD")})</div>
            <div class="aggregate-val font-mono" style="color: #2563eb;">${printPurchaseTotal}</div>
          </div>
          <div class="aggregate-box" style="background: #ecfdf5;">
            <div class="aggregate-lbl" style="color: #059669;">Grand Final (${escapeHtml(items[0]?.finalCurr || "PKR")})</div>
            <div class="aggregate-val font-mono" style="color: #059669;">${printFinalTotal}</div>
          </div>
        </div>

        <!-- General Ledger Double Entry details -->
        <div class="border-box">
          <div class="box-header">⚙️ ${sourceBased ? translateHeader(lang, "Account Details") : "General Ledger Double-Entry Posting"}</div>
          <table class="data-table">
            <thead>
              <tr style="background: #f1f5f9; color: #475569; font-size: 7px; font-weight: 700; border-bottom: 1px solid #cbd5e1;">
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc;">${translateHeader(lang, "Debit / Credit")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc;">${translateHeader(lang, "Account Code")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc;">${translateHeader(lang, "Account Name / Branch Location")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc; text-align: right;">${translateHeader(lang, "Debit (Dr)")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc; text-align: right;">${translateHeader(lang, "Credit (Cr)")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc; text-align: center;">${translateHeader(lang, "Currency")}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="font-weight: bold; color: #2563eb;">${translateHeader(lang, "DEBIT (DR)")}</td>
                <td style="font-family: monospace; font-weight: bold;">${printField(b.purchaseAccountNumber, "AE-AC-0001")}</td>
                <td>
                  <strong>${escapeHtml(b.purchaseAccountName || "—")} (DR)</strong>
                  <span style="font-size: 6.5px; color: #64748b; display: block;">${escapeHtml(b.branchName || "—")}</span>
                </td>
                <td style="text-align: right; font-family: monospace; font-weight: bold; color: #2563eb;">${printFinalTotal}</td>
                <td style="text-align: right; color: #94a3b8;">-</td>
                <td style="text-align: center; font-weight: bold;">${escapeHtml(items[0]?.finalCurr || "PKR")}</td>
              </tr>
              <tr>
                <td style="font-weight: bold; color: #059669;">${translateHeader(lang, "CREDIT (CR)")}</td>
                <td style="font-family: monospace; font-weight: bold;">${printField(b.salesAccountNumber, "SA-2001")}</td>
                <td>
                  <strong>${escapeHtml(b.salesAccountName || "—")} (CR)</strong>
                  <span style="font-size: 6.5px; color: #64748b; display: block;">${escapeHtml(b.branchName || "—")}</span>
                </td>
                <td style="text-align: right; color: #94a3b8;">-</td>
                <td style="text-align: right; font-family: monospace; font-weight: bold; color: #059669;">${printFinalTotal}</td>
                <td style="text-align: center; font-weight: bold;">${escapeHtml(items[0]?.finalCurr || "PKR")}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Payment details and due dates schedule -->
        <div class="border-box">
          <div class="box-header">💰 ${sourceBased ? translateHeader(lang, "Payment Schedule") : "Detailed Payment Terms, Schedules & Due Balances"}</div>
          <div style="padding: 8px; display: grid; grid-template-columns: 1fr 1fr; gap: 20px; font-size: 7.5px; color: #64748b; font-weight: 500;">
            <div style="display: flex; flex-direction: column; gap: 4px;">
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; padding-bottom: 2px;">
                <span>${translateHeader(lang, "Payment Condition / Type")}:</span><strong style="color: #0f172a;">${printField(sourceBased ? form.paymentType : form.paymentType || b.paymentStatus, "Advance Payment")}</strong>
              </div>
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; padding-bottom: 2px;">
                <span>${translateHeader(lang, "Exchange Rate")}:</span><strong style="color: #0f172a; font-family: monospace;">${printExchangeRate}</strong>
              </div>
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; padding-bottom: 2px;">
                <span>Total Invoice Amount (${sourceBased ? escapeHtml(storedPurchaseCurrency || DASH) : escapeHtml(items[0]?.purchCurr || "USD")}):</span><strong style="color: #1e3a8a; font-family: monospace;">${printPurchaseTotal}</strong>
              </div>
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; padding-bottom: 2px;">
                <span>Total Invoice Amount (${sourceBased ? escapeHtml(storedFinalCurrency || DASH) : escapeHtml(items[0]?.finalCurr || "PKR")}):</span><strong style="color: #059669; font-family: monospace;">${printFinalTotal}</strong>
              </div>
              <div style="display: flex; justify-content: space-between; padding-top: 1px;">
                <span>${translateHeader(lang, "Payment Method Details")}:</span><strong style="color: #0f172a; max-w: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${printField(form.paymentDaysAndMethodDetails, "N/A")}</strong>
              </div>
            </div>

            <div style="display: flex; flex-direction: column; gap: 4px; border-left: 1px solid #cbd5e1; padding-left: 16px;">
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; padding-bottom: 2px;">
                <span>${printTermLabel("Advance % / Ratio")}:</span><strong style="color: #0f172a;">${printRatio}</strong>
              </div>
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; padding-bottom: 2px;">
                <span>${printTermLabel("Advance Amount")}:</span><strong style="color: #0f172a; font-family: monospace;">${printPlannedMoney(advanceUsd, advancePkr)}</strong>
              </div>
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; padding-bottom: 2px;">
                <span>${printTermLabel("Advance Payment Date")}:</span><strong style="color: #2563eb; font-family: monospace;">${printDate(form.advancePaymentDate)}</strong>
              </div>
              <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #f1f5f9; padding-bottom: 2px;">
                <span>${printTermLabel("Remaining Balance")}:</span><strong style="color: #ef4444; font-family: monospace;">${printPlannedMoney(remainingUsd, remainingPkr)}</strong>
              </div>
              <div style="display: flex; justify-content: space-between; padding-top: 1px;">
                <span>${translateHeader(lang, "Remaining Due Date")}:</span><strong style="color: #ef4444; font-family: monospace;">${printDate(form.paymentDate)}</strong>
              </div>
            </div>
          </div>
        </div>

        ${b.paymentHistory && b.paymentHistory.length > 0 ? `
        <!-- Traceable Payment History -->
        <div class="border-box" style="margin-top: 10px;">
          <div class="box-header">💸 Traceable Payment History (Nested Journal Entries)</div>
          <table class="data-table">
            <thead>
              <tr style="background: #f1f5f9; color: #475569; font-size: 7px; font-weight: 700; border-bottom: 1px solid #cbd5e1;">
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc;">${translateHeader(lang, "Journal Serials")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc;">${translateHeader(lang, "User & Date")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc; text-align: right;">${translateHeader(lang, "Paid (Foreign)")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc; text-align: center;">${translateHeader(lang, "Ex. Rate")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc; text-align: right;">${translateHeader(lang, "Paid (Local)")}</th>
                <th style="padding: 5px 8px; color: #475569; background: #f8fafc;">${translateHeader(lang, "Remarks / Narration")}</th>
              </tr>
            </thead>
            <tbody>
              ${b.paymentHistory.map((p: any) => {
                const re = p.roznamcha_entries || {};
                const adminSn = re.super_admin_serial_number || "—";
                const ctySn = re.country_serial_number || "—";
                const user = p.users?.full_name || b.audit?.userName || "Admin";
                const pDate = p.entry_date || p.created_at;
                const amtUsd = (Number(p.amount || 0) / Number(p.exchange_rate || 1));
                const amtLocal = Number(p.amount || 0);
                const exRate = Number(p.exchange_rate || 1).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
                
                return `
                <tr>
                  <td style="font-family: monospace; font-weight: bold;">
                    <div>${translateHeader(lang, "Admin")}: <span style="color: #2563eb;">${escapeHtml(adminSn)}</span></div>
                    <div>${translateHeader(lang, "Country")}: <span style="color: #059669;">${escapeHtml(ctySn)}</span></div>
                  </td>
                  <td>
                    <strong>${escapeHtml(user)}</strong><br/>
                    <span style="color: #64748b;">${formatDate(pDate)}</span>
                  </td>
                  <td style="text-align: right; font-family: monospace; font-weight: bold; color: #059669;">${formatMoney(amtUsd)} ${escapeHtml(p.currency_code || "USD")}</td>
                  <td style="text-align: center; font-family: monospace; background: #f1f5f9; font-weight: bold;">${exRate}</td>
                  <td style="text-align: right; font-family: monospace; font-weight: bold; color: #1e3a8a;">${formatMoney(amtLocal)} ${escapeHtml(items[0]?.finalCurr || "PKR")}</td>
                  <td><div style="max-width: 180px; word-wrap: break-word; white-space: pre-wrap; font-size: 7px; color: #475569;">${escapeHtml(p.narration || "-")}</div></td>
                </tr>
                `;
              }).join("")}
            </tbody>
          </table>
        </div>
        ` : ""}

        ${commonFooterHtml}
      </div>

    </div>
  </body>
</html>`;

  // Use the new PDF Print Preview Modal instead of window.open
  printStore.openPrint(html, input.title);
}
