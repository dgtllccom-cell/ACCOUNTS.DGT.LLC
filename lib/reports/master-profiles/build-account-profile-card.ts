/**
 * Customer Account Profile — the sample layout (DGT header, account holder card, Account Information,
 * Branch & Company Details, Customer Details, Bank Accounts, Business Activities, Remarks, signatures, footer).
 *
 * Rendered by the SAME master-profile engine as every other profile (lib/reports/open-master-profile-report-window.ts,
 * `profileCard` layout) and shown in the Account View with the same HTML, so the screen and the print cannot drift.
 *
 * Data rule: every value is a REAL field of the account (accounts general report row + account master + linked customer /
 * company / bank). A field the ERP does not hold renders as "-" — nothing is invented, no sample value is ever used.
 */

import type { MasterProfileConfig, ProfileCardConfig, ProfileCardField, ProfileCardBank } from "@/lib/reports/open-master-profile-report-window";
import type { DocumentBranding } from "@/lib/reports/resolve-document-branding";
import { translateOptionLabel } from "@/lib/i18n/option-labels";
import { translateValue } from "@/lib/i18n/table-values";
import { makeT, fmtDate, brandingConfig, type Lang } from "./shared";

export type AccountProfileCardRecord = {
  accountId: string;
  accountCode: string;
  accountName: string;
  /** accounts.account_number (global ERP number, e.g. ACC-000812) */
  globalAccountNumber?: string | null;
  /** derived from the linked party: Customer / Company / Bank / Personal */
  accountType?: string | null;
  /** account category code (P/S, B/C, EX …) — the ERP's account rule */
  accountCategory?: string | null;
  status?: string | null;
  currency?: string | null;
  createdAt?: string | null;
  countryName?: string | null;
  mainBranchName?: string | null;
  mainBranchCode?: string | null;
  branchName?: string | null;
  branchCode?: string | null;
  cityBranchName?: string | null;
  companyName?: string | null;
  companyCode?: string | null;
  createdByName?: string | null;
  /** the linked person / customer master (owner of the account) */
  customerId?: string | null;
  customerNumber?: string | null;
  customerName?: string | null;
  customerFatherName?: string | null;
  customerPhotoUrl?: string | null;
  customerMobile?: string | null;
  customerEmail?: string | null;
  customerAddress?: string | null;
  /** linked bank accounts (enterprise_accounts.linked_banks resolved against the banks master) */
  banks?: Array<{
    name?: string | null;
    accountNumber?: string | null;
    ibanNumber?: string | null;
    branchName?: string | null;
    currency?: string | null;
    status?: string | null;
  }>;
  /** account notes / remarks, one per line (only real notes) */
  remarks?: string[];
  manualNo?: string | null;
  /** the linked company's own registration, when it holds one */
  company?: { tradeLicense?: string | null; issueDate?: string | null; expiryDate?: string | null; type?: string | null; status?: string | null; activity?: string | null; taxNo?: string | null; country?: string | null } | null;
  contactRows?: Array<{ type: string; value: string }>;
  customerType?: string | null;
  documents?: Array<{ type?: string | null; number?: string | null; expiry?: string | null }>;
  /** posted entries of this account by module (GET accounts/[id]?usage=1) */
  usage?: Array<{ key: string; side: string; records: number; last: string | null }>;
  printedBy?: string | null; hidden?: string[]; zoom?: number;
  /** business activities of the linked party, one per item (only real entries) */
  activities?: string[];
};

/** Modules an account is posted from, in the order of the owner's form. */
const USAGE = [["purchase_booking", "acctprof.u_purchase", "Purchase Booking"], ["local_purchase", "acctprof.u_local_purchase", "Local Purchase"], ["sales_booking", "acctprof.u_sales", "Sales Booking"], ["local_sales", "acctprof.u_local_sales", "Local Sales"], ["advance", "acctprof.u_advance", "Advance Payment"], ["remaining", "acctprof.u_remaining", "Remaining / Credit Payment"], ["roznamcha", "acctprof.u_roznamcha", "Cash Roznamcha / Daily Payment"], ["ledger", "acctprof.u_ledger", "Accounts & Ledger (DR / CR)"]] as const;
const ACTIVE_STATUSES = new Set(["active", "approved", "open"]);

