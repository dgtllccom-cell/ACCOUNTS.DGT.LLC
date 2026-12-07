import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { TradeParty } from "@/lib/reports/trade-documents/types";

function contact(contacts: unknown, types: string[]): string | undefined {
  if (!Array.isArray(contacts)) return undefined;
  for (const type of types) {
    const entry = contacts.find(item => String(item?.type ?? "").trim().toLowerCase() === type
      && typeof item?.value === "string" && item.value.trim());
    if (entry) return entry.value.trim();
  }
  return undefined;
}

/** Call only after authorizing the sale. Resolve the buyer through the saved order's account ID. */
export async function readSalesInvoiceBuyer(accountId?: string | null, selectedCompanyId?: unknown): Promise<TradeParty | null> {
  if (!accountId) return null;
  const admin = createSupabaseAdminClient() as any;
  const { data: account, error } = await admin.from("enterprise_accounts")
    .select("code,name,account_number,full_address,contacts,company_id,linked_companies")
    .eq("id", accountId).is("deleted_at", null).maybeSingle();
  if (error) throw error;
  if (!account) return null;

  const links: { id?: string; companyId?: string; isPrimary?: boolean }[] =
    Array.isArray(account.linked_companies) ? account.linked_companies : [];
  const companyIds = [...new Set<string>([account.company_id, ...links.map(link => link?.id || link?.companyId)].filter(Boolean))];
  const primary = links.find(link => link?.isPrimary === true);
  const companyId = typeof selectedCompanyId === "string" && selectedCompanyId
    ? companyIds.find(id => id === selectedCompanyId)
    : primary?.id || primary?.companyId || account.company_id || (companyIds.length === 1 ? companyIds[0] : null);
  const companyResult = companyId ? await admin.from("companies")
    .select("legal_name,name,address,contacts,tax_number,registration_number")
    .eq("id", companyId).is("deleted_at", null).maybeSingle() : null;
  if (companyResult?.error) throw companyResult.error;
  const company = companyResult?.data;
  const phones = ["landline", "phone", "telephone", "mobile"];
  return {
    name: company?.legal_name || company?.name || account.name,
    accountCode: account.code,
    accountName: account.name,
    accountNumber: account.account_number,
    address: company?.address || account.full_address,
    phone: contact(company?.contacts, phones) || contact(account.contacts, phones),
    email: contact(company?.contacts, ["email"]) || contact(account.contacts, ["email"]),
    taxId: company?.tax_number,
    registrationNumber: company?.registration_number,
  };
}
