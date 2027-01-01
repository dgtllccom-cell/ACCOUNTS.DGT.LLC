import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { printStore } from "@/lib/store/print-store";
import type { PermissionPrintSummary } from "@/lib/reports/permission-print-summary";
import { documentQrSlot } from "@/lib/reports/document-link";

/**
 * Canonical, reusable A4 "master profile" print/PDF engine for the whole ERP.
 *
 * Every master-entry module (Account, City Branch, Country Branch, Ledger, Customer, Company,
 * Bank, Employee, User, …) builds a small config of ALREADY-TRANSLATED labels + REAL record values
 * and calls this one function. The professional layout, branding, navy section headers, numbered
 * section cards, compact permission summary, approval area, signature/footer, RTL behaviour,
 * A4 print CSS (running header + "Page X of Y" footer), long-value wrapping and the shared chrome
 * labels all live here — so a new master gets the exact same print standard without copying HTML.
 * Do NOT fork this design per module.
 *
 * Pagination rules (spec):
 *   - @page A4 portrait, 11mm margin, running header + "Page X of Y" footer.
 *   - Nothing (section card, table row, label/value row, permission group, approval box,
 *     signature block) is ever sliced horizontally across a page — break-inside: avoid everywhere.
 *   - A section that can't fit the remaining space moves whole to the next page.
 *   - `pageBreakBefore` on a section forces it to start a new page (used to pin the
 *     "Page 2" block).
 */

export type MProfileRow = { label: string; value: string | null | undefined };
export type MProfileSection = {
  title: string;
  rows: MProfileRow[];
  /** span both columns of the 2-up grid (e.g. Remarks, Permissions). */
  fullWidth?: boolean;
  /** force this section to start on a new printed page. */
  pageBreakBefore?: boolean;
};

/** A full-width "list" section — e.g. Related Ledgers, Related Contracts, Bank
 *  Relationships. Rendered as a numbered card with a compact table; each row is
 *  break-inside: avoid. Empty (no rows) sections are skipped by the caller. */
export type MProfileTable = {
  title: string;
  columns: string[];
  rows: Array<Array<string | number | null | undefined>>;
};
export type MProfileKpi = { label: string; value: string; tone?: "open" | "current" | "debit" | "credit" | "neutral" };
export type MProfileMeta = { label: string; value: string | null | undefined };

export type MProfileApproval = {
  /** translated label for the "verified / authorized" state, value is data */
  statusLabel?: string;
  statusValue?: string;
  approvedByLabel?: string;
  approvedByValue?: string;
  authorityLabel?: string;
  authorityValue?: string;
  companyLabel?: string;
  companyValue?: string;
};

/** One label/value row of the Customer Account Profile card. value null = not held by the ERP → shown as "-". */
export type ProfileCardField = { label: string; value: string | null | undefined };
export type ProfileCardBank = {
  no: string;
  name: string | null;
  iban: string | null;
  currency: string | null;
  branch: string | null;
  accountType: string | null;
  status: string | null;
  active: boolean;
};
/** The Customer Account Profile layout (sample: DGT header, holder card, account / branch / customer / bank tables,
 *  activities + remarks, signatures, footer). Every string is already translated; every value is real data or null. */
export type ProfileCardConfig = {
  title: string;
  brand: string;
  tagline: string;
  trust: string;
  footerReport: string;
  companyLines: Array<string | null | undefined>;
  logoUrl?: string | null;
  brandEntityName?: string | null;
  photoUrl?: string | null;
  holderName: string;
  holderIdLabel: string;
  holderId: string | null;
  /** Text encoded in the QR under the photo (account identifiers only). Null = no QR. */
  qrValue?: string | null;
  /** Caption under the QR, already translated. */
  qrCaption?: string;
  account: ProfileCardField[];
  branch: ProfileCardField[];
  branchStatus: { label: string; value: string | null; active: boolean };
  personal: ProfileCardField[];
  contact: ProfileCardField[];
  business: ProfileCardField[];
  banks: { columns: string[]; rows: ProfileCardBank[] };
  activitiesTitle: string;
  activities: string[];
  remarksTitle: string;
  remarks: string[];
  sectionTitles: { account: string; branch: string; customer: string; personal: string; contact: string; business: string; banks: string };
  signatures: string[];
  signatureHint: string;
  /** Optional side-by-side list tables rendered under Bank Accounts (e.g. ERP Connections, Attached Documents).
   *  Titles/columns already translated; cells are real data. Omitted -> layout unchanged. */
  extraTables?: ProfileCardTable[];
  /** who prints it, when known */
  printedBy?: string | null;
  /** words of the small box at the top */
  boxLabels: { id: string; date: string; by: string };
  /** parts left out by the reader's own print settings (see PROFILE_PARTS) */
  hidden?: string[];
  /** size of the text, 1 = normal */
  zoom?: number;
};
/** The parts of the profile that can be switched off; "fields" is the check list of what is filled in and what is not. */
export const PROFILE_PARTS = ["photo", "account", "customer", "company", "banks", "usage", "documents", "remarks", "sign", "fields"] as const;

export type ProfileCardTable = { title: string; columns: string[]; rows: Array<Array<string | null | undefined>> };

