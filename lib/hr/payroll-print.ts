/**
 * Payroll prints (owner 28-Dec-2026): per-employee A4 salary slip and the monthly payroll register (A4 landscape).
 *
 * Opened through the shared print preview (printStore → PdfPreviewModal: Print / Save as PDF / print templates / language and
 * orientation switch via `rebuild`). Slim A4 standard (lib/reports/slim-print-css.ts): narrow font, 0.5pt full grid, rows never
 * split, header repeated, RTL for UR / AR / FA / PS. Display only — the same figures as the screen.
 */
import { getLanguageDirection, normalizeLanguage, type SupportedLanguage } from "@/lib/i18n/languages";
import { t, type UiKey } from "@/lib/i18n/ui";
import { SLIM_PRINT_FONT, SLIM_PRINT_RTL_FONT } from "@/lib/reports/slim-print-css";
import { currencyTotals, payrollSummary, type PayrollBlockReason, type PayrollTickRow, type PayrollTickStatus } from "@/lib/hr/payroll-tick-model";

const esc = (v: unknown): string =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const money = (v: number | null | undefined) =>
  v == null || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const L = (v: unknown) => `<span class="ltr">${esc(v == null || v === "" ? "—" : v)}</span>`;

export function prlT(lang: string, key: string, fallback: string): string {
  return t(lang as SupportedLanguage, `prl.${key}` as UiKey, fallback);
}

export function payrollStatusLabel(lang: string, status: PayrollTickStatus): string {
  switch (status) {
    case "posted":
      return prlT(lang, "st_posted", "Posted to Roznamcha");
    case "posted_run":
      return prlT(lang, "st_posted_run", "Posted (Payroll Run)");
    case "posted_transfer":
      return prlT(lang, "st_posted_transfer", "Posted (salary transfer)");
    case "blocked":
      return prlT(lang, "st_blocked", "Cannot post");
    default:
      return prlT(lang, "st_pending", "Pending");
  }
}

export function payrollBlockLabel(lang: string, reason: PayrollBlockReason | null): string {
  switch (reason) {
    case "missing_expense":
      return prlT(lang, "blk_missing_expense", "Salary-expense account not set on the employee");
    case "missing_employee":
      return prlT(lang, "blk_missing_employee", "Employee account not set on the employee");
    case "same_account":
      return prlT(lang, "blk_same_account", "Expense and employee account are the same");
    case "zero_amount":
      return prlT(lang, "blk_zero_amount", "No monthly salary on the employee");
    default:
      return "";
  }
}

/** "2026-12" → localized month name + year. */
export function periodLabel(lang: string, period: string): string {
  const [y, m] = period.split("-").map(Number);
  if (!y || !m) return period;
  try {
    const locale = { ur: "ur-PK", ar: "ar", fa: "fa-IR", ps: "ps-AF" }[lang] ?? "en-GB";
    return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
  } catch {
    return period;
  }
}

function baseCss(lang: SupportedLanguage, orientation: "portrait" | "landscape") {
  const rtl = getLanguageDirection(lang) === "rtl";
  return `
  @page { size: A4 ${orientation}; margin: 8mm 8mm 11mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body { margin: 0; padding: 0; background: #fff; color: #0f172a; }
  body { font-family: ${rtl ? SLIM_PRINT_RTL_FONT : SLIM_PRINT_FONT}; font-size: 9pt; line-height: 1.25; }
  .ltr { direction: ltr; unicode-bidi: isolate; white-space: nowrap; }
  #__frag { display: block; }
  #__frag > * { margin: 0 0 5px 0; }
  h1 { font-size: 12.5pt; margin: 0; color: #163a70; }
  h2 { font-size: 9pt; margin: 6px 0 2px; text-transform: uppercase; letter-spacing: .03em; color: #163a70; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.2pt solid #163a70; padding-bottom: 3px; }
  .head .meta { font-size: 8pt; color: #475569; text-align: end; }
  table { width: 100%; border-collapse: collapse; table-layout: auto; }
  th, td { border: 0.5pt solid #64748b; padding: 2px 3px; font-size: 8pt; vertical-align: top; text-align: start; overflow-wrap: break-word; }
  th { background: #eef2f7; font-weight: 700; font-size: 7.6pt; text-transform: uppercase; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  td.num, th.num { text-align: end; white-space: nowrap; }
  .muted { color: #64748b; font-size: 7.4pt; }
  .empty { text-align: center; color: #94a3b8; padding: 6px; }
  table.kv th { width: 22%; text-transform: none; font-size: 8pt; }
  table.cards td { padding: 3px 5px; }
  table.cards .k { font-size: 7.4pt; font-weight: 700; text-transform: uppercase; color: #475569; }
  table.cards .big { font-size: 10.5pt; font-weight: 800; }
  .st-posted { color: #047857; font-weight: 700; } .st-pending { color: #b45309; font-weight: 700; } .st-blocked { color: #b91c1c; font-weight: 700; }
  .slip { break-after: page; page-break-after: always; }
  .slip:last-child { break-after: auto; page-break-after: auto; }
  .net td { font-size: 10pt; font-weight: 800; background: #ecfdf5; }
  .sign { margin-top: 26px; }
  .sign td { border: 0; border-top: 0.5pt solid #64748b; text-align: center; padding-top: 3px; width: 33%; }
  .note { font-size: 7.4pt; color: #64748b; border-top: 0.5pt solid #94a3b8; padding-top: 2px; }
  `;
}

