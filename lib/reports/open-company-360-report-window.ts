import { printStore } from "@/lib/store/print-store";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { t } from "@/lib/i18n/ui";
import { localizeName } from "@/lib/i18n/transliteration";

/**
 * Company 360 print / PDF — built ONLY from real Company Master data. A missing value prints
 * "—"; nothing is invented (no default licence number, serial, address, bank or authority).
 * Labels follow the viewer's ERP language (5 languages, RTL for UR/AR/FA/PS).
 */
export type Company360ReportData = {
  company: {
    id?: string;
    accountNo?: string;
    name: string;
    legalName?: string | null;
    nameUrdu?: string | null;
    tradeName?: string | null;
    companyType?: string | null;
    companyTypeLabel?: string | null;
    status?: string | null;
    statusLabel?: string | null;
    businessType?: string | null;
    legalStructureLabel?: string | null;
    natureOfBusiness?: string | null;
    registrationType?: string | null;
    licenseNumber?: string | null;
    taxNumber?: string | null;
    incorporationDate?: string | null;
    licenseExpiryDate?: string | null;
    baseCurrency?: string;
    countryName?: string | null;
    stateName?: string | null;
    cityName?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    branchRules?: string | null;
    isBranchOperative?: boolean;
    mainBranchName?: string | null;
    cityBranchName?: string | null;
    superAdminSerial?: string | null;
    countrySerial?: string | null;
    branchSerial?: string | null;
    entrySerial?: string | null;
    companyCode?: string | null;
  };
  owner?: {
    id?: string;
    name: string;
    fatherName?: string | null;
    customerCode?: string | null;
    employeeCode?: string | null;
    phone?: string | null;
    email?: string | null;
    country?: string | null;
    city?: string | null;
    address?: string | null;
  } | null;
  manager?: {
    id?: string;
    name: string;
    fatherName?: string | null;
    customerCode?: string | null;
    employeeCode?: string | null;
    phone?: string | null;
    email?: string | null;
    country?: string | null;
    city?: string | null;
  } | null;
  sisterCompanies?: Array<{
    id?: string;
    name: string;
    businessType?: string | null;
    countryName?: string | null;
    cityName?: string | null;
    status?: string | null;
    licenseNumber?: string | null;
  }>;
  banks?: Array<{
    bankName: string;
    accountTitle?: string | null;
    accountNumber?: string | null;
    currency?: string | null;
    branchCode?: string | null;
  }>;
  /** Internal company: branches operating under this legal entity. */
  linkedBranches?: Array<{ name: string; code?: string | null; levelLabel?: string | null }>;
  /** Counts of linked authoritative records (read-only references). */
  linkedCounts?: Array<{ label: string; count: number }>;
  /** Compliance findings already translated by the caller. */
  compliance?: string[];
  /** Owner brief p.14 — repeatable registration / licence / tax numbers (type label + number). */
  registrations?: Array<{ type: string; number: string }>;
  /** Owner brief p.14 — Country & branches table rows. */
  branchRows?: Array<{ country?: string | null; type?: string | null; branch: string; city?: string | null; phone?: string | null; users?: number | null; warehouses?: number | null }>;
  /** Owner brief p.14 — where the company is used (form label + count). */
  whereUsed?: Array<{ label: string; count: number }>;
  contacts?: string | null;
  renewalDate?: string | null;
  lang?: string;
};