export type MasterProfileConfig = {
  lang?: string;
  /** Customer Account Profile layout (sample). When set, buildMasterProfileReportHtml renders it instead of the section cards. */
  profileCard?: ProfileCardConfig;
  autoPrint?: boolean;
  title: string;            // translated report title, e.g. t(lang,"branch.report_title")
  subtitle?: string;        // translated subtitle
  overviewLabel?: string;   // translated "… Profile Overview"
  reportTypeLabel?: string; // translated report-type value (defaults to subtitle)
  name?: string;            // main record name (record data)
  status?: string;          // record status (record data)
  meta: MProfileMeta[];      // up to 4 header banner cells (label translated, value = data)
  kpis?: MProfileKpi[];     // 0 or 4 KPI cards (label translated, value formatted data)
  sections: MProfileSection[]; // numbered section cards
  /** full-width list/table sections rendered after `sections` (Related Ledgers, Contracts, Banks). */
  relatedTables?: MProfileTable[];
  createdBy?: string;       // record audit data
  reportIdPrefix?: string;  // e.g. "BRANCH" / "LEDGER" for the footer report id
  reportIdValue?: string;   // e.g. code
  footerAccountName?: string; // company / account name shown in the running footer

  /** Dynamic branding (spec D) — the operating entity this record belongs to.
   *  Logo replaces the header glyph; the brand lines render under the logo text. */
  logoUrl?: string | null;
  brandEntityName?: string | null;
  brandLines?: Array<string | null | undefined>;
  /** Person/employee photo — shown in the dark overview banner. */
  photoUrl?: string | null;

  /** Compact Roles & Permissions summary (spec §4). Rendered full-width. */
  permissions?: {
    title: string;                 // translated section title
    summary: PermissionPrintSummary;
    templateLabel?: string;        // translated "Template"
    grantedLabel?: string;         // translated "granted"
  };
  /** Professional approval area (spec §10). Rendered compact, never half a page. */
  approval?: MProfileApproval;
  /** translated remarks/notes body (spec Page 2). */
  remarksTitle?: string;
  remarksBody?: string;
};

function escapeHtml(value: string) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Pure HTML builder — no DOM. Used by `openMasterProfileReportWindow` and by
 * verification/snapshot tooling.
 */