export interface PayrollPrintOptions {
  lang?: string;
  orientation?: "portrait" | "landscape";
  printedBy?: string;
  companyName?: string;
}

function docShell(lang: SupportedLanguage, orientation: "portrait" | "landscape", title: string, body: string) {
  const dir = getLanguageDirection(lang);
  return `<!doctype html>
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>${baseCss(lang, orientation)}</style>
</head>
<body>
<div id="__frag">
${body}
</div>
</body>
</html>`;
}

/** One A4 slip per employee (page break between slips). */
export function renderSalarySlipsHtml(rows: PayrollTickRow[], opts: PayrollPrintOptions = {}): string {
  const lang = normalizeLanguage(opts.lang || "en");
  const orientation = opts.orientation === "landscape" ? "landscape" : "portrait";
  const tr = (k: string, fb: string) => prlT(lang, k, fb);
  const printedAt = new Date().toISOString().slice(0, 16).replace("T", " ");
  const slips = rows.map((r) => {
    const stClass = r.status === "blocked" ? "st-blocked" : r.status === "pending" ? "st-pending" : "st-posted";
    return `<section class="slip">
  <div class="head">
    <div>
      <div class="muted">${esc(opts.companyName || "")}${opts.companyName ? " · " : ""}${esc([r.countryName, r.branchName].filter(Boolean).join(" · "))}</div>
      <h1>${esc(tr("slip_title", "Salary Slip"))} — ${esc(periodLabel(lang, r.period))}</h1>
    </div>
    <div class="meta">${esc(tr("printed_by", "Printed by"))}: ${esc(opts.printedBy || "—")}<br/><span class="ltr">${esc(printedAt)}</span></div>
  </div>
  <table class="kv"><tbody>
    <tr><th>${esc(tr("col_employee", "Employee"))}</th><td>${L(r.employeeCode)} · <b>${esc(r.employeeName)}</b></td>
        <th>${esc(tr("col_month", "Month"))}</th><td>${L(r.period)}</td></tr>
    <tr><th>${esc(tr("designation", "Designation"))}</th><td>${esc(r.designation || "—")}</td>
        <th>${esc(tr("department", "Department"))}</th><td>${esc(r.department || "—")}</td></tr>
    <tr><th>${esc(tr("col_country", "Country"))}</th><td>${esc(r.countryName || "—")}</td>
        <th>${esc(tr("col_branch", "Branch"))}</th><td>${esc(r.branchName || "—")}${r.branchCode ? ` <span class="muted ltr">${esc(r.branchCode)}</span>` : ""}</td></tr>
    <tr><th>${esc(tr("joining_date", "Joining date"))}</th><td>${L(r.joiningDate)}</td>
        <th>${esc(tr("duty_time", "Duty time"))}</th><td>${r.dutyFrom || r.dutyTo ? `${L(r.dutyFrom)} – ${L(r.dutyTo)}` : "—"}</td></tr>
  </tbody></table>
  <h2>${esc(tr("earnings", "Earnings"))}</h2>
  <table><thead><tr><th>${esc(tr("item", "Item"))}</th><th>${esc(tr("col_currency", "Currency"))}</th><th class="num">${esc(tr("col_amount", "Amount"))}</th></tr></thead>
  <tbody>
    <tr><td>${esc(tr("basic_salary", "Basic salary"))}</td><td>${L(r.currency)}</td><td class="num">${money(r.basic)}</td></tr>
    <tr><td>${esc(tr("allowances", "Allowances"))}</td><td>${L(r.currency)}</td><td class="num">${money(r.allowances)}</td></tr>
    <tr class="net"><td>${esc(tr("monthly_salary", "Monthly salary"))}</td><td>${L(r.currency)}</td><td class="num">${money(r.amount)}</td></tr>
  </tbody></table>
  <h2>${esc(tr("posting", "Business Roznamcha posting"))}</h2>
  <table><thead><tr><th>${esc(tr("col_side", "DR / CR"))}</th><th>${esc(tr("col_account", "Account"))}</th><th class="num">${esc(tr("col_amount", "Amount"))}</th></tr></thead>
  <tbody>
    <tr><td><b>${esc(tr("dr", "DR"))}</b> · ${esc(tr("expense_account", "Company salary expense"))}</td><td>${L(r.expenseLedgerCode)} ${esc(r.expenseLedgerName || "")}</td><td class="num">${money(r.amount)} ${L(r.currency)}</td></tr>
    <tr><td><b>${esc(tr("cr", "CR"))}</b> · ${esc(tr("employee_account", "Employee account"))}</td><td>${L(r.employeeLedgerCode)} ${esc(r.employeeLedgerName || "")}</td><td class="num">${money(r.amount)} ${L(r.currency)}</td></tr>
  </tbody></table>
  <table class="kv"><tbody>
    <tr><th>${esc(tr("col_status", "Status"))}</th><td class="${stClass}">${esc(payrollStatusLabel(lang, r.status))}${r.blockReason ? ` — ${esc(payrollBlockLabel(lang, r.blockReason))}` : ""}</td>
        <th>${esc(tr("col_voucher", "Voucher / serial"))}</th><td>${L(r.voucherNo)}${r.roznamchaSerial ? `<div class="muted">${L(r.roznamchaSerial)}</div>` : ""}</td></tr>
  </tbody></table>
  <table class="sign"><tbody><tr>
    <td>${esc(tr("sign_employee", "Employee signature"))}</td><td>${esc(tr("sign_accounts", "Accounts"))}</td><td>${esc(tr("sign_manager", "Manager"))}</td>
  </tr></tbody></table>
</section>`;
  });
  const body = slips.join("\n") || `<p class="empty">${esc(tr("empty", "No employees for this month."))}</p>`;
  return docShell(lang, orientation, tr("slip_title", "Salary Slip"), body);
}

