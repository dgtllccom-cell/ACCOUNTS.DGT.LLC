/**
 * Customer Account Profile card for the CUSTOMER (Person Master) view — the same sample layout the Account View prints
 * (DGT header, holder card + QR, Account Information, Branch & Company Details, Customer Details, Bank Accounts,
 * ERP Connections, Attached Documents, Business Activities, Remarks, signatures, footer).
 *
 * Built on buildAccountProfileCardConfig so both screens share one layout. Data rule (same as the account card):
 * every value is a REAL field — the customer master + its parsed metadata (contacts / documents / remarks) + the
 * Party 360 summary (linked ledger accounts, banks, companies, cross-module usage). A field the ERP does not hold
 * renders as "-"; nothing is invented.
 */

import type { MasterProfileConfig, ProfileCardField } from "@/lib/reports/open-master-profile-report-window";
import type { DocumentBranding } from "@/lib/reports/resolve-document-branding";
import type { PartyAffiliationSummary } from "@/lib/services/party-360-service";
import { buildAccountProfileCardConfig } from "./build-account-profile-card";
import { accountCardExtras } from "./account-card-record";
import { makeT, fmtDate, type Lang } from "./shared";
import { customerWord } from "@/lib/customers/customer-words";

export type CustomerProfileCardRecord = {
  customer: {
    id: string;
    customer_name: string;
    person_code?: string | null;
    father_name?: string | null;
    photo_url?: string | null;
    company_name?: string | null;
    contact_person?: string | null;
    mobile?: string | null;
    whatsapp?: string | null;
    email?: string | null;
    address?: string | null;
    city_name?: string | null;
    state_province_name?: string | null;
    country_name?: string | null;
    address_country_name?: string | null;
    is_active?: boolean | null;
    created_at?: string | null;
    created_by_name?: string | null;
  };
  /** parsed customers.notes metadata (see features/customers/components/customer-profile.tsx) */
  meta: {
    customerType?: string | null;
    customerAccountNumber?: string | null;
    status?: string | null;
    remarks?: string | null;
    contacts?: Array<{ type?: string | null; value?: string | null }> | null;
    documents?: Array<{ type?: string | null; number?: string | null; issue?: string | null; expiry?: string | null }> | null;
    branchName?: string | null;
    branchCode?: string | null;
    cityBranch?: string | null;
    companyName?: string | null;
    companyRegNo?: string | null;
    companyTaxNo?: string | null;
    companyBusinessType?: string | null;
  };
  /** GET /api/erp/parties/360-summary?customerId=… (null when unavailable) */
  summary: PartyAffiliationSummary | null;
  /** GET /api/erp/accounting/accounts/[id]?usage=1 of the person's first account (null when unavailable) */
  account?: Record<string, unknown> | null;
};

const clean = (value: unknown): string | null => {
  const s = value == null ? "" : String(value).trim();
  return s && s !== "-" ? s : null;
};

function docNumber(docs: CustomerProfileCardRecord["meta"]["documents"], pattern: RegExp): string | null {
  const hit = (docs || []).find((d) => d && pattern.test(String(d.type || "")) && clean(d.number));
  return hit ? clean(hit.number) : null;
}