export function buildMasterProfileReportHtml(config: MasterProfileConfig): string {
  if (config.profileCard) return buildProfileCardHtml(config, config.profileCard);
  const lang = (config.lang || "en") as SupportedLanguage;
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const tt = (key: string, fallback: string) => t(lang, key as never, fallback);

  const now = new Date();
  const stampDate = now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const stampTime = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });

  const DASH = tt("acct.no_data", "-");
  const v = (value: string | null | undefined) => {
    const s = value === null || value === undefined ? "" : String(value);
    return s.trim() ? escapeHtml(s) : DASH;
  };

  const title = escapeHtml(config.title);
  const subtitle = escapeHtml(config.subtitle || config.title);
  const reportType = escapeHtml(config.reportTypeLabel || config.subtitle || config.title);
  const footerAccount = escapeHtml(config.footerAccountName || "ACCOUNTS.DGT.LLC");

  // Dynamic branding (spec D) — the operating entity for this record. When no
  // branding is resolved we fall back to the neutral ERP name, never a hardcoded
  // company. `brandLines` are pre-filtered by the caller (only real values).
  const brandEntity = escapeHtml((config.brandEntityName || config.footerAccountName || "ACCOUNTS.DGT.LLC").toString());
  const brandLines = (config.brandLines || []).map((s) => (s == null ? "" : String(s).trim())).filter(Boolean);
  const logoUrl = (config.logoUrl || "").toString().trim();
  const photoUrl = (config.photoUrl || "").toString().trim();
  const safeImg = (u: string) => (/^https?:\/\//i.test(u) || u.startsWith("data:") || u.startsWith("/") ? escapeHtml(u) : "");

  const metaCells = (config.meta || []).slice(0, 4)
    .map((m) => `<div><span class="overview-meta-label">${escapeHtml(m.label)}</span><div class="overview-meta-val">${v(m.value)}</div></div>`)
    .join("");

  const toneClass: Record<string, string> = { open: "kpi-open", current: "kpi-current", debit: "kpi-debit", credit: "kpi-credit", neutral: "kpi-current" };
  const kpiCells = (config.kpis || [])
    .map((k) => `<div class="kpi"><span class="kpi-label">${escapeHtml(k.label)}</span><div class="kpi-val ${toneClass[k.tone || "neutral"]}">${escapeHtml(k.value)}</div></div>`)
    .join("");
  const kpiBlock = kpiCells ? `<div class="overview-kpis">${kpiCells}</div>` : "";

  // ---- numbered section cards (2-up unless fullWidth) ----------------------
  const renderCard = (sec: MProfileSection, i: number) => {
    const rows = sec.rows
      .map((r) => `<tr><td class="label">${escapeHtml(r.label)}</td><td class="value">${v(r.value)}</td></tr>`)
      .join("");
    return `<div class="section-card${sec.fullWidth ? " section-card--full" : ""}${sec.pageBreakBefore ? " section-card--break" : ""}">
      <div class="section-header"><span class="section-badge">${i + 1}</span> ${escapeHtml(sec.title)}</div>
      <table class="info-table">${rows}</table>
    </div>`;
  };

  // Build a flow of rows: consecutive non-fullWidth cards pair up into .grid-2,
  // fullWidth cards stand alone.
  let sectionFlow = "";
  let idx = 0;
  const secs = config.sections || [];
  for (let i = 0; i < secs.length; i++) {
    const sec = secs[i];
    if (sec.fullWidth) {
      sectionFlow += renderCard(sec, idx++);
      continue;
    }
    const next = secs[i + 1];
    if (next && !next.fullWidth && !next.pageBreakBefore) {
      sectionFlow += `<div class="grid-2">${renderCard(sec, idx++)}${renderCard(next, idx++)}</div>`;
      i++;
    } else {
      sectionFlow += `<div class="grid-2">${renderCard(sec, idx++)}</div>`;
    }
  }

  // ---- compact permissions summary ---------------------------------------
  let permissionsBlock = "";
  if (config.permissions) {
    const { summary, templateLabel, grantedLabel } = config.permissions;
    const groups = summary.groups
      .map(
        (g) => `<div class="perm-group">
          <div class="perm-group-title">${escapeHtml(g.title)}</div>
          <ul class="perm-list">
            ${g.items
              .map(
                (it) =>
                  `<li class="${it.enabled ? "on" : "off"}"><span class="perm-mark">${it.enabled ? "✓" : "×"}</span>${escapeHtml(it.label)}</li>`,
              )
              .join("")}
          </ul>
        </div>`,
      )
      .join("");
    permissionsBlock = `<div class="section-card section-card--full perm-section">
      <div class="section-header"><span class="section-badge">${idx + 1}</span> ${escapeHtml(config.permissions.title)}
        <span class="perm-count">${escapeHtml(templateLabel || "Template")}: ${escapeHtml(summary.template)} · ${summary.grantedCount}/${summary.totalCount} ${escapeHtml(grantedLabel || "granted")}</span>
      </div>
      <div class="perm-grid">${groups}</div>
    </div>`;
    idx++;
  }

  // ---- related list/table sections (Ledgers, Contracts, Banks) ----------
  let relatedTablesBlock = "";
  for (const tbl of config.relatedTables || []) {
    if (!tbl.rows || tbl.rows.length === 0) continue;
    const head = tbl.columns.map((c) => `<th>${escapeHtml(c)}</th>`).join("");
    const body = tbl.rows
      .map(
        (r) =>
          `<tr>${tbl.columns
            .map((_, ci) => `<td>${v(r[ci] == null ? "" : String(r[ci]))}</td>`)
            .join("")}</tr>`,
      )
      .join("");
    relatedTablesBlock += `<div class="section-card section-card--full related-card">
      <div class="section-header"><span class="section-badge">${idx + 1}</span> ${escapeHtml(tbl.title)}</div>
      <table class="related-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
    </div>`;
    idx++;
  }

  // ---- remarks + approval ------------------------------------------------
  const remarksTitle = escapeHtml(config.remarksTitle || tt("acct.remarks", "Remarks / Notes"));
  const remarksBody = escapeHtml(
    config.remarksBody || tt("acct.remarks_body", "This is the official master profile document generated by the ERP."),
  );

  const a = config.approval;
  const approvalBlock = a
    ? `<div class="approval-box">
        <div class="approval-title">${escapeHtml(a.statusLabel || tt("acct.approval", "Verified / Authorized By"))}</div>
        <table class="approval-table">
          <tr><td>${escapeHtml(a.statusLabel || tt("acct.status", "Status"))}</td><td>${v(a.statusValue || tt("acct.verified", "Verified"))}</td></tr>
          <tr><td>${escapeHtml(a.approvedByLabel || tt("acct.approved_by", "Approved / Authorized By"))}</td><td>${v(a.approvedByValue)}</td></tr>
          <tr><td>${escapeHtml(a.authorityLabel || tt("acct.approved_authority", "Approved Authority"))}</td><td>${v(a.authorityValue)}</td></tr>
          <tr><td>${escapeHtml(a.companyLabel || tt("acct.company", "Company"))}</td><td>${v(a.companyValue)}</td></tr>
        </table>
      </div>`
    : `<div class="sig-box">
        <div class="sig-line"></div>
        <div class="sig-name">${tt("acct.authorized_signature", "Authorized Signature")}</div>
        <div class="sig-role">${tt("acct.administration", "FMS Administration")}</div>
      </div>`;

  const footerBlock = `<div class="footer-signatures">
      <div class="notes-box">
        <strong>${remarksTitle}</strong>
        <span>${remarksBody}</span>
      </div>
      ${approvalBlock}
    </div>`;

  const reportId = `${escapeHtml(config.reportIdPrefix || "REC")}-${v(config.reportIdValue)}-${escapeHtml(stampDate.replace(/[ ,]/g, ""))}`;

  const html = `<!doctype html>
<html lang="${lang}" dir="${isRtl ? "rtl" : "ltr"}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title}</title>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Noto+Naskh+Arabic:wght@400;600;700&family=Noto+Nastaliq+Urdu:wght@400;600;700&display=swap');

      @page {
        size: A4 portrait;
        margin: 10mm 10mm 13mm 10mm;
        @top-left   { content: "${escapeHtml(tt("acct.brand_short", "Digital Dock ERP"))} — ${title}"; font-size: 7pt; color: #64748b; font-weight: 700; }
        @top-right  { content: "${escapeHtml(stampDate)} ${escapeHtml(stampTime)}"; font-size: 7pt; color: #94a3b8; }
        @bottom-left   { content: "${escapeHtml(tt("acct.brand_short", "Digital Dock ERP"))} | ${footerAccount}"; font-size: 7pt; color: #94a3b8; font-weight: 700; }
        @bottom-center { content: "${escapeHtml(reportId)}"; font-size: 6.5pt; color: #cbd5e1; }
        @bottom-right  { content: "${escapeHtml(tt("acct.page", "Page"))} " counter(page) " ${escapeHtml(tt("acct.of", "of"))} " counter(pages); font-size: 7pt; color: #64748b; font-weight: 700; }
      }

      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; }
      body { background: #f1f5f9; color: #1e293b; font-family: 'Inter', 'Noto Naskh Arabic', Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      html[lang="ur"] body { font-family: 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', 'Inter', serif; }
      html[lang="ar"] body, html[lang="fa"] body, html[lang="ps"] body { font-family: 'Noto Naskh Arabic', 'Inter', sans-serif; }

      .wrap { padding: 24px; display: flex; justify-content: center; }
      .page { width: 210mm; padding: 10mm; margin: 0 auto; background: #fff; border: 1px solid #e2e8f0; box-shadow: 0 10px 30px rgba(15,23,42,0.08); border-radius: 10px; box-sizing: border-box; }

      /* ---- on-screen (preview) header/footer, hidden in print (the @page boxes take over) ---- */
      .screen-head, .screen-foot { color: #64748b; font-size: 8px; font-weight: 700; display: flex; justify-content: space-between; padding: 0 2px 6px; }
      .screen-foot { padding: 6px 2px 0; border-top: 1px solid #f1f5f9; margin-top: 8px; }

      .header-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
      .header-table td { border: none; padding: 0; vertical-align: middle; }
      .logo-title { display: flex; align-items: center; gap: 9px; }
      .logo-icon { width: 32px; height: 32px; background: #1e3a8a; border-radius: 6px; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 16px; }
      .logo-img { width: 38px; height: 38px; object-fit: contain; border-radius: 6px; border: 1px solid #e2e8f0; background: #fff; flex: 0 0 auto; }
      .logo-text { font-size: 13px; font-weight: 900; color: #0f172a; line-height: 1.1; }
      .logo-subtext { font-size: 7.5px; color: #64748b; font-weight: 600; line-height: 1.3; }
      .overview-photo { width: 46px; height: 46px; object-fit: cover; border-radius: 8px; border: 2px solid rgba(255,255,255,0.25); flex: 0 0 auto; }
      .related-table { width: 100%; border-collapse: collapse; }
      .related-table th { background: #eef2f7; color: #334155; font-size: 7.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.3px; padding: 4px 8px; text-align: start; border-bottom: 1px solid #dbe2ea; }
      .related-table td { padding: 4px 8px; font-size: 8.5px; color: #1e293b; border-bottom: 1px solid #f1f5f9; vertical-align: top; word-break: break-word; }
      .related-table tr { break-inside: avoid; page-break-inside: avoid; }
      .related-card { break-inside: auto; page-break-inside: auto; }
      .report-title { font-size: 15px; font-weight: 900; color: #1e3a8a; margin: 0 0 3px 0; text-align: center; text-transform: uppercase; letter-spacing: 0.4px; }
      .subtitle-pill { font-size: 7.5px; font-weight: 800; border: 1px solid #1e3a8a; color: #1e3a8a; border-radius: 999px; padding: 2px 9px; display: inline-block; }
      .meta-box { font-size: 8px; color: #334155; font-weight: 700; line-height: 1.45; }
      .meta-label { color: #64748b; font-weight: 500; }

      .overview-banner { background: #0f172a; color: #fff; border-radius: 7px; padding: 12px 16px; margin-bottom: 12px; break-inside: avoid; page-break-inside: avoid; }
      .overview-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .overview-title { font-size: 9px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; }
      .overview-name { font-size: 17px; font-weight: 900; color: #fff; margin-top: 2px; word-break: break-word; }
      .overview-status { font-size: 8px; font-weight: 800; border: 1px solid rgba(16,185,129,0.35); background: rgba(16,185,129,0.15); color: #34d399; border-radius: 4px; padding: 3px 8px; text-transform: uppercase; white-space: nowrap; }
      .overview-meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 9px; margin-top: 11px; border-top: 1px solid #334155; padding-top: 10px; }
      .overview-meta-label { font-size: 7.5px; font-weight: 700; color: #94a3b8; text-transform: uppercase; }
      .overview-meta-val { font-size: 10px; font-weight: 800; color: #e2e8f0; margin-top: 2px; word-break: break-word; }
      .overview-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 9px; margin-top: 10px; }
      .kpi { background: rgba(255,255,255,0.04); border-radius: 6px; padding: 7px 9px; }
      .kpi-label { font-size: 7.5px; font-weight: 700; color: #94a3b8; text-transform: uppercase; }
      .kpi-val { font-size: 13px; font-weight: 900; margin-top: 2px; word-break: break-word; }
      .kpi-open { color: #93c5fd; } .kpi-current { color: #fff; } .kpi-debit { color: #fca5a5; } .kpi-credit { color: #6ee7b7; }

      .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; align-items: start; break-inside: avoid; page-break-inside: avoid; }
      .grid-2:has(.section-card--full) { display: block; }

      .section-card { background: #fff; border: 1px solid #dbe2ea; border-radius: 7px; margin-bottom: 8px; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
      .section-card--full { grid-column: 1 / -1; }
      .section-card--break { break-before: page; page-break-before: always; }
      .section-header { background: #1e3a8a; color: #fff; padding: 5px 10px; font-size: 9px; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; display: flex; align-items: center; gap: 6px; }
      .section-badge { background: #fff; color: #1e3a8a; width: 14px; height: 14px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 7.5px; font-weight: 900; flex: 0 0 auto; }
      .perm-count { margin-inline-start: auto; font-size: 7px; font-weight: 700; color: #cbd5e1; text-transform: none; letter-spacing: 0; }

      .info-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
      .info-table tr { break-inside: avoid; page-break-inside: avoid; }
      .info-table td { padding: 4px 8px; font-size: 9px; border-bottom: 1px solid #f1f5f9; vertical-align: top; line-height: 1.35; }
      .info-table tr:last-child td { border-bottom: none; }
      .info-table td.label { color: #64748b; font-weight: 600; width: 44%; }
      .info-table td.value { font-weight: 700; color: #1e293b; text-align: end; word-break: break-word; overflow-wrap: anywhere; }
      html[dir="rtl"] .info-table td.value { text-align: start; }

      /* the permissions section may legitimately be taller than one page — let it
         flow; keep each group intact. */
      .perm-section { break-inside: auto; page-break-inside: auto; }
      .perm-grid { columns: 3; column-gap: 12px; padding: 8px 10px; }
      .perm-group { break-inside: avoid; page-break-inside: avoid; margin-bottom: 6px; -webkit-column-break-inside: avoid; display: inline-block; width: 100%; }
      .perm-group-title { font-size: 7.5px; font-weight: 800; color: #1e3a8a; text-transform: uppercase; letter-spacing: 0.3px; border-bottom: 1px solid #e2e8f0; padding-bottom: 2px; margin-bottom: 3px; }
      .perm-list { list-style: none; margin: 0; padding: 0; }
      .perm-list li { font-size: 8px; line-height: 1.5; color: #334155; display: flex; align-items: flex-start; gap: 4px; break-inside: avoid; }
      .perm-list li.off { color: #94a3b8; }
      .perm-mark { font-weight: 900; width: 8px; flex: 0 0 auto; text-align: center; }
      .perm-list li.on .perm-mark { color: #059669; }
      .perm-list li.off .perm-mark { color: #cbd5e1; }

      .footer-signatures { display: flex; justify-content: space-between; align-items: stretch; margin-top: 12px; padding-top: 10px; border-top: 1px solid #e2e8f0; gap: 16px; break-inside: avoid; page-break-inside: avoid; }
      .notes-box { width: 52%; font-size: 8px; color: #64748b; line-height: 1.4; }
      .notes-box strong { color: #0f172a; font-size: 8.5px; display: block; margin-bottom: 2px; }
      .approval-box { width: 44%; border: 1px solid #dbe2ea; border-radius: 6px; overflow: hidden; break-inside: avoid; }
      .approval-title { background: #1e3a8a; color: #fff; font-size: 8px; font-weight: 800; text-transform: uppercase; padding: 4px 8px; letter-spacing: 0.3px; }
      .approval-table { width: 100%; border-collapse: collapse; }
      .approval-table td { padding: 3px 8px; font-size: 8px; border-bottom: 1px solid #f1f5f9; }
      .approval-table td:first-child { color: #64748b; font-weight: 600; width: 48%; }
      .approval-table td:last-child { font-weight: 700; color: #1e293b; text-align: end; }
      .approval-table tr:last-child td { border-bottom: none; }
      .sig-box { width: 32%; text-align: center; font-size: 8px; align-self: flex-end; }
      .sig-line { border-bottom: 1px solid #94a3b8; margin-bottom: 4px; height: 20px; }
      .sig-name { font-size: 8px; font-weight: 700; color: #64748b; }
      .sig-role { font-size: 7px; color: #94a3b8; font-weight: 500; }

      html[dir="rtl"] .logo-title { flex-direction: row-reverse; }

      @media screen { .screen-only { display: block; } }
      @media print {
        body { background: #fff; }
        .wrap { padding: 0; }
        .page { border: none; box-shadow: none; border-radius: 0; padding: 0; width: 100%; }
        .screen-head, .screen-foot { display: none; }
        .section-card:not(.perm-section), .grid-2, .overview-banner, .footer-signatures, .perm-group, .approval-box, .info-table tr { break-inside: avoid !important; page-break-inside: avoid !important; }
        .perm-section { break-inside: auto !important; page-break-inside: auto !important; }
        .section-card--break { break-before: page !important; page-break-before: always !important; }
      }
    </style>
  </head>
  <body>
    <div class="wrap">
      <div class="page">
        <div class="screen-head"><span>${escapeHtml(tt("acct.brand_short", "Digital Dock ERP"))} — ${title}</span><span>${escapeHtml(stampDate)} ${escapeHtml(stampTime)}</span></div>

        <table class="header-table">
          <tr>
            <td style="width: 34%;">
              <div class="logo-title">
                ${safeImg(logoUrl) ? `<img class="logo-img" src="${safeImg(logoUrl)}" alt="" />` : `<div class="logo-icon">🏢</div>`}
                <div>
                  <div class="logo-text">${brandEntity}</div>
                  ${brandLines.length
                    ? brandLines.map((l) => `<div class="logo-subtext">${escapeHtml(l)}</div>`).join("")
                    : `<div class="logo-subtext">${escapeHtml(tt("acct.brand_short", "Digital Dock ERP"))} / FMS</div>`}
                </div>
              </div>
            </td>
            <td style="width: 32%; text-align: center;">
              <h1 class="report-title">${title}</h1>
              <div class="subtitle-pill">${subtitle}</div>
            </td>
            <td style="width: 34%; text-align: ${isRtl ? "left" : "right"};">
              <div class="meta-box">
                <div><span class="meta-label">${tt("acct.as_on", "Date / As On")} :</span> ${escapeHtml(stampDate)}</div>
                <div><span class="meta-label">${tt("acct.time", "Time")} :</span> ${escapeHtml(stampTime)}</div>
                <div><span class="meta-label">${tt("acct.created_by", "Created By")} :</span> ${v(config.createdBy)}</div>
                <div><span class="meta-label">${tt("acct.report_type", "Report Type")} :</span> ${reportType}</div>
              </div>
            </td>
          </tr>
        </table>

        <div class="overview-banner">
          <div class="overview-top">
            <div style="display:flex; align-items:flex-start; gap:12px;">
              ${safeImg(photoUrl) ? `<img class="overview-photo" src="${safeImg(photoUrl)}" alt="" />` : ""}
              <div>
                <div class="overview-title">${escapeHtml(config.overviewLabel || title)}</div>
                <div class="overview-name">${v(config.name || subtitle || "-")}</div>
              </div>
            </div>
            ${config.status ? `<span class="overview-status">${v(config.status)}</span>` : ""}
          </div>
          <div class="overview-meta-grid">${metaCells}</div>
          ${kpiBlock}
        </div>

        ${sectionFlow}
        ${relatedTablesBlock}
        ${permissionsBlock}
        ${footerBlock}

        <div class="screen-foot"><span>${escapeHtml(tt("acct.brand_short", "Digital Dock ERP"))} | ${footerAccount}</span><span>${escapeHtml(reportId)}</span></div>
      </div>
    </div>
    <script>
      window.__ERP_A4_AUTOPRINT__ = ${config.autoPrint ? "true" : "false"};
      window.addEventListener('load', () => { if (window.__ERP_A4_AUTOPRINT__) { setTimeout(() => window.print(), 150); } }, { once: true });
    </script>
  </body>
</html>`;

  return html;
}