function esc(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
const v = (x: string | number | null | undefined) => (x === null || x === undefined || String(x).trim() === "" ? "—" : esc(x));

export function openCompany360Report(data: Company360ReportData) {
  if (typeof window === "undefined") return;
  const lang = (data.lang || "en") as SupportedLanguage;
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);
  const c = data.company;
  const name = localizeName(c.legalName || c.name || "", lang) || c.name;
  const printedAt = new Date().toLocaleString(lang === "en" ? "en-GB" : `${lang}-u-nu-latn`, { dateStyle: "medium", timeStyle: "short" });

  const row = (label: string, value: string) => `<tr><th>${esc(label)}</th><td>${value}</td></tr>`;
  const table = (headers: string[], rows: string[][], empty: string) =>
    `<table class="grid"><thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${
      rows.length ? rows.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${headers.length}" class="empty">${esc(empty)}</td></tr>`
    }</tbody></table>`;

  const none = tt("c360.none", "None recorded");
  const initials = String(name || "?").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const pair = (l1: string, v1: string, l2: string, v2: string) =>
    `<div class="pair"><span>${esc(l1)}</span><b>${v1}</b></div><div class="pair"><span>${esc(l2)}</span><b>${v2}</b></div>`;

  // Licence validity (registration → expiry), same rule as the on-screen bar.
  const parse = (x?: string | null) => { if (!x) return null; const t0 = new Date(x).getTime(); return Number.isFinite(t0) ? t0 : null; };
  const start = parse(c.incorporationDate), end = parse(c.licenseExpiryDate);
  const daysLeft = end !== null ? Math.ceil((end - Date.now()) / 86400000) : null;
  const pct = start !== null && end !== null && end > start ? Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100)) : null;
  const validity = daysLeft === null ? "—" : daysLeft >= 0
    ? `${esc(tt("c360.pr_valid", "Valid"))} · ${daysLeft} ${esc(tt("c360.pb_days_left", "days left"))}`
    : esc(tt("c360.pb_expired", "Expired"));

  const regs = data.registrations?.length
    ? data.registrations
    : [c.licenseNumber ? { type: tt("c360.registration_number", "Registration / License No."), number: c.licenseNumber } : null,
       c.taxNumber ? { type: tt("c360.tax_number", "TRN / Tax Number"), number: c.taxNumber } : null].filter(Boolean) as Array<{ type: string; number: string }>;

  const sections: string[] = [];
  sections.push(`<section><h2>${esc(tt("c360.pr_sec_company", "Company"))}</h2><div class="grid2">
    ${pair(tt("c360.company_type", "Company Type"), v(c.companyTypeLabel), tt("c360.legal_structure", "Legal Structure"), v(c.legalStructureLabel || c.businessType))}
    ${pair(tt("c360.nature", "Nature of Business"), v(c.natureOfBusiness), tt("c360.base_currency", "Base Currency"), v(c.baseCurrency))}
    ${pair(tt("c360.trade_name", "Trade / Business Name"), v(c.tradeName), tt("c360.status", "Status"), v(c.statusLabel))}
  </div></section>`);
  sections.push(`<section><h2>${esc(tt("c360.pr_sec_numbers", "Registration, License & Tax Numbers"))}</h2><table class="grid"><thead><tr><th>${esc(tt("c360.pr_type", "Type"))}</th><th>${esc(tt("c360.pr_number", "Number"))}</th></tr></thead><tbody>${
    regs.length ? regs.map((r) => `<tr><td>${v(r.type)}</td><td class="code">${v(r.number)}</td></tr>`).join("") : `<tr><td colspan="2" class="empty">${esc(none)}</td></tr>`
  }</tbody></table></section>`);
  sections.push(`<section><h2>${esc(tt("c360.pr_sec_validity", "License Validity"))}</h2><div class="grid2">
    ${pair(tt("c360.incorporation_date", "Registration Date"), v(c.incorporationDate), tt("c360.pr_renewal", "Renewal date"), v(data.renewalDate))}
    ${pair(tt("c360.license_expiry", "License Expiry"), v(c.licenseExpiryDate), tt("c360.status", "Status"), validity)}
  </div>${pct !== null ? `<div class="bar"><i style="width:${pct.toFixed(1)}%;background:${daysLeft !== null && daysLeft <= 30 ? "#d97706" : "#0d8c85"}"></i></div>` : ""}</section>`);
  sections.push(`<section><h2>${esc(tt("c360.pr_sec_location", "Location & Contacts"))}</h2><div class="grid2">
    ${pair(tt("c360.country", "Country"), v(c.countryName), tt("c360.state", "State / Province"), v(c.stateName))}
    ${pair(tt("c360.city", "City"), v(c.cityName), tt("c360.address", "Address"), v(c.address))}
    ${pair(tt("c360.phone", "Phone"), v(data.contacts || c.phone), tt("c360.email", "Email"), v(c.email))}
  </div></section>`);
  const o = data.owner;
  sections.push(`<section><h2>${esc(tt("c360.sec_owner", "Customer / Owner"))}</h2>${
    o ? `<p>${v(localizeName(o.name, lang) || o.name)}${o.customerCode ? ` · <span class="code">${esc(o.customerCode)}</span>` : ""}${o.phone ? ` · ${esc(o.phone)}` : ""}${o.email ? ` · ${esc(o.email)}` : ""}</p>`
      : `<p>${esc(tt("c360.pr_own_company", "Own company of the group."))}</p>`
  }</section>`);
  const rows = data.branchRows ?? (data.linkedBranches ?? []).map((b) => ({ branch: b.name, type: b.levelLabel, country: c.countryName }));
  sections.push(`<section><h2>${esc(tt("c360.pr_sec_branches", "Country & Branches"))}</h2><table class="grid"><thead><tr>${[
    tt("c360.country", "Country"), tt("c360.pr_type", "Type"), tt("c360.branch", "Branch"), tt("c360.city", "City"), tt("c360.phone", "Phone"), tt("c360.pr_users", "Users"), tt("c360.pr_warehouses", "Warehouses"),
  ].map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${
    rows.length ? rows.map((r: any) => `<tr><td>${v(r.country)}</td><td>${v(r.type)}</td><td><b>${v(localizeName(r.branch, lang) || r.branch)}</b></td><td>${v(r.city)}</td><td>${v(r.phone)}</td><td>${v(r.users)}</td><td>${v(r.warehouses)}</td></tr>`).join("")
      : `<tr><td colspan="7" class="empty">${esc(none)}</td></tr>`
  }</tbody></table></section>`);
  const used = (data.whereUsed ?? data.linkedCounts ?? []).filter((x) => x.count > 0);
  const maxUsed = Math.max(1, ...used.map((x) => x.count));
  sections.push(`<section><h2>${esc(tt("c360.pr_sec_used", "Where It Is Used"))}</h2>${
    used.length ? used.map((x) => `<div class="used"><span>${esc(x.label)}</span><div class="bar small"><i style="width:${((x.count / maxUsed) * 100).toFixed(1)}%"></i></div><b>${esc(x.count)}</b></div>`).join("")
      : `<p class="empty">${esc(tt("c360.pr_not_used", "Not used in any form yet."))}</p>`
  }</section>`);

  const html = `<!doctype html>
<html lang="${lang}" dir="${isRtl ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8" />
<title>${esc(tt("c360.pr_title", "Company Profile"))} — ${esc(name)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm 12mm 14mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Inter", "Segoe UI", Arial, sans-serif; color: #0f172a; font-size: 10.5px; }
  html[lang="ur"] body { font-family: "Noto Nastaliq Urdu", "Noto Naskh Arabic", serif; }
  html[lang="ar"] body, html[lang="fa"] body, html[lang="ps"] body { font-family: "Noto Naskh Arabic", "Segoe UI", sans-serif; }
  header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding-bottom: 10px; border-bottom: 3px solid #1e3a8a; margin-bottom: 12px; }
  .logo { width: 46px; height: 46px; border-radius: 8px; background: #1e3a8a; color: #fff; font-weight: 800; font-size: 17px; display: flex; align-items: center; justify-content: center; }
  .who { display: flex; gap: 12px; align-items: center; }
  h1 { margin: 0; font-size: 19px; }
  .sub { color: #64748b; font-size: 9.5px; margin-top: 2px; }
  .meta { text-align: end; font-size: 9.5px; color: #475569; line-height: 1.5; }
  .meta b { color: #1e3a8a; font-size: 12px; letter-spacing: .5px; }
  section { margin: 0 0 11px; break-inside: avoid; }
  h2 { font-size: 9.5px; letter-spacing: 1px; text-transform: uppercase; color: #1e3a8a; margin: 0 0 5px; padding-bottom: 3px; border-bottom: 1px solid #cbd5e1; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; column-gap: 18px; }
  .pair { display: flex; justify-content: space-between; gap: 8px; padding: 3px 0; border-bottom: 1px dashed #e2e8f0; }
  .pair span { color: #64748b; } .pair b { text-align: end; }
  table { width: 100%; border-collapse: collapse; }
  table.grid th { background: #eef2ff; text-align: start; padding: 4px 6px; border: 1px solid #cbd5e1; font-size: 9px; text-transform: uppercase; }
  table.grid td { padding: 4px 6px; border: 1px solid #e2e8f0; }
  .code { font-family: Consolas, monospace; font-weight: 700; }
  .bar { height: 6px; background: #e2e8f0; border-radius: 4px; overflow: hidden; margin-top: 6px; } .bar i { display: block; height: 100%; background: #0d8c85; }
  .bar.small { flex: 1; margin: 0 8px; height: 5px; }
  .used { display: flex; align-items: center; padding: 3px 0; } .used span { width: 34%; } .used b { width: 40px; text-align: end; }
  .empty { color: #94a3b8; text-align: center; }
  .sign { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 24px; margin-top: 34px; }
  .sign div { border-top: 1px solid #475569; padding-top: 4px; text-align: center; color: #475569; font-size: 9.5px; }
  footer { margin-top: 14px; border-top: 1px solid #cbd5e1; padding-top: 5px; font-size: 8.5px; color: #64748b; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <header>
    <div class="who"><div class="logo">${esc(initials)}</div><div><h1>${esc(name)}</h1><div class="sub">${v(c.companyTypeLabel)}</div></div></div>
    <div class="meta"><b>${esc(tt("c360.pr_title", "Company Profile").toUpperCase())}</b><br/>${esc(tt("c360.pr_serial", "Serial"))} ${v(c.companyCode || c.entrySerial)}<br/>${esc(tt("c360.status", "Status"))}: ${v(c.statusLabel)}<br/>${esc(tt("c360.printed_at", "Printed"))}: ${esc(printedAt)}</div>
  </header>
  ${sections.join("\n")}
  <div class="sign"><div>${esc(tt("c360.pr_prepared", "Prepared by"))}</div><div>${esc(tt("c360.pr_checked", "Checked by"))}</div><div>${esc(tt("c360.pr_approved", "Approved by"))}</div></div>
  <footer>
    <span>${esc(tt("c360.footer_note", "Company Master record — legal data only. Not an accounting statement."))}</span>
    <span class="code">${v(c.companyCode || (c.id ? c.id.slice(0, 8) : null))}</span>
  </footer>
</body>
</html>`;
  printStore.openPrint(html, `${tt("c360.pr_title", "Company Profile")} - ${name}`, { lang });
}
