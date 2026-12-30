/**
 * Purchase Booking Order — printable sheet (A4 portrait or landscape, 5 languages).
 *
 * Layout (owner request, Dec 2026):
 *   1. a compact 3-group summary strip (Quantity · Amount · Payment) instead of 8 big tiles;
 *   2. Bill / Purchase (DR) / Sales (CR) details;
 *   3. the three reports — Payment, Loading, Quantity;
 *   4. goods table, saved reports, remarks, ledger posting.
 *
 * Currency mode: "full" shows Purchase Currency → Exchange Rate → Final Currency;
 * "final" shows the Final Currency only (no purchase currency, no rate).
 *
 * Every value comes from the saved booking through buildPurchaseBookingReport (the same reader the
 * on-screen Step 4/5 report uses), so the print can never disagree with the screen.
 */
import { buildPurchaseBookingReport, parseFormData, type BookingReportData } from "@/lib/purchases/booking-report";
import { toBaseAmount } from "@/lib/purchases/fx-operator";
import { translateHeader } from "@/lib/i18n/table-headers";
import { generateReportHtml, escapeHtml, type ERPCompanyInfo } from "./erp-report-template-builder";
import { printStore } from "@/lib/store/print-store";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- saved booking rows are free-form JSON (same as lib/purchases/booking-report.ts)
type AnyRec = Record<string, any>;
import { bookingCurrencyMode, type BookingCurrencyMode } from "@/lib/purchases/booking-currency";
import { t as tUi } from "@/lib/i18n/ui";
export type { BookingCurrencyMode };
export type BookingSheetOptions = {
  lang?: string;
  orientation?: "portrait" | "landscape";
  currencyMode?: BookingCurrencyMode;
  /** who prints — shown in the header as "Name (Role)" */
  printedBy?: string;
  printedRole?: string;
  /** the printing user's level: global (Super Admin) / country admin / branch user */
  scopeLevel?: "global" | "country" | "branch";
  companyInfo?: ERPCompanyInfo;
};

const DASH = "—";
const n2 = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? DASH : v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const n0 = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? DASH : v.toLocaleString("en-US", { maximumFractionDigits: 3 });
const val = (v: unknown) => {
  const s = String(v ?? "").trim();
  return s ? escapeHtml(s) : DASH;
};

/** The printing user's scope line: Super Admin = all countries; country admin = the bill's country; branch user = country / branch. */
export function bookingSheetScope(level: BookingSheetOptions["scopeLevel"], country: string, branch: string): { country: string; branch: string } {
  if (level === "global") return { country: "All Countries (Global)", branch: "" };
  if (level === "country") return { country: country || "", branch: "" };
  return { country: country || "", branch: branch || "" };
}

export function scopeLevelOfSession(session: AnyRec | null | undefined): BookingSheetOptions["scopeLevel"] {
  if (!session) return "branch";
  if (session.isSuperAdmin || session.scopes?.isSuperAdmin) return "global";
  const roles: string[] = (session.roles || session.scopes?.roles || []).map((r: unknown) => String(r));
  if (roles.some((r) => /country_admin|country admin/i.test(r))) return "country";
  return "branch";
}