export function openMasterProfileReportWindow(config: MasterProfileConfig) {
  if (typeof window === "undefined") return;
  printStore.openPrint(buildMasterProfileReportHtml(config), config.title);
}

/**
 * Customer Account Profile layout (the owner's sample). Same engine as every master profile: same escaping, same A4 @page
 * rules, same RTL switch, same print store. Values are real data or "-"; nothing is ever filled from a sample.
 */
function buildProfileCardHtml(config: MasterProfileConfig, pc: ProfileCardConfig): string {
  const lang = (config.lang || "en") as SupportedLanguage;
  const isRtl = ["ur", "ar", "fa", "ps"].includes(lang);
  const DASH = "-";
  const v = (value: string | null | undefined) => {
    const s = value === null || value === undefined ? "" : String(value);
    return s.trim() ? `<bdi>${escapeHtml(s.trim())}</bdi>` : DASH;
  };
  const safeImg = (u: string) => (/^https?:\/\//i.test(u) || u.startsWith("data:") || u.startsWith("/") ? escapeHtml(u) : "");
  const logo = (pc.logoUrl || "").toString().trim();
  const photo = (pc.photoUrl || "").toString().trim();
  const qrSvg = pc.qrValue ? documentQrSlot(120) : "";
  const holder = (pc.holderName || "").trim();
  const initials = holder && holder !== DASH
    ? holder.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0]).join("").toUpperCase()
    : "";
  const reportId = `${escapeHtml(config.reportIdPrefix || "ACCT")}-${v(config.reportIdValue)}`;
  const stampDate = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  const kv = (fields: ProfileCardField[]) =>
    `<table class="pc-kv">${fields
      .map((f) => `<tr><td class="pc-k">${escapeHtml(f.label)}</td><td class="pc-v">${v(f.value)}</td></tr>`)
      .join("")}</table>`;
  const on = (part: (typeof PROFILE_PARTS)[number]) => !(pc.hidden || []).includes(part);
  /** two columns side by side, read down the first and then the second */
  const two = (fields: ProfileCardField[], last = "") => { const n = fields.length + (last ? 1 : 0), half = Math.ceil(n / 2); return `<div class="pc-two">${kv(fields.slice(0, half))}<table class="pc-kv">${fields.slice(half).map((f) => `<tr><td class="pc-k">${escapeHtml(f.label)}</td><td class="pc-v">${v(f.value)}</td></tr>`).join("")}${last}</table></div>`; };
  const bar = (title: string, icon: string) => `<div class="pc-card-h"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg><span>${escapeHtml(title)}</span></div>`;

  const pill = (text: string | null, active: boolean) =>
    text ? `<span class="pc-pill ${active ? "pc-pill-on" : "pc-pill-off"}">${escapeHtml(text)}</span>` : v(null);

  const statusRow = `<tr><td class="pc-k">${escapeHtml(pc.branchStatus.label)}</td><td class="pc-v">${pill(pc.branchStatus.value, pc.branchStatus.active)}</td></tr>`;

  const bankRows = pc.banks.rows.length
    ? pc.banks.rows
        .map(
          (b) => `<tr>
            <td>${escapeHtml(b.no)}</td>
            <td>${v(b.name)}</td>
            <td class="pc-num">${v(b.iban)}</td>
            <td>${v(b.currency)}</td>
            <td>${v(b.branch)}</td>
            <td>${v(b.accountType)}</td>
            <td>${pill(b.status, b.active)}</td>
          </tr>`,
        )
        .join("")
    : `<tr><td colspan="${pc.banks.columns.length}" class="pc-none">${DASH}</td></tr>`;

  const remarks = pc.remarks.length
    ? pc.remarks.map((r) => `<li><bdi>${escapeHtml(r)}</bdi></li>`).join("")
    : `<li class="pc-none">${DASH}</li>`;

  const companyLines = pc.companyLines
    .map((s) => (s == null ? "" : String(s).trim()))
    .filter(Boolean)
    .map((s) => `<div><bdi>${escapeHtml(s)}</bdi></div>`)
    .join("") || `<div>${DASH}</div>`;

  // the first list is where the account is used, the second its documents
  const listTable = (tbl: ProfileCardTable, icon: string) => `<div class="pc-banksec">${bar(tbl.title, icon)}<table class="pc-banks"><thead><tr>${tbl.columns.map((c, i) => `<th${i === 0 ? ' class="pc-no"' : ""}>${escapeHtml(c)}</th>`).join("")}</tr></thead><tbody>${
    tbl.rows.length ? tbl.rows.map((row) => `<tr>${row.map((cell) => `<td>${v(cell)}</td>`).join("")}</tr>`).join("") : `<tr><td colspan="${tbl.columns.length}" class="pc-none">${DASH}</td></tr>`}</tbody></table></div>`;
  const usage = pc.extraTables?.[0], documents = pc.extraTables?.[1];
  const has = (value: unknown) => Boolean(String(value ?? "").trim());
  const checks: [string, ProfileCardField[]][] = [[pc.sectionTitles.account, [...pc.account, { label: pc.branchStatus.label, value: pc.branchStatus.value }]], [pc.sectionTitles.customer, pc.personal], [pc.sectionTitles.contact, pc.contact], [pc.sectionTitles.business, [...pc.branch, ...pc.business]], [pc.sectionTitles.banks, pc.banks.columns.slice(1, 5).map((label, i) => ({ label, value: pc.banks.rows.map((b) => [b.name, b.iban, b.currency, b.branch][i]).find(has) ?? null }))]];
  const fields = `<aside class="pc-fields">${checks.map(([title, list]) => `<div><h4>${escapeHtml(title)}</h4>${list.map((f) => `<p><i>${has(f.value) ? "✓" : ""}</i>${escapeHtml(f.label)}</p>`).join("")}</div>`).join("")}</aside>`;

  const signatures = pc.signatures
    .map(
      (label) => `<div class="pc-sig">
        <div class="pc-sig-label">${escapeHtml(label)}</div>
        <div class="pc-sig-line"></div>
        <div class="pc-sig-hint">${escapeHtml(pc.signatureHint)}</div>
      </div>`,
    )
    .join("");

  return `<!doctype html>
<html lang="${lang}" dir="${isRtl ? "rtl" : "ltr"}">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(pc.title)}</title>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&family=Noto+Naskh+Arabic:wght@400;600;700&family=Noto+Nastaliq+Urdu:wght@400;600;700&display=swap');
      @page {
        size: A4 portrait;
        margin: 6mm 8mm 9mm;
        @bottom-left  { content: "${escapeHtml(pc.footerReport)}"; font-size: 6.5pt; color: #64748b; }
        @bottom-right { content: counter(page) " / " counter(pages); font-size: 6.5pt; color: #64748b; }
      }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; }
      body { background: #eef2f7; color: #0f172a; font-family: 'Inter', 'Noto Naskh Arabic', Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      html[lang="ur"] body { font-family: 'Noto Nastaliq Urdu', 'Noto Naskh Arabic', 'Inter', serif; }
      html[lang="ar"] body, html[lang="fa"] body, html[lang="ps"] body { font-family: 'Noto Naskh Arabic', 'Inter', sans-serif; }
      .pc-page { width: 210mm; min-height: 297mm; margin: 0 auto; padding: 8mm 9mm 10mm; background: #fff; display: flex; flex-direction: column; gap: 6px; }
      @media print { body { background: #fff; } .pc-page { width: auto; min-height: 0; margin: 0; padding: 0; } }
      .pc-card, .pc-holder, .pc-sign, .pc-bottom, .pc-cust, .pc-banksec { break-inside: avoid; page-break-inside: avoid; }
      .pc-page { font-size: ${(9.6 * (pc.zoom || 1)).toFixed(2)}px; line-height: 1.4; }
      @media print { .pc-page { font-size: ${((on("fields") ? 8.7 : 9.2) * (pc.zoom || 1)).toFixed(2)}px; line-height: 1.36; gap: 5px; } }
      /* header */
      .pc-head { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding-bottom: 7px; border-bottom: 2px solid #8fd6ae; }
      .pc-logo { display: flex; align-items: center; gap: 13px; min-width: 0; }
      .pc-logo-img { height: 62px; max-width: 130px; object-fit: contain; }
      .pc-logo-name { font-size: 2em; line-height: 1.25; font-weight: 800; color: #0b1f3f; }
      .pc-tagline { font-size: 1.12em; font-weight: 600; color: #22324d; }
      .pc-contact { padding-inline-start: 13px; border-inline-start: 1.5px solid #0b2d5b; font-size: 1.05em; font-weight: 600; max-width: 38%; }
      .pc-band { display: flex; align-items: center; gap: 9px; }
      .pc-band b { padding: 7px 13px; border-radius: 7px; background: #0b2447; color: #fff; font-size: 1.35em; font-weight: 800; }
      .pc-band h1 { flex: 1; margin: 0; padding: 6px 12px; border-radius: 7px; background: #a9eac4; color: #0b1f3f; font-size: 1.7em; font-weight: 800; text-align: center; }
      .pc-idbox { min-width: 160px; padding: 5px 10px; border: 1px solid #0b2447; border-radius: 7px; }
      .pc-idbox p { display: flex; justify-content: space-between; gap: 10px; margin: 0; } .pc-idbox span { font-weight: 600; }
      /* body */
      .pc-body { display: grid; gap: 7px; align-items: start; }
      .pc-body.pc-with-fields { grid-template-columns: 0.27fr minmax(0, 1fr); }
      .pc-main { display: grid; gap: 7px; min-width: 0; }
      .pc-top { display: grid; grid-template-columns: 0.2fr minmax(0, 0.8fr); gap: 7px; align-items: stretch; } .pc-top.pc-nophoto { grid-template-columns: minmax(0, 1fr); }
      .pc-side { display: flex; flex-direction: column; gap: 6px; } .pc-cards { display: grid; gap: 7px; align-content: start; min-width: 0; }
      .pc-photo { flex: 1 1 auto; min-height: 118px; border: 1.2px solid #0b2447; border-radius: 9px; background: #edf1f7; overflow: hidden; display: flex; align-items: center; justify-content: center; }
      .pc-photo img { width: 100%; height: 100%; object-fit: cover; } .pc-initials { font-size: 3.4em; font-weight: 800; color: #8d9db8; }
      .pc-holder { padding: 9px 7px 8px; border-radius: 9px; background: #0b2447; color: #fff; text-align: center; }
      .pc-holder-name { font-size: 1.2em; line-height: 1.35; font-weight: 800; overflow-wrap: anywhere; } .pc-holder-id { margin-top: 2px; color: #d5e2f5; overflow-wrap: anywhere; }
      .pc-qr { width: 82px; margin: 7px auto 0; padding: 3px; border-radius: 4px; background: #fff; } .pc-qr svg { display: block; width: 100%; height: auto; } .pc-qr-cap { margin-top: 4px; font-weight: 600; }
      .pc-card, .pc-banksec { border: 1px solid #0b2447; border-radius: 8px; background: #fff; overflow: hidden; }
      .pc-card-h { display: flex; align-items: center; gap: 8px; padding: 4px 10px; background: #0b2447; color: #fff; font-size: 1.22em; font-weight: 700; } .pc-card-h svg { flex: none; }
      .pc-two { display: grid; grid-template-columns: 1fr 1fr; } .pc-two > * + * { border-inline-start: 1px solid #a9b8cd; }
      .pc-kv { width: 100%; border-collapse: collapse; align-self: start; } .pc-kv td { padding: 3.4px 9px; border-bottom: 1px solid #dbe3ee; vertical-align: top; overflow-wrap: anywhere; }
      .pc-k { width: 44%; color: #22324d; font-weight: 600; } .pc-v { color: #0b1220; } .pc-v::before { content: ": "; }
      .pc-sub-h { margin: 5px 7px 2px; padding: 3px 9px; border-radius: 5px; background: #a9eac4; color: #0b1f3f; font-weight: 700; font-size: 1.1em; }
      .pc-pill { display: inline-block; padding: 1px 13px; border-radius: 99px; font-weight: 700; } .pc-pill-on { background: #a9eac4; color: #0b3b22; } .pc-pill-off { background: #e2e8f0; color: #334155; }
      .pc-banks { width: 100%; border-collapse: collapse; } .pc-banks th { padding: 3.5px 7px; background: #a9eac4; color: #0b1f3f; font-weight: 700; text-align: start; } .pc-banks td { padding: 3.4px 7px; border-top: 1px solid #dbe3ee; vertical-align: top; overflow-wrap: anywhere; } .pc-banks :is(th, td) + :is(th, td) { border-inline-start: 1px solid #dbe3ee; }
      .pc-no { width: 28px; } .pc-num { direction: ltr; text-align: start; font-variant-numeric: tabular-nums; } .pc-none { color: #55637a; }
      .pc-low { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 7px; align-items: start; } .pc-low.pc-single { grid-template-columns: minmax(0, 1fr); }
      .pc-bullets { margin: 0; padding: 6px 12px; list-style: none; } .pc-bullets li { padding: 2px 0; border-bottom: 1px solid #dbe3ee; } .pc-bullets li::before { content: "• "; color: #0b2447; font-weight: 800; }
      .pc-fields { display: grid; gap: 5px; padding: 5px; border: 1px solid #0b2447; border-radius: 8px; font-size: 0.9em; } .pc-fields h4 { margin: 0 0 3px; padding: 3px 8px; border-radius: 6px; background: #0b2447; color: #fff; font-size: 1.1em; } .pc-fields p { display: flex; gap: 5px; margin: 0; padding: 1px 3px; } .pc-fields i { flex: none; width: 1.15em; height: 1.15em; border: 1px solid #22324d; border-radius: 2px; font-style: normal; font-weight: 800; line-height: 1; text-align: center; color: #0b6b3a; }
      /* with the check list at the side the whole form still stands on one A4 page */
      .pc-with-fields .pc-kv td, .pc-with-fields .pc-banks :is(th, td) { padding-block: 2px; line-height: 1.3; } .pc-with-fields .pc-bullets { padding-block: 3px; } .pc-with-fields .pc-fields { gap: 4px; } .pc-with-fields .pc-fields p { padding-block: 0; }
      /* signatures + footer */
      .pc-sign-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 11px; margin-top: 3px; break-inside: avoid; } .pc-sig { padding: 6px 14px 5px; border: 1px solid #0b2447; border-radius: 8px; text-align: center; } .pc-sig-label { font-weight: 700; font-size: 1.15em; } .pc-sig-line { height: 30px; margin-bottom: 3px; border-bottom: 1px solid #22324d; } .pc-sig-hint { font-style: italic; }
      .pc-foot { margin-top: auto; padding: 7px 12px; background: #0b2447; color: #fff; display: flex; justify-content: space-between; gap: 12px; font-weight: 600; } .pc-foot-tag { font-style: italic; }
    </style>
  </head>
  <body>
    <div class="pc-page" data-report-id="${reportId}" data-stamp="${escapeHtml(stampDate)}">
      <div class="pc-head letterhead">
        <div class="pc-logo">
          ${logo ? `<img class="pc-logo-img" src="${safeImg(logo)}" alt="" />` : ""}
          <div><div class="pc-logo-name brand-name">${v(pc.brandEntityName)}</div><div class="pc-tagline">${escapeHtml(pc.tagline)}</div></div>
        </div>
        <div class="pc-contact">${companyLines}</div>
      </div>
      <div class="pc-band"><b>${escapeHtml(pc.brand)}</b><h1 class="report-title-text">${escapeHtml(pc.title)}</h1>
        <div class="pc-idbox"><p><span>${escapeHtml(pc.boxLabels.id)}</span>${v(config.reportIdValue)}</p><p><span>${escapeHtml(pc.boxLabels.date)}</span><bdi>${escapeHtml(stampDate)}</bdi></p>${pc.printedBy ? `<p><span>${escapeHtml(pc.boxLabels.by)}</span>${v(pc.printedBy)}</p>` : ""}</div></div>
      <div class="pc-body${on("fields") ? " pc-with-fields" : ""}">${on("fields") ? fields : ""}<div class="pc-main">
        <div class="pc-top${on("photo") ? "" : " pc-nophoto"}">
          ${on("photo") ? `<div class="pc-side"><div class="pc-photo">${photo ? `<img src="${safeImg(photo)}" alt="" />` : `<span class="pc-initials">${escapeHtml(initials || DASH)}</span>`}</div>
            <div class="pc-holder"><div class="pc-holder-name">${v(pc.holderName)}</div>${has(pc.holderId) ? `<div class="pc-holder-id">${escapeHtml(pc.holderIdLabel)}: ${v(pc.holderId)}</div>` : ""}${qrSvg ? `<div class="pc-qr">${qrSvg}</div><div class="pc-qr-cap">${escapeHtml(pc.qrCaption || "")}</div>` : ""}</div></div>` : ""}
          <div class="pc-cards">
            ${on("account") ? `<div class="pc-card">${bar(pc.sectionTitles.account, '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8"/>')}${two(pc.account, statusRow)}</div>` : ""}
            ${on("customer") ? `<div class="pc-card pc-cust">${bar(pc.sectionTitles.customer, '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>')}<div class="pc-two">${kv(pc.personal)}<div><div class="pc-sub-h">${escapeHtml(pc.sectionTitles.contact)}</div>${kv(pc.contact)}</div></div></div>` : ""}
          </div>
        </div>
        ${on("company") ? `<div class="pc-card">${bar(pc.sectionTitles.business, '<path d="M4 21V5l8-3v19M12 9h8v12M7 8v.1M7 12v.1M7 16v.1M16 13v.1M16 17v.1M2 21h20"/>')}${two([...pc.branch, ...pc.business])}</div>` : ""}
        ${on("banks") ? `<div class="pc-banksec">${bar(pc.sectionTitles.banks, '<path d="M3 10l9-6 9 6zM5 10v8M10 10v8M14 10v8M19 10v8M3 21h18"/>')}<table class="pc-banks"><thead><tr>${pc.banks.columns.map((c, i) => `<th${i === 0 ? ' class="pc-no"' : ""}>${escapeHtml(c)}</th>`).join("")}</tr></thead><tbody>${bankRows}</tbody></table></div>` : ""}
        <div class="pc-low${usage && on("usage") ? "" : " pc-single"}">
          ${usage && on("usage") ? listTable(usage, '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>') : ""}
          <div class="pc-cards">${documents && on("documents") ? listTable(documents, '<path d="M6 2h9l4 4v16H6zM9 11h7M9 15h7"/>') : ""}
            ${on("remarks") ? `<div class="pc-card">${bar(pc.remarksTitle, '<path d="M4 20l1-5L16 4l4 4L9 19z"/>')}<ul class="pc-bullets">${remarks}</ul></div>` : ""}</div>
        </div>
      </div></div>
      ${on("sign") ? `<div class="pc-sign-row">${signatures}</div>` : ""}
      <div class="pc-foot"><span>${v(pc.brandEntityName)} | ${escapeHtml(pc.footerReport)}</span><span class="pc-foot-tag">${escapeHtml(pc.trust)}</span></div>
    </div>
  </body>
</html>`;
}