export function buildAccountProfileCardConfig(
  r: AccountProfileCardRecord,
  branding: DocumentBranding,
  lang: Lang,
): MasterProfileConfig {
  const tt = makeT(lang);
  const dash = (value: string | null | undefined): string | null => (value && String(value).trim() ? String(value).trim() : null);
  const field = (label: string, value: string | null | undefined): ProfileCardField => ({ label, value: dash(value) });
  const word = (x: string | null | undefined) => { const y = dash(x); return y ? translateValue(lang, translateOptionLabel(lang, y)) : null; };
  const docOf = (type: RegExp) => dash((r.documents ?? []).find((d) => type.test(String(d.type ?? "")) && dash(d.number))?.number);
  const statusText = dash(r.status);
  const active = statusText ? ACTIVE_STATUSES.has(statusText.toLowerCase()) : false;

  const profileCard: ProfileCardConfig = {
    title: tt("acctprof.title", "Customer Account Profile"),
    brand: tt("acctprof.brand", "DAMAAN ERP SYSTEM"),
    tagline: tt("acctprof.tagline", "IMPORT • EXPORT • TRADING • CUSTOMS CLEARING"),
    trust: tt("acctprof.trust", "Trust • Quality • Growth"),
    footerReport: tt("acctprof.footer_report", "Customer Account Profile Report"),
    companyLines: [branding.address, branding.phone, branding.email, branding.website],
    // no logo configured for the entity → the DAMAAN logo (public/images/damaan-logo.png), never an empty header
    logoUrl: branding.logoUrl || "/images/damaan-logo.png",
    // the company's own name only — the branding resolver falls back to the COUNTRY name when no company name is configured,
    // which must never be printed as the company (shows "-" until the entity's branding is set)
    brandEntityName: branding.legalName || (branding.entityName && branding.entityName !== branding.countryName ? branding.entityName : null),
    photoUrl: dash(r.customerPhotoUrl),
    holderName: dash(r.customerName) || dash(r.accountName) || "-",
    holderIdLabel: tt("acctprof.holder_id", "Customer ID"),
    holderId: dash(r.customerNumber),
    // QR = the account's own identifiers as plain text (no verification page exists yet, so no link is encoded)
    qrValue: r.accountCode
      ? [
          `DAMAAN ACCOUNT PROFILE`,
          `Account No: ${r.accountCode}`,
          r.customerNumber ? `Customer ID: ${r.customerNumber}` : null,
          r.companyCode ? `Company Code: ${r.companyCode}` : null,
          r.branchCode ? `Branch Code: ${r.branchCode}` : null,
        ]
          .filter(Boolean)
          .join("\n")
      : null,
    qrCaption: tt("acctprof.qr_caption", "Scan to Verify Account Profile"),
    account: [
      field(tt("acctprof.f_account_no", "Account No."), r.accountCode),
      field(tt("acctprof.f_manual", "Manual Code"), r.manualNo),
      field(tt("acctprof.f_account_rule", "Account Rule"), word(r.accountCategory)),
      field(tt("acctprof.f_country_rule", "Country Account Rule"), null),
      field(tt("acctprof.f_account_type", "Account Type"), word(r.accountType)),
      field(tt("acctprof.f_currency", "Currency"), r.currency),
      field(tt("acctprof.f_country", "Country"), word(r.countryName)),
      field(tt("acctprof.f_main_branch", "Main Branch"), r.mainBranchName),
      field(tt("acctprof.f_main_branch_code", "Main Branch Code"), r.mainBranchCode),
      field(tt("acctprof.f_city_branch", "City Branch"), r.cityBranchName),
      field(tt("acctprof.f_city_branch_code", "City Branch Code"), r.branchCode),
      field(tt("acctprof.f_created_by", "Created By"), r.createdByName),
      field(tt("acctprof.f_created_date", "Created Date"), r.createdAt ? fmtDate(r.createdAt) : null),
    ],
    branch: [
      field(tt("acctprof.f_company", "Company Name"), r.companyName),
      field(tt("acctprof.f_company_code", "Company Code"), r.companyCode),
    ],
    branchStatus: {
      label: tt("acctprof.f_status", "Status"),
      value: statusText ? (active ? tt("acctprof.status_active", "Active") : statusText) : null,
      active,
    },
    personal: [
      field(tt("acctprof.f_customer_type", "Customer Type"), word(r.customerType)),
      field(tt("acctprof.f_full_name", "Full Name"), r.customerName),
      field(tt("acctprof.f_father", "Father's Name"), r.customerFatherName),
      field(tt("acctprof.f_nationality", "Nationality"), null),
      field(tt("acctprof.f_dob", "Date of Birth"), null),
      field(tt("acctprof.f_passport", "Passport No."), docOf(/passport/i)),
      field(tt("acctprof.f_visa", "Visa Status"), docOf(/visa/i)),
      field(tt("acctprof.f_emirates_id", "Emirates ID"), docOf(/emirates|cnic|national/i)),
    ],
    contact: [
      ...(r.contactRows?.length ? r.contactRows.map((x) => field(word(x.type) ?? x.type, x.value)) : [field(tt("acctprof.f_phone", "Phone"), r.customerMobile), field(tt("acctprof.f_email", "Email"), r.customerEmail)]),
      field(tt("acctprof.f_address", "Office Address"), r.customerAddress),
    ],
    business: [
      field(tt("acctprof.f_license_type", "License Type"), word(r.company?.type)),
      field(tt("acctprof.f_business_activity", "Business Activity"), r.company?.activity || (r.activities || []).join(", ")),
      field(tt("acctprof.f_trade_license", "Trade License No."), r.company?.tradeLicense),
      field(tt("acctprof.f_license_issue", "License Issue Date"), r.company?.issueDate ? fmtDate(r.company.issueDate) : null),
      field(tt("acctprof.f_license_expiry", "License Expiry"), r.company?.expiryDate ? fmtDate(r.company.expiryDate) : null),
      field(tt("acctprof.f_country", "Country"), word(r.company?.country)),
      field(tt("acctprof.f_company_status", "Company Status"), word(r.company?.status)),
      field(tt("acctprof.f_tax_id", "VAT TRN / Tax ID"), r.company?.taxNo),
    ],
    banks: {
      columns: [
        tt("acctprof.b_no", "No."),
        tt("acctprof.b_name", "Bank Name"),
        tt("acctprof.b_iban", "Account No. (IBAN)"),
        tt("acctprof.f_currency", "Currency"),
        tt("acctprof.b_branch", "Branch"),
        tt("acctprof.f_account_type", "Account Type"),
        tt("acctprof.f_status", "Status"),
      ],
      rows: (r.banks || []).map((b, i): ProfileCardBank => {
        const bs = dash(b.status);
        return {
          no: String(i + 1),
          name: dash(b.name),
          iban: dash(b.ibanNumber) || dash(b.accountNumber),
          currency: dash(b.currency),
          branch: dash(b.branchName),
          accountType: null,
          status: bs ? (ACTIVE_STATUSES.has(bs.toLowerCase()) ? tt("acctprof.status_active", "Active") : bs) : null,
          active: bs ? ACTIVE_STATUSES.has(bs.toLowerCase()) : false,
        };
      }),
    },
    activitiesTitle: tt("acctprof.sec_activities", "Business Activities"),
    activities: (r.activities || []).filter((s) => s && s.trim()),
    remarksTitle: tt("acctprof.sec_remarks", "Remarks / Notes"),
    remarks: (r.remarks || []).filter((s) => s && s.trim()),
    sectionTitles: {
      account: tt("acctprof.sec_account", "Account Information"),
      branch: tt("acctprof.sec_branch", "Branch & Company Details"),
      customer: tt("acctprof.sec_customer", "Customer Details"),
      personal: tt("acctprof.sub_personal", "Personal Customer"),
      contact: tt("acctprof.sub_contact", "Contact Information"),
      business: tt("acctprof.sec_company", "Company Information"),
      banks: tt("acctprof.sec_banks", "Bank Accounts"),
    },
    signatures: [
      tt("acctprof.prepared", "Prepared By"),
      tt("acctprof.verified", "Verified By"),
      tt("acctprof.approved", "Approved By"),
    ],
    signatureHint: tt("acctprof.signature", "(Signature)"),
    boxLabels: { id: tt("acctprof.box_id", "Account ID"), date: tt("acctprof.box_date", "Print Date"), by: tt("acctprof.box_by", "Printed By") },
    printedBy: dash(r.printedBy), hidden: r.hidden ?? ["fields"], zoom: r.zoom,
    ...(r.usage ? { extraTables: [
      { title: tt("acctprof.sec_erp", "ERP Connections / Usage"), columns: [tt("acctprof.b_no", "No."), tt("acctprof.e_module", "Module (ERP)"), tt("acctprof.e_side", "DR / CR"), tt("acctprof.e_records", "Records"), tt("acctprof.e_last_used", "Last Used")],
        rows: USAGE.map(([key, label, en], i) => { const u = r.usage!.find((x) => x.key === key); return [String(i + 1), tt(label, en), u?.side ?? null, u?.records ? String(u.records) : null, u?.last ? fmtDate(u.last) : null]; }) },
      { title: tt("acctprof.sec_documents", "Attached Documents"), columns: [tt("acctprof.b_no", "No."), tt("acctprof.d_type", "Document Type"), tt("acctprof.d_number", "Number / Ref."), tt("acctprof.d_expiry", "Expiry Date")],
        rows: (r.documents ?? []).filter((d) => dash(d.type) || dash(d.number)).map((d, i) => [String(i + 1), word(d.type), dash(d.number), d.expiry ? fmtDate(d.expiry) : null]) },
    ] } : {}),
  };

  return {
    lang,
    title: profileCard.title,
    subtitle: profileCard.footerReport,
    reportTypeLabel: profileCard.footerReport,
    name: r.accountName,
    status: r.status || undefined,
    reportIdPrefix: "ACCT",
    reportIdValue: r.accountCode || (r.accountId ? r.accountId.slice(0, 8).toUpperCase() : ""),
    meta: [],
    sections: [],
    profileCard,
    ...brandingConfig(branding),
  };
}