export function buildPurchaseBookingOrderSheetHtml(record: AnyRec, opts: BookingSheetOptions = {}): string {
  const lang = opts.lang || "en";
  const orientation = opts.orientation || "portrait";
  // No explicit choice → the mode saved on the booking (form.printCurrencyMode), else Full.
  const full = (opts.currencyMode || bookingCurrencyMode(record)) === "full";
  const L = (k: string) => translateHeader(lang, k);
  const d: BookingReportData = buildPurchaseBookingReport(record, { userName: opts.printedBy, userRole: opts.printedRole, lang });
  const fd = parseFormData(record);
  const form: AnyRec = fd.form && typeof fd.form === "object" ? fd.form : {};
  const workflow: AnyRec = fd.workflow && typeof fd.workflow === "object" ? fd.workflow : {};
  const savedReports: AnyRec[] = Array.isArray(fd.reports) ? fd.reports.filter((r: AnyRec) => r && typeof r === "object") : [];
  const cur = d.currency || "";
  const base = d.baseCurrency || cur;
  const unit = d.totals.unit || "";
  const grossKg = d.totals.grossMt !== null ? d.totals.grossMt * 1000 : null;
  const netKg = d.totals.netMt !== null ? d.totals.netMt * 1000 : null;
  const deductionKg = grossKg !== null && netKg !== null ? Math.max(0, grossKg - netKg) : null;
  const loadedQty = Number(workflow.loadedQuantity ?? workflow.totalLoaded ?? NaN);
  const remainingQty = Number(workflow.remainingQuantity ?? NaN);
  const country = String(form.countryName || form.branchCountry || record.country_name || "").trim();
  const branch = d.branch.name || String(record.branch_label || "").trim();
  const money = (v: number | null | undefined, c: string) => (v === null || v === undefined ? DASH : `${n2(v)} ${escapeHtml(c)}`);

  // ── 1. compact summary strip: three small groups ───────────────────────────
  const chip = (label: string, value: string, tone = "") => `<div class="pbs-chip ${tone}"><span>${escapeHtml(L(label))}</span><b>${value}</b></div>`;
  const strip = `
    <div class="pbs-strip">
      <div class="pbs-group"><div class="pbs-gt">${escapeHtml(L("QUANTITY"))}</div>
        ${chip("TOTAL QUANTITY", `${n0(d.totals.qty)} ${escapeHtml(unit)}`)}
        ${chip("GROSS WEIGHT", `${n0(grossKg)} KG`)}
        ${chip("NET WEIGHT", `${n0(netKg)} KG`)}
      </div>
      <div class="pbs-group"><div class="pbs-gt">${escapeHtml(L("AMOUNT"))}</div>
        ${full ? chip("PURCHASE AMOUNT", money(d.totals.amount, cur), "blue") : ""}
        ${full ? chip("EXCHANGE RATE", escapeHtml(d.rateLabel || DASH)) : ""}
        ${chip("FINAL AMOUNT", money(d.totals.finalAmount, base), "green")}
      </div>
      <div class="pbs-group"><div class="pbs-gt">${escapeHtml(L("PAYMENT"))}</div>
        ${chip("ADVANCE", d.payment.advancePercent !== null ? `${n0(d.payment.advancePercent)}% · ${money(full ? d.payment.advanceAmount : d.payment.advanceFinal, full ? cur : base)}` : DASH, "green")}
        ${chip("REMAINING DUE", money(full ? d.payment.balanceAmount : d.payment.balanceFinal, full ? cur : base), "red")}
        ${chip("PAYMENT STATUS", val(d.payment.status || d.status))}
      </div>
    </div>`;

  // ── 2/3. detail cards ──────────────────────────────────────────────────────
  const card = (title: string, tone: string, rows: Array<[string, string] | null>) => `
    <div class="pbs-card ${tone}"><div class="pbs-ct">${escapeHtml(L(title))}</div>
      <table class="pbs-kv">${rows.filter((r): r is [string, string] => Boolean(r)).map(([k, v]) => `<tr><td>${escapeHtml(L(k))}</td><td>${v}</td></tr>`).join("")}</table>
    </div>`;

  const details = `
    <div class="pbs-row">
      ${card("BILL DETAILS", "t-bill", [
        ["BOOKING NO", `<span class="mono">${val(d.bookingNo)}</span>`],
        ["BILL NO", val(d.billNo)],
        ["CONTRACT NO", val(d.contractNo)],
        ["BOOKING DATE", val(d.bookingDate)],
        ["SERIAL NO", val(d.serialNo)],
        ["COUNTRY", val(country)],
        ["BRANCH", val(branch)],
        ["STATUS", val(d.status)],
        ["USER / ADMIN", val([d.branch.userName, d.branch.userRole].filter(Boolean).join(" · "))],
      ])}
      ${card("PURCHASE DETAILS", "t-dr", [
        ["PURCHASE ACCOUNT (DR)", `<span class="mono">${val(d.purchaseAccount.code)}</span>`],
        ["ACCOUNT NAME", val(d.purchaseAccount.name)],
        ["COMPANY NAME", val(d.purchaseAccount.company)],
        ["ADDRESS", val(d.purchaseAccount.address)],
        ["PHONE", val(d.purchaseAccount.phone)],
        full ? ["PURCHASE CURRENCY", val(cur)] : null,
        full ? ["EXCHANGE RATE", val(d.rateLabel)] : null,
        ["FINAL CURRENCY", val(base)],
      ])}
      ${card("SALES DETAILS", "t-cr", [
        ["SALES ACCOUNT (CR)", `<span class="mono">${val(d.salesAccount.code)}</span>`],
        ["ACCOUNT NAME", val(d.salesAccount.name)],
        ["COMPANY NAME", val(d.salesAccount.company)],
        ["ADDRESS", val(d.salesAccount.address)],
        ["PHONE", val(d.salesAccount.phone)],
        ["SUPPLIER COUNTRY", val(d.seller.country)],
      ])}
    </div>
    <div class="pbs-row">
      ${card("PAYMENT DETAILS", "t-pay", [
        ["PAYMENT TYPE", val(d.paymentType)],
        ["ADVANCE %", d.payment.advancePercent !== null ? `${n0(d.payment.advancePercent)}%` : DASH],
        full ? ["ADVANCE AMOUNT", money(d.payment.advanceAmount, cur)] : null,
        ["ADVANCE (FINAL)", money(d.payment.advanceFinal, base)],
        full ? ["BALANCE AMOUNT", money(d.payment.balanceAmount, cur)] : null,
        ["BALANCE (FINAL)", money(d.payment.balanceFinal, base)],
        ["ADVANCE DATE", val(d.payment.advanceDate)],
        ["FINAL PAYMENT DATE", val(d.payment.finalPaymentDate)],
        ["PAYMENT DETAILS", val(d.payment.details)],
        d.remarks.payment ? ["REPORT", val(d.remarks.payment)] : null,
      ])}
      ${card("LOADING DETAILS", "t-load", [
        ["SHIP TYPE", val(d.shipType)],
        ["LOADING TYPE", val(d.loadingType)],
        ["LOADING COUNTRY", val(d.loading.fromCountry)],
        ["LOADING PORT", val(d.loading.fromPort)],
        ["LOADING DATE", val(d.loading.date)],
        ["SHIPPING LINE", val(d.loading.shippingLine)],
        ["VESSEL / CARRIER", val([d.loading.vesselName, d.loading.voyageNo].filter(Boolean).join(" · "))],
        ["RECEIVING COUNTRY", val(d.receiving.toCountry)],
        ["RECEIVED PORT", val(d.receiving.toPort)],
        ["FINAL DESTINATION", val(d.receiving.finalDestination)],
        d.remarks.loading ? ["REPORT", val(d.remarks.loading)] : null,
      ])}
      ${card("QUANTITY REPORT", "t-qty", [
        ["GOODS LINES", n0(d.totals.items)],
        ["TOTAL QUANTITY", `${n0(d.totals.qty)} ${escapeHtml(unit)}`],
        ["GROSS WEIGHT", `${n0(grossKg)} KG`],
        ["NET WEIGHT", `${n0(netKg)} KG`],
        ["DEDUCTIONS", `${n0(deductionKg)} KG`],
        ["LOADED QUANTITY", Number.isFinite(loadedQty) ? `${n0(loadedQty)} ${escapeHtml(unit)}` : DASH],
        ["REMAINING QUANTITY", Number.isFinite(remainingQty) ? `${n0(remainingQty)} ${escapeHtml(unit)}` : DASH],
        ["QUALITY REPORT", val(d.qualityReport)],
        d.remarks.quantity ? ["REPORT", val(d.remarks.quantity)] : null,
      ])}
    </div>`;

  // ── 4. goods table ─────────────────────────────────────────────────────────
  const head = [
    "#", "GOODS NAME", "SIZE / BRAND", "ORIGIN", "QTY", "UNIT",
    ...(full ? [`${L("PRICE")} (${cur})`, `${L("PURCHASE AMOUNT")} (${cur})`, "EXCHANGE RATE"] : [`${L("PRICE")} (${base})`]),
    `${L("FINAL AMOUNT")} (${base})`,
  ];
  const right = new Set(full ? [4, 6, 7, 9] : [4, 6, 7]);
  const rows = d.lines.map((l) => {
    const finalPrice = l.price !== null && l.rate ? toBaseAmount(l.price, l.rate, l.op) : l.price;
    return [
      String(l.no), escapeHtml(l.goodsName || DASH), escapeHtml([l.size, l.brand].filter(Boolean).join(" · ") || DASH), escapeHtml(l.origin || DASH),
      n0(l.qty), escapeHtml(l.unit || DASH),
      ...(full ? [n2(l.price), n2(l.amount), escapeHtml(l.rateLabel || DASH)] : [n2(finalPrice)]),
      n2(l.finalAmount),
    ];
  });
  const totalRow = ["", `<b>${escapeHtml(L("TOTAL"))}</b>`, "", "", `<b>${n0(d.totals.qty)}</b>`, escapeHtml(unit), ...(full ? ["", `<b>${n2(d.totals.amount)}</b>`, ""] : [""]), `<b>${n2(d.totals.finalAmount)}</b>`];
  const goodsTable = `
    <div class="pbs-block"><div class="pbs-bt">${escapeHtml(L("GOODS SPECIFICATION & PRICING"))}</div>
      <table class="data-table pbs-goods">
        <thead><tr>${head.map((h, i) => `<th class="${right.has(i) ? "r" : ""}">${escapeHtml(L(h))}</th>`).join("")}</tr></thead>
        <tbody>${rows.length ? rows.map((r) => `<tr>${r.map((c, i) => `<td class="${right.has(i) ? "r" : ""}">${c}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${head.length}" class="c">${DASH}</td></tr>`}
        <tr class="total-row">${totalRow.map((c, i) => `<td class="${right.has(i) ? "r" : ""}">${c}</td>`).join("")}</tr></tbody>
      </table>
    </div>`;

  // ── 5. saved reports, remarks, ledger posting ──────────────────────────────
  const reportsBlock = savedReports.length
    ? `<div class="pbs-block"><div class="pbs-bt">${escapeHtml(L("SAVED REPORTS"))}</div>
        <table class="data-table"><thead><tr><th>#</th><th>${escapeHtml(L("TYPE"))}</th><th>${escapeHtml(L("REPORT NAME"))}</th><th>${escapeHtml(L("DESCRIPTION"))}</th><th>${escapeHtml(L("NOTES"))}</th></tr></thead>
        <tbody>${savedReports.map((r, i) => `<tr><td>${i + 1}</td><td>${val(r.templateType)}</td><td>${val(r.name)}</td><td>${val(r.description)}</td><td>${val(r.notes)}</td></tr>`).join("")}</tbody></table></div>`
    : "";
  const remarksBlock = d.remarks.journal
    ? `<div class="pbs-block"><div class="pbs-bt">${escapeHtml(L("REMARKS"))}</div><table class="pbs-kv wide"><tr><td>${escapeHtml(L("JOURNAL"))}</td><td>${escapeHtml(d.remarks.journal)}</td></tr></table></div>`
    : "";
  const ledger = `
    <div class="pbs-block"><div class="pbs-bt">${escapeHtml(L("GENERAL LEDGER POSTING"))}</div>
      <table class="pbs-kv wide">
        <tr><td><b class="dr">${escapeHtml(L("DEBIT (DR)"))}</b></td><td><span class="mono">${val(d.purchaseAccount.code)}</span> · ${val(d.purchaseAccount.name)}</td><td class="r">${money(d.totals.finalAmount, base)}</td></tr>
        <tr><td><b class="cr">${escapeHtml(L("CREDIT (CR)"))}</b></td><td><span class="mono">${val(d.salesAccount.code)}</span> · ${val(d.salesAccount.name)}</td><td class="r">${money(d.totals.finalAmount, base)}</td></tr>
      </table>
    </div>`;

  const css = `
    <style>
      .pbs-strip{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:0 0 8px}
      .pbs-group{border:1px solid #cbd5e1;border-radius:6px;padding:4px 6px;background:#f8fafc;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3px 6px;align-items:end}
      .pbs-gt{grid-column:1/-1;font-size:7px;font-weight:900;letter-spacing:.06em;color:#0f766e;text-transform:uppercase;border-bottom:1px solid #e2e8f0;padding-bottom:2px}
      .pbs-chip{min-width:0}.pbs-chip span{display:block;font-size:6.2px;font-weight:800;color:#64748b;text-transform:uppercase;line-height:1.15}
      .pbs-chip b{display:block;font-size:8.2px;font-weight:900;color:#0f172a;line-height:1.2;overflow-wrap:anywhere}
      .pbs-chip.blue b{color:#1d4ed8}.pbs-chip.green b{color:#047857}.pbs-chip.red b{color:#b91c1c}
      .pbs-row{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:6px}
      .pbs-card{border:1px solid #cbd5e1;border-top:3px solid #0f766e;border-radius:6px;padding:4px 6px;background:#fff;break-inside:avoid}
      .pbs-card.t-dr{border-top-color:#c2410c}.pbs-card.t-cr{border-top-color:#047857}.pbs-card.t-pay{border-top-color:#1d4ed8}.pbs-card.t-load{border-top-color:#b45309}.pbs-card.t-qty{border-top-color:#7c3aed}
      .pbs-ct{font-size:7.4px;font-weight:900;text-transform:uppercase;color:#0f172a;margin-bottom:2px}
      .pbs-kv{width:100%;border-collapse:collapse;font-size:7.4px}
      .pbs-kv td{padding:1.2px 2px;vertical-align:top;border-bottom:1px dotted #e2e8f0}
      .pbs-kv td:first-child{color:#64748b;font-weight:700;width:44%}
      .pbs-kv td:last-child{font-weight:800;color:#0f172a;text-align:end;overflow-wrap:anywhere}
      .pbs-kv.wide td:first-child{width:22%}.pbs-kv.wide td{text-align:start}
      .pbs-block{margin:6px 0;break-inside:avoid}
      .pbs-bt{font-size:7.6px;font-weight:900;text-transform:uppercase;color:#fff;background:#0f3b4c;padding:2px 6px;border-radius:4px 4px 0 0}
      .pbs-goods td,.pbs-goods th{white-space:nowrap}.pbs-goods td:nth-child(2){white-space:normal;font-weight:800}
      .r{text-align:end}.c{text-align:center}.mono{font-family:ui-monospace,Menlo,Consolas,monospace}
      b.dr{color:#1d4ed8}b.cr{color:#047857}
      .pbs-mode{display:inline-block;font-size:6.6px;font-weight:900;text-transform:uppercase;border:1px solid #99f6e4;background:#f0fdfa;color:#0f766e;border-radius:999px;padding:1px 6px;margin-bottom:4px}
      @media print{.pbs-group,.pbs-card{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    </style>`;

  const modeTag = `<div class="pbs-mode">${escapeHtml(L(full ? "FULL CURRENCY" : "FINAL CURRENCY ONLY"))}${full && cur && base ? ` · ${escapeHtml(cur)} → ${escapeHtml(base)}` : ` · ${escapeHtml(base)}`}</div>`;
  const scope = bookingSheetScope(opts.scopeLevel, country, branch);

  return generateReportHtml({
    reportKind: "accounting",
    title: tUi(lang, "purchase.header_order_title", "Purchase Booking Order").toUpperCase(),
    orientation,
    companyInfo: {
      ...(opts.companyInfo || {}),
      printedBy: [opts.printedBy, opts.printedRole].filter(Boolean).join(" · ") || opts.companyInfo?.printedBy,
      country: scope.country ? L(scope.country) : "",
      branch: scope.branch,
    },
    filters: [
      { label: "Booking No", value: d.bookingNo || DASH },
      { label: "Country", value: country || DASH },
      { label: "Branch", value: branch || DASH },
      { label: "Booking Date", value: d.bookingDate || DASH },
      { label: "Status", value: d.status || DASH },
    ],
    kpis: [],
    mainTableHtml: `${css}${modeTag}${strip}${details}${goodsTable}${reportsBlock}${remarksBlock}${ledger}`,
    footerNotesHtml: `<b>${escapeHtml(L("ORDER CONFIRMATION"))}:</b><br />&bull; ${escapeHtml(L("OFFICIAL PURCHASE BOOKING ORDER GENERATED"))}`,
    lang,
  });
}

/** Opens the sheet in the shared print viewer; its language and portrait/landscape switches rebuild it. */
export function openPurchaseBookingOrderSheet(record: AnyRec, opts: BookingSheetOptions = {}) {
  if (typeof window === "undefined") return;
  const lang = opts.lang || localStorage.getItem("erp_lang") || document.documentElement.lang || "en";
  const build = (o: { lang?: string; orientation?: "portrait" | "landscape" }) =>
    buildPurchaseBookingOrderSheetHtml(record, { ...opts, lang: o.lang || lang, orientation: o.orientation || opts.orientation || "portrait" });
  const no = String(record.purchase_order_no || record.purchaseBookingOrderNumber || "");
  const mode = (opts.currencyMode || bookingCurrencyMode(record)) === "full" ? "" : " (Final Currency)";
  printStore.openPrint(build({ lang }), `${tUi(lang, "purchase.header_order_title", "Purchase Booking Order")} ${no}${mode}`.trim(), { rebuild: build as never, lang });
}

/** Loads the saved booking row (the same API the form opens) and prints it. */
export async function printPurchaseBookingOrderById(id: string, opts: BookingSheetOptions = {}) {
  const lang = opts.lang || (typeof localStorage !== "undefined" ? localStorage.getItem("erp_lang") : null) || "en";
  const res = await fetch(`/api/erp/purchases/orders/${encodeURIComponent(id)}?lang=${encodeURIComponent(lang)}`, { credentials: "same-origin", cache: "no-store" });
  const payload = await res.json().catch(() => ({}));
  const order = payload?.data?.order ?? payload?.order ?? null;
  if (!res.ok || !order) throw new Error(payload?.error?.message || `Booking ${id} could not be loaded for printing.`);
  openPurchaseBookingOrderSheet(order, { ...opts, lang });
}
