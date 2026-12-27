/**
 * Local Purchase — A4 Payment Statement (portrait or landscape, 5 languages).
 *
 * Order (owner design, Dec 2026): header → accounts → goods → payment summary → payment ledger (bill CR row, each payment a DR
 * row, running balance) → limited-history notice → Roznamcha entry → remarks → signatures.
 * Every number comes from GET /api/erp/purchases/local-purchase/[id]/payment-statement, the same data the View page shows.
 */
import { translateHeader } from "@/lib/i18n/table-headers";
import { generateReportHtml, escapeHtml, type ERPCompanyInfo } from "./erp-report-template-builder";
import { printStore } from "@/lib/store/print-store";
import type { LocalPurchasePaymentStatementData } from "@/lib/purchases/local-purchase-payment-statement";
import { t as tUi } from "@/lib/i18n/ui";

export type PaymentStatementSheetOptions = {
  lang?: string;
  orientation?: "portrait" | "landscape";
  printedBy?: string;
  companyInfo?: ERPCompanyInfo;
};

const DASH = "—";
const n2 = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? DASH : Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const n0 = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? DASH : Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
const val = (v: unknown) => {
  const s = v == null ? "" : String(v).trim();
  return s ? escapeHtml(s) : DASH;
};

export function buildLocalPurchasePaymentStatementHtml(d: LocalPurchasePaymentStatementData, opts: PaymentStatementSheetOptions = {}): string {
  const lang = opts.lang || "en";
  const orientation = opts.orientation || "portrait";
  const L = (k: string) => escapeHtml(translateHeader(lang, k));
  const cur = d.currency.purchase;
  const s = d.statement;
  const money = (v: number | null, currency = cur) => v === null || !currency ? DASH : `${n2(v)} ${escapeHtml(currency)}`;
  const statementNotice = L("Payment history may be incomplete. Settlement not verified.");
  const land = orientation === "landscape";

  const kv = (rows: Array<[string, string]>) =>
    `<table class="lps-kv">${rows.map(([k, v]) => `<tr><td>${L(k)}</td><td>${v}</td></tr>`).join("")}</table>`;
  const card = (title: string, tone: string, rows: Array<[string, string]>) =>
    `<div class="lps-card ${tone}"><div class="lps-ct">${L(title)}</div>${kv(rows)}</div>`;

  const accounts = `
    <div class="lps-grid ${land ? "g4" : "g2"}">
      ${card("BRANCH & USER", "t-blue", [
        ["COUNTRY", val(d.location.country)],
        ["BRANCH", val([d.location.branch, d.location.city].filter(Boolean).join(" / "))],
        ["CREATED BY", val(d.createdBy)],
        ["BILL DATE", val(d.billDate)],
      ])}
      ${card("PURCHASE ACCOUNT (DR)", "t-dr", [
        ["ACCOUNT CODE", `<span class="mono">${val(d.purchaseAccount.code)}</span>`],
        ["ACCOUNT NAME", val(d.purchaseAccount.name)],
        ["DEBIT SERIAL", `<span class="mono">${val(d.bookingSerials.debitLine || d.bookingSerials.debit)}</span>`],
      ])}
      ${card("SUPPLIER ACCOUNT (CR)", "t-cr", [
        ["ACCOUNT CODE", `<span class="mono">${val(d.supplierAccount.code)}</span>`],
        ["ACCOUNT NAME", val(d.supplierAccount.name || d.supplierName)],
        ["CREDIT SERIAL", `<span class="mono">${val(d.bookingSerials.creditLine || d.bookingSerials.credit)}</span>`],
      ])}
      ${card("CREDIT / PAYMENT TERMS", "t-amber", [
        ["PAYMENT CONDITION", val(d.terms.paymentMode)],
        ["DUE DATE", val(d.terms.dueDate)],
        ["PURCHASE CURRENCY", val(cur)],
        ["PURCHASE AMOUNT", money(d.currency.purchaseCost)],
        ["FINAL AMOUNT", money(d.currency.finalCost, d.currency.local)],
        ["EXCHANGE RATE", val(d.currency.rate && d.currency.local !== cur ? `${n0(d.currency.rate)} ${d.currency.local}` : "")],
      ])}
    </div>`;

  const goodsRows = d.goods.map((g, i) => `
    <tr><td class="c">${i + 1}</td><td><b>${val(g.name)}</b>${g.brand || g.size ? `<div class="sub">${val([g.brand, g.size].filter(Boolean).join(" · "))}</div>` : ""}</td>
      <td class="r">${n0(g.qty)} ${val(g.unit)}</td><td class="r">${n0(g.grossKg)}</td><td class="r">${n0(g.netKg)}</td>
      <td class="r">${n2(g.rate)}</td><td class="r"><b>${money(g.amount)}</b></td></tr>`).join("");
  const chargeRows = d.charges.filter((c) => c.amount).map((c) => `<tr><td></td><td colspan="5">${val(c.name)}</td><td class="r">${money(c.amount)}</td></tr>`).join("");
  const goods = `
    <div class="lps-block"><div class="lps-bt">${L("GOODS")}</div>
      <table class="lps-t"><thead><tr><th class="c">#</th><th>${L("GOODS")}</th><th class="r">${L("QTY / UNIT")}</th><th class="r">${L("GROSS KG")}</th><th class="r">${L("NET KG")}</th><th class="r">${L("RATE")}</th><th class="r">${L("AMOUNT")}</th></tr></thead>
      <tbody>${goodsRows}${chargeRows}${d.tax.apply && d.tax.amount ? `<tr><td></td><td colspan="5">${val(d.tax.type)} ${n0(d.tax.percent)}%</td><td class="r">${money(d.tax.amount)}</td></tr>` : ""}</tbody>
      <tfoot><tr><td colspan="6" class="r">${L("BILL AMOUNT")}</td><td class="r"><b>${money(s.total)}</b></td></tr></tfoot></table>
    </div>`;

  const summary = `
    <div class="lps-sum">
      <div><span>${L("BILL AMOUNT")}</span><b>${money(s.total)}</b></div>
      <div><span>${L("Verified Linked Payments")}</span><b>${money(s.paid)}</b></div>
      <div><span>${L("Balance from Linked Payments")}</span><b>${money(s.balance)}</b></div>
    </div>`;

  const ledgerRows = s.rows.map((r) => `
    <tr class="${r.counted ? "" : "muted"}"><td>${val(r.date)}</td><td class="mono">${val(r.reference)}</td>
      <td>${r.kind === "bill" ? L("PURCHASE BILL") : val(r.detail)}${r.counted ? "" : ` <i>(${L("NOT COUNTED")})</i>`}</td>
      <td class="r dr">${r.debit ? `${n2(r.debit)} ${val(r.currency)}` : ""}</td><td class="r cr">${r.credit ? n2(r.credit) : ""}</td><td class="r"><b>${n2(r.balance)}</b></td></tr>`).join("");
  const ledger = `
    <div class="lps-block"><div class="lps-bt">${L("PAYMENT LEDGER — ACCOUNT STATEMENT")}</div>
      <table class="lps-t"><thead><tr><th>${L("DATE")}</th><th>${L("REFERENCE")}</th><th>${L("DETAIL")}</th><th class="r">${L("DEBIT (DR)")}</th><th class="r">${L("CREDIT (CR)")}</th><th class="r">${L("Balance from Linked Payments")} (${escapeHtml(cur)})</th></tr></thead>
      <tbody>${ledgerRows}</tbody></table>
    </div>`;

  const historyNotice = `<div class="lps-history-notice">${statementNotice}</div>`;

  const rozRows = d.payments.filter((p) => p.verified).map((p) => `
    <tr><td class="mono">${val(p.roznamchaSerial)}</td><td>${val(p.entryDate)}</td><td>${val(p.debitAccount)}</td><td>${val(p.creditAccount)}</td><td class="r">${n2(p.amount)} ${val(p.currency)}</td></tr>`).join("");
  const roznamcha = `
    <div class="lps-block"><div class="lps-bt">${L("ROZNAMCHA ENTRY")}</div>
      <table class="lps-t"><thead><tr><th>${L("SERIAL")}</th><th>${L("DATE")}</th><th>${L("DEBIT ACCOUNT")}</th><th>${L("CREDIT ACCOUNT")}</th><th class="r">${L("AMOUNT")}</th></tr></thead>
      <tbody>
        <tr><td class="mono">${val(d.bookingSerials.superAdmin || d.bookingSerials.journal)}</td><td>${val(d.billDate)}</td><td>${val([d.purchaseAccount.code, d.purchaseAccount.name].filter(Boolean).join(" — "))}</td><td>${val([d.supplierAccount.code, d.supplierAccount.name].filter(Boolean).join(" — "))}</td><td class="r">${d.bookingPosting ? money(d.bookingPosting.amount, d.bookingPosting.currency) : DASH}</td></tr>
        ${rozRows}
      </tbody></table>
    </div>`;

  const remarks = `<div class="lps-block"><div class="lps-bt">${L("REMARKS")}</div><div class="lps-rem">${val([d.paymentReport, d.remarks].filter(Boolean).join(" · "))}</div></div>`;
  // signatures: the shared report template prints the Prepared / Checked / Approved lines

  const css = `
    <style>
      .lps-grid{display:grid;gap:5px;margin:4px 0}.lps-grid.g2{grid-template-columns:1fr 1fr}.lps-grid.g4{grid-template-columns:repeat(4,1fr)}
      .lps-card{border:1px solid #cbd5e1;border-radius:6px;padding:4px 6px;break-inside:avoid}
      .lps-ct{font-size:7.4px;font-weight:900;text-transform:uppercase;margin-bottom:2px}
      .t-blue .lps-ct{color:#1d4ed8}.t-dr .lps-ct{color:#1e40af}.t-cr .lps-ct{color:#047857}.t-amber .lps-ct{color:#b45309}
      .lps-kv{width:100%;border-collapse:collapse;font-size:7.8px}.lps-kv td{padding:1px 2px;border-bottom:1px dotted #e2e8f0;vertical-align:top}
      .lps-kv td:first-child{color:#64748b;font-weight:700;width:42%}.lps-kv td:last-child{font-weight:800;text-align:end;overflow-wrap:anywhere}
      .lps-block{margin:6px 0;break-inside:avoid}
      .lps-bt{font-size:7.6px;font-weight:900;text-transform:uppercase;color:#fff;background:#0f3b4c;padding:2px 6px;border-radius:4px 4px 0 0}
      .lps-t{width:100%;border-collapse:collapse;font-size:7.8px}.lps-t th{background:#f1f5f9;font-weight:800;text-align:start;padding:2px 3px;border:1px solid #e2e8f0}
      .lps-t td{padding:2px 3px;border:1px solid #e2e8f0}.lps-t tfoot td{font-weight:900;background:#f8fafc}
      .lps-t tr.muted td{color:#94a3b8}.sub{font-size:7px;color:#64748b}
      .lps-sum{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin:6px 0}
      .lps-sum div{border:1px solid #cbd5e1;border-radius:6px;padding:4px 6px;break-inside:avoid}.lps-sum span{display:block;font-size:7px;font-weight:800;color:#64748b;text-transform:uppercase}
      .lps-sum b{font-size:10px}.lps-sum .ok b{color:#047857}.lps-sum .bad b{color:#b91c1c}
      .lps-history-notice{margin:6px 0;padding:5px 8px;border-radius:6px;font-size:9px;font-weight:800;background:#f1f5f9;color:#334155;border:1px solid #cbd5e1}
      .lps-rem{border:1px solid #e2e8f0;border-top:0;padding:4px 6px;font-size:8px;min-height:16px}
      .lps-sign{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin-top:22px;font-size:7.6px;font-weight:800;text-align:center;break-inside:avoid}
      .lps-sign span{display:block;border-top:1px solid #334155;margin-bottom:3px}
      .r{text-align:end}.c{text-align:center}.mono{font-family:ui-monospace,Menlo,Consolas,monospace}.dr{color:#1d4ed8}.cr{color:#047857}
      html[data-erp-paginated] .wrap,
      html[data-erp-paginated] .sheet-scalable-viewport,
      html[data-erp-paginated] .sheet{display:block!important;padding:0!important;margin:0!important;width:auto!important;max-width:none!important;min-height:0!important;height:auto!important;overflow:visible!important;transform:none!important;background:transparent!important;border:0!important;box-shadow:none!important}
      html[data-erp-paginated] .page-number{display:none!important}
      .lps-rem{white-space:pre-wrap;overflow-wrap:anywhere}
      @media print{.lps-card,.lps-sum div,.lps-history-notice,.lps-bt,.lps-t th{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    </style>`;

  return generateReportHtml({
    reportKind: "accounting",
    linkedPaymentStatement: true,
    title: tUi(lang, "prt.payment_statement", "Payment Statement").toUpperCase(),
    subtitle: translateHeader(lang, "LOCAL PURCHASE"),
    documentNo: d.billNo,
    orientation,
    companyInfo: {
      ...(opts.companyInfo || {}),
      printedBy: opts.printedBy || opts.companyInfo?.printedBy,
      country: d.location.country || "",
      branch: d.location.branch || "",
    },
    filters: [
      { label: "Bill No", value: d.billNo },
      { label: "Contract No", value: d.contractNo || DASH },
      { label: "Supplier", value: d.supplierName || d.supplierAccount.name || DASH },
      { label: "Bill Date", value: d.billDate || DASH },
    ],
    kpis: [],
    footerNotesHtml: statementNotice,
    mainTableHtml: `${css}${accounts}${goods}${summary}${ledger}${historyNotice}${roznamcha}${remarks}`,
    lang,
  });
}

