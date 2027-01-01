/** One account as its page and its papers show it, from GET /api/erp/accounting/accounts/[id]?usage=1. What the ERP does not hold stays empty; nothing is made up. */
import { accountCardExtras } from "@/lib/reports/master-profiles/account-card-record";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the API's loose JSON
type Loose = Record<string, any>;
export type AccountFacts = {
  id: string; code: string; globalNo: string; manualNo: string; customerNo: string; name: string; category: string; type: string; kind: string; domain: string; currency: string; status: string; created: string; createdBy: string;
  country: string; countryId: string; cityBranchId: string; mainBranch: string; mainBranchCode: string; cityBranch: string; cityBranchCode: string; countrySerial: string; branchSerial: string; linkedCountries: string[]; shippingLine: string;
  opening: number; debit: number; credit: number; current: number; ledger: { id: string; name: string; code: string; currency: string; active: boolean } | null; entries: number; lastEntry: string;
  address: string; addressCity: string; addressState: string; addressCountry: string; postalCode: string; contacts: { type: string; value: string }[]; mobile: string; whatsapp: string; email: string;
  customer: { id: string; name: string; father: string; code: string; company: string; mobile: string; whatsapp: string; email: string; address: string; photo: string } | null; customerType: string;
  companies: { id: string; name: string; code: string; country: string; license: string; taxNo: string; type: string; activity: string; status: string; main: boolean }[];
  banks: { id: string; name: string; branch: string; number: string; iban: string; swift: string; currency: string; main: boolean }[]; warehouses: { id: string; name: string; code: string; address: string; main: boolean }[];
  documents: { type: string; number: string; expiry: string }[]; usage: { key: string; side: string; records: number; last: string }[]; remarks: string;
};
const real = (v: unknown): string => { const x = v == null || typeof v === "object" ? "" : String(v).trim(); return /^[-\u2014\s]*$/.test(x) ? "" : x; };
const list = (v: unknown): Loose[] => (Array.isArray(v) ? v : []);

export function accountFacts(account: Loose | null | undefined, ledger: Loose | null | undefined): AccountFacts | null {
  if (!account?.id) return null;
  const a = account, p: Loose = a.places ?? {}, cu: Loose | null = a.customer ?? null, extra = accountCardExtras(a), saved: Loose = a.account_address && typeof a.account_address === "object" ? a.account_address : {};
  const contacts = (extra.contactRows ?? []).filter((x) => x.value), by = (re: RegExp) => contacts.find((x) => re.test(x.type))?.value ?? "", used = list(a.usage), all = used.find((x) => x.key === "ledger");
  return {
    id: real(a.id), code: real(a.code), globalNo: real(a.account_number), manualNo: real(a.manual_reference_number), customerNo: real(a.customer_number), name: real(a.name), category: real(a.category), kind: real(a.kind),
    type: cu ? "Customer" : a.company_id ? "Company" : a.bank_id || a.is_control_account ? "Bank" : "", domain: real(a.operational_domain), currency: real(a.currency), status: real(a.status), created: real(a.creation_date) || real(a.created_at), createdBy: real(a.created_by_name),
    country: real(p.country), countryId: real(a.country_id), cityBranchId: real(a.city_branch_id), mainBranch: real(p.mainBranch), mainBranchCode: real(p.mainBranchCode) || real(a.main_branch_code), cityBranch: real(p.cityBranch), cityBranchCode: real(p.cityBranchCode) || real(a.branch_code),
    countrySerial: real(a.country_serial_number), branchSerial: real(a.branch_serial_number), linkedCountries: list(p.linkedCountries).map(real).filter(Boolean), shippingLine: real(a.shippingLine?.name),
    opening: Number(ledger?.opening_balance ?? a.opening_balance) || 0, debit: Number(ledger?.debit_total) || 0, credit: Number(ledger?.credit_total) || 0, current: Number(ledger?.current_balance ?? a.current_balance) || 0,
    ledger: ledger?.id ? { id: real(ledger.id), name: real(ledger.name), code: real(ledger.code), currency: real(ledger.currency), active: ledger.is_active !== false } : null, entries: Number(all?.records) || 0, lastEntry: real(all?.last),
    address: real(a.full_address) || real(saved.fullAddress), addressCity: real(p.addressCity), addressState: real(p.addressState), addressCountry: real(p.addressCountry), postalCode: real(a.address_postal_code) || real(saved.postalCode),
    contacts, mobile: real(cu?.mobile) || by(/mobile|phone|landline/i), whatsapp: real(cu?.whatsapp) || by(/whats/i), email: real(cu?.email) || by(/mail/i),
    customer: cu?.id ? { id: real(cu.id), name: real(cu.customer_name), father: real(cu.father_name), code: real(cu.person_code), company: real(cu.company_name), mobile: real(cu.mobile), whatsapp: real(cu.whatsapp), email: real(cu.email), address: real(cu.address), photo: real(cu.photo_url) } : null, customerType: real(extra.customerType),
    companies: list(a.companies).map((x) => ({ id: real(x.id), name: real(x.name), code: real(x.code), country: real(x.country), license: real(x.registrationNumber), taxNo: real(x.taxNumber), type: real(x.legalType), activity: real(x.activity), status: real(x.companyStatus), main: Boolean(x.isPrimary) })),
    banks: list(a.banks).map((x) => ({ id: real(x.id), name: real(x.name), branch: real(x.branchName), number: real(x.accountNumber), iban: real(x.ibanNumber), swift: real(x.swiftBic), currency: real(x.currency), main: Boolean(x.isPrimary) })),
    warehouses: list(a.warehouses).map((x) => ({ id: real(x.id), name: real(x.name), code: real(x.code), address: real(x.address), main: Boolean(x.isPrimary) })),
    documents: (extra.documents ?? []).map((x) => ({ type: real(x.type), number: real(x.number), expiry: real(x.expiry) })).filter((x) => x.type || x.number), usage: used.filter((x) => x.key !== "ledger").map((x) => ({ key: real(x.key), side: real(x.side), records: Number(x.records) || 0, last: real(x.last) })),
    remarks: (extra.remarks ?? []).join("\n"),
  };
}

/** Owner, 1 Jan 2027: from an account, the Ledger (and its entries) opens for Super Admin and Country Admin only. */
export const mayOpenAccountLedger = (who: { isSuperAdmin?: boolean | null; roles?: string[] | null } | null | undefined): boolean =>
  Boolean(who?.isSuperAdmin || (who?.roles ?? []).some((r) => r === "super_admin" || r === "business_super_admin" || r === "country_admin"));