/** Monthly payroll register — A4 landscape, one row per employee, totals per currency in the cards at the top. */
export function renderPayrollRegisterHtml(rows: PayrollTickRow[], period: string, opts: PayrollPrintOptions & { scopeLabel?: string } = {}): string {
  const lang = normalizeLanguage(opts.lang || "en");
  const orientation = opts.orientation === "portrait" ? "portrait" : "landscape";
  const tr = (k: string, fb: string) => prlT(lang, k, fb);
  const sum = payrollSummary(rows);
  const printedAt = new Date().toISOString().slice(0, 16).replace("T", " ");
  const tot = (list: Array<{ currency: string; amount: number }>) =>
    list.length ? list.map((c) => `<div class="big"><span class="ltr">${money(c.amount)} ${esc(c.currency)}</span></div>`).join("") : `<div class="big">—</div>`;
  const body = `
  <div class="head">
    <div>
      <div class="muted">${esc(opts.companyName || "")}${opts.companyName && opts.scopeLabel ? " · " : ""}${esc(opts.scopeLabel || "")}</div>
      <h1>${esc(tr("register_title", "Payroll Register"))} — ${esc(periodLabel(lang, period))}</h1>
    </div>
    <div class="meta">${esc(tr("printed_by", "Printed by"))}: ${esc(opts.printedBy || "—")}<br/><span class="ltr">${esc(printedAt)}</span></div>
  </div>
  <table class="cards"><tbody><tr>
    <td><div class="k">${esc(tr("card_due", "Employees due this month"))}</div><div class="big">${sum.employees}</div></td>
    <td><div class="k">${esc(tr("card_total", "Total salary by currency"))}</div>${tot(sum.totals)}</td>
    <td><div class="k">${esc(tr("card_posted", "Posted"))} · ${sum.postedCount}</div>${tot(sum.postedTotals)}</td>
    <td><div class="k">${esc(tr("card_pending", "Pending"))} · ${sum.pendingCount}</div>${tot(sum.pendingTotals)}</td>
  </tr></tbody></table>
  <table>
    <thead><tr>
      <th class="num">#</th>
      <th>${esc(tr("col_employee", "Employee"))}</th>
      <th>${esc(tr("col_country", "Country"))}</th>
      <th>${esc(tr("col_branch", "Branch"))}</th>
      <th>${esc(tr("col_month", "Month"))}</th>
      <th class="num">${esc(tr("col_salary", "Salary"))}</th>
      <th>${esc(tr("col_currency", "Currency"))}</th>
      <th>${esc(tr("col_status", "Status"))}</th>
      <th>${esc(tr("col_voucher", "Voucher / serial"))}</th>
      <th>${esc(tr("col_dr_expense", "DR — salary expense"))}</th>
      <th>${esc(tr("col_cr_employee", "CR — employee account"))}</th>
    </tr></thead>
    <tbody>${
      rows
        .map(
          (r, i) => `<tr>
      <td class="num">${i + 1}</td>
      <td>${L(r.employeeCode)}<div>${esc(r.employeeName)}</div></td>
      <td>${esc(r.countryName || "—")}</td>
      <td>${esc(r.branchName || "—")}</td>
      <td>${L(r.period)}</td>
      <td class="num">${money(r.amount)}</td>
      <td>${L(r.currency)}</td>
      <td class="${r.status === "blocked" ? "st-blocked" : r.status === "pending" ? "st-pending" : "st-posted"}">${esc(payrollStatusLabel(lang, r.status))}${r.blockReason ? `<div class="muted">${esc(payrollBlockLabel(lang, r.blockReason))}</div>` : ""}</td>
      <td>${L(r.voucherNo)}${r.roznamchaSerial ? `<div class="muted">${L(r.roznamchaSerial)}</div>` : ""}</td>
      <td>${L(r.expenseLedgerCode)}<div class="muted">${esc(r.expenseLedgerName || "")}</div></td>
      <td>${L(r.employeeLedgerCode)}<div class="muted">${esc(r.employeeLedgerName || "")}</div></td>
    </tr>`,
        )
        .join("") || `<tr><td colspan="11" class="empty">${esc(tr("empty", "No employees for this month."))}</td></tr>`
    }</tbody>
  </table>
  <div class="note">${esc(tr("print_note", "Currencies are never added together. DR = company salary-expense account, CR = employee account."))}</div>`;
  return docShell(lang, orientation, tr("register_title", "Payroll Register"), body);
}

/** CSV export (selected language headings). */
export function payrollRegisterCsv(rows: PayrollTickRow[], lang: string): string {
  const tr = (k: string, fb: string) => prlT(lang, k, fb);
  const head = [tr("col_employee_code", "Employee code"), tr("col_employee", "Employee"), tr("col_country", "Country"), tr("col_branch", "Branch"), tr("col_month", "Month"), tr("col_salary", "Salary"), tr("col_currency", "Currency"), tr("col_status", "Status"), tr("col_voucher", "Voucher / serial"), tr("col_dr_expense", "DR — salary expense"), tr("col_cr_employee", "CR — employee account")];
  const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = rows.map((r) => [r.employeeCode, r.employeeName, r.countryName, r.branchName, r.period, r.amount.toFixed(2), r.currency, payrollStatusLabel(lang, r.status), [r.voucherNo, r.roznamchaSerial].filter(Boolean).join(" / "), r.expenseLedgerCode, r.employeeLedgerCode].map(q).join(","));
  return "\ufeff" + [head.map(q).join(","), ...lines].join("\r\n");
}

export { currencyTotals };