export function buildCustomerProfileCardConfig(
  r: CustomerProfileCardRecord,
  branding: DocumentBranding,
  lang: Lang,
): MasterProfileConfig {
  const tt = makeT(lang);
  const c = r.customer;
  const m = r.meta || {};
  const s = r.summary;
  const account = s?.accounts?.[0];
  const extra = r.account ? accountCardExtras(r.account) : null;
  const company = s?.companies?.[0];
  const customerNumber = clean(c.person_code) || clean(m.customerAccountNumber);
  const status = clean(m.status) || (c.is_active === false ? "Inactive" : "Active");
  const location = [c.city_name, c.state_province_name, c.address_country_name || c.country_name]
    .map(clean)
    .filter(Boolean)
    .join(", ");
  const remarks = String(m.remarks || "")
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const activities = Array.from(
    new Set([clean(m.companyBusinessType), ...(s?.companies || []).map((co) => clean(co.businessType))].filter((x): x is string => Boolean(x))),
  );

  const opt = (value: unknown) => (clean(value) ? customerWord(lang, clean(value)) : null);
  const config = buildAccountProfileCardConfig(
    {
      accountId: account?.id || c.id,
      accountCode: clean(account?.code) || customerNumber || c.id.slice(0, 8).toUpperCase(),
      accountName: clean(account?.name) || c.customer_name,
      accountType: opt(account?.domain),
      accountCategory: opt(account?.scope),
      status,
      currency: clean(account?.currency),
      createdAt: c.created_at,
      countryName: clean(account?.countryName) || clean(c.country_name),
      mainBranchName: clean(account?.branchName) || clean(m.branchName),
      mainBranchCode: clean(m.branchCode),
      cityBranchName: clean(m.cityBranch),
      companyName: clean(company?.legalName) || clean(company?.name) || clean(m.companyName) || clean(c.company_name),
      createdByName: clean(c.created_by_name),
      customerId: c.id,
      customerNumber,
      customerName: c.customer_name,
      customerFatherName: clean(c.father_name),
      customerPhotoUrl: clean(c.photo_url),
      customerMobile: clean(c.mobile),
      customerEmail: clean(c.email),
      customerAddress: clean(c.address),
      banks: (s?.banks || []).map((b) => ({
        name: b.bankName,
        accountNumber: b.accountNumber,
        branchName: b.branchCode,
        currency: b.currency,
        status: b.accountStatus || "Active",
      })),
      remarks,
      activities,
      hidden: [],
      ...(extra ? { manualNo: extra.manualNo, company: extra.company, usage: extra.usage } : {}),
    },
    branding,
    lang,
  );

  const pc = config.profileCard!;
  const field = (label: string, value: unknown): ProfileCardField => ({ label, value: clean(value) });
  const docs = m.documents || [];

  // The in-house QR encoder holds ~60 bytes (version 4-M), so keep the payload compact: customer + account ids only.
  const qrParts = [customerNumber ? `CUST:${customerNumber}` : null, clean(account?.code) ? `ACC:${clean(account?.code)}` : null].filter(Boolean);
  pc.qrValue = qrParts.length ? `DGT|${qrParts.join("|")}`.slice(0, 60) : null;

  pc.personal = [
    field(tt("acctprof.f_full_name", "Full Name"), c.customer_name),
    field(tt("acctprof.f_father", "Father's Name"), c.father_name),
    field(tt("acctprof.f_customer_type", "Customer Type"), opt(m.customerType)),
    field(tt("acctprof.f_national_id", "National ID / CNIC"), docNumber(docs, /cnic|national|nic\b|tazkira|id card/i)),
    field(tt("acctprof.f_passport", "Passport No."), docNumber(docs, /passport/i)),
    field(tt("acctprof.f_visa", "Visa Status"), docNumber(docs, /visa/i)),
    field(tt("acctprof.f_emirates_id", "Emirates ID"), docNumber(docs, /emirates/i)),
  ];

  const contactRows: ProfileCardField[] = (m.contacts || [])
    .filter((ct) => clean(ct?.value))
    .map((ct) => field(opt(ct.type) || tt("acctprof.f_phone", "Phone"), ct.value));
  if (!contactRows.length) {
    contactRows.push(field(tt("acctprof.f_phone", "Phone"), c.mobile));
    if (clean(c.whatsapp)) contactRows.push(field(tt("acctprof.f_whatsapp", "WhatsApp"), c.whatsapp));
    contactRows.push(field(tt("acctprof.f_email", "Email"), c.email));
  }
  contactRows.push(field(tt("acctprof.f_address", "Office Address"), c.address));
  contactRows.push(field(tt("acctprof.f_city_country", "City / Country"), location));
  pc.contact = contactRows;

  if (!extra?.company) pc.business = [
    field(tt("acctprof.f_business_type", "Business Type"), clean(company?.businessType) || m.companyBusinessType),
    field(tt("acctprof.f_owner", "Owner"), clean(company?.ownerName) || c.contact_person),
    field(tt("acctprof.f_trade_license", "Trade License No."), m.companyRegNo),
    field(tt("acctprof.f_city_country", "City / Country"), [company?.cityName, company?.countryName].map(clean).filter(Boolean).join(", ")),
  ];

  const count = (n: number | undefined) => (n ? String(n) : null);
  const erpRows: Array<[string, number | undefined, string | null]> = [
    [tt("acctprof.e_accounts", "Ledger Accounts"), s?.accounts?.length, null],
    [tt("acctprof.e_transactions", "Ledger Transactions"), s?.transactionsSummary?.totalEntries, s?.transactionsSummary?.latestEntryDate ?? null],
    [tt("acctprof.sec_banks", "Bank Accounts"), s?.banks?.length, null],
    [tt("acctprof.e_companies", "Companies"), s?.companies?.length, null],
    [tt("acctprof.e_employees", "Employees"), s?.employees?.length, null],
    [tt("acctprof.e_warehouses", "Warehouses"), s?.warehouses?.length, null],
    [tt("acctprof.e_trucks", "Trucks"), s?.trucks?.length, null],
    [tt("acctprof.e_clearing", "Clearing Agents"), s?.clearingAgents?.length, null],
  ];

  const used = extra?.usage?.length ? config.profileCard?.extraTables?.[0] : undefined;
  pc.extraTables = [
    used ?? {
      title: tt("acctprof.sec_erp", "ERP Connections / Usage"),
      columns: [tt("acctprof.b_no", "No."), tt("acctprof.e_module", "Module (ERP)"), tt("acctprof.e_records", "Records"), tt("acctprof.e_last_used", "Last Used")],
      rows: erpRows.map(([label, n, last], i) => [String(i + 1), label, count(n), last ? fmtDate(last) : null]),
    },
    {
      title: tt("acctprof.sec_documents", "Attached Documents"),
      columns: [tt("acctprof.b_no", "No."), tt("acctprof.d_type", "Document Type"), tt("acctprof.d_number", "Number / Ref."), tt("acctprof.d_expiry", "Expiry Date")],
      rows: docs
        .filter((d) => clean(d?.type) || clean(d?.number))
        .map((d, i) => [String(i + 1), opt(d.type), clean(d.number), d.expiry ? fmtDate(d.expiry) : null]),
    },
  ];

  return {
    ...config,
    name: c.customer_name,
    reportIdPrefix: "CUST",
    reportIdValue: customerNumber || c.id.slice(0, 8).toUpperCase(),
  };
}
