import type { AccountProfileCardRecord } from "./build-account-profile-card";

const real = (v: unknown): string | null => { const x = String(v ?? "").trim(); return !x || /^[-—]+$/.test(x) ? null : x; };

/** What GET /api/erp/accounting/accounts/[id]?usage=1 adds to the Customer Account Profile: company registration, documents, contacts, notes and usage. */
export function accountCardExtras(account: Record<string, any> | null | undefined): Partial<AccountProfileCardRecord> {
  const a = account ?? {}, co = a.companies?.[0], p = a.profile ?? {}, cu = a.customer ?? {};
  const contacts = [...(p.contacts ?? []), ...(a.contacts ?? []), { type: "Mobile", value: cu.mobile }, { type: "WhatsApp", value: cu.whatsapp }, { type: "Email", value: cu.email }]
    .map((x: any) => ({ type: real(x?.type) ?? "Mobile", value: real(x?.value) ?? "" })).filter((x, i, l) => x.value && l.findIndex((y) => y.type === x.type && y.value === x.value) === i).slice(0, 5);
  return {
    manualNo: real(a.manual_reference_number), contactRows: contacts, customerType: real(p.customerType), documents: p.documents ?? [], usage: a.usage ?? [], remarks: String(p.remarks ?? "").split(/\r?\n+/).map((x) => x.trim()).filter(Boolean),
    company: co ? { tradeLicense: real(co.registrationNumber), issueDate: real(co.incorporationDate), expiryDate: real(co.licenseExpiry), type: real(co.legalType), status: real(co.companyStatus), activity: real(co.activity), taxNo: real(co.taxNumber), country: real(co.country) } : null,
  };
}