/** Opens the statement in the shared print viewer; its language and portrait/landscape switches rebuild it. */
export function openLocalPurchasePaymentStatement(d: LocalPurchasePaymentStatementData, opts: PaymentStatementSheetOptions = {}) {
  if (typeof window === "undefined") return;
  const lang = opts.lang || localStorage.getItem("erp_lang") || document.documentElement.lang || "en";
  const build = (o: { lang?: string; orientation?: "portrait" | "landscape" }) =>
    buildLocalPurchasePaymentStatementHtml(d, { ...opts, lang: o.lang || lang, orientation: o.orientation || opts.orientation || "portrait" });
  printStore.openPrint(build({ lang }), `${tUi(lang, "prt.payment_statement", "Payment Statement")} ${d.billNo}`, { rebuild: build as never, lang });
}

export async function fetchLocalPurchasePaymentStatement(id: string, lang: string): Promise<LocalPurchasePaymentStatementData> {
  const res = await fetch(`/api/erp/purchases/local-purchase/${encodeURIComponent(id)}/payment-statement?lang=${encodeURIComponent(lang)}`, { credentials: "same-origin", cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body?.data) throw new Error(body?.error?.message || "The payment statement could not be loaded.");
  return body.data as LocalPurchasePaymentStatementData;
}

/** Loads the bill's statement and prints it (register ⋮ Print). */
export async function printLocalPurchasePaymentStatementById(id: string, opts: PaymentStatementSheetOptions = {}) {
  const lang = opts.lang || (typeof localStorage !== "undefined" ? localStorage.getItem("erp_lang") : null) || "en";
  const d = await fetchLocalPurchasePaymentStatement(id, lang);
  openLocalPurchasePaymentStatement(d, { ...opts, lang });
}
