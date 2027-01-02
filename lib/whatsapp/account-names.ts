import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { roleWhatsAppGroups } from "@/lib/whatsapp/account-directory";
import { callingCode } from "@/lib/whatsapp/phone";
import { canSeeWhatsAppRow, type WhatsAppViewer } from "@/lib/whatsapp/visibility";

/** An ERP account that carries a WhatsApp number. */
export type ErpAccountName = { id: string; name: string; number: string; code: string };
type Book = Array<{ id: string; name: string; account_number: string | null; code: string | null; country_id: string | null; country_branch_id: string | null; city_branch_id: string | null; own: Set<string>; linked: Set<string> }>;

const digits = (phone: string) => phone.replace(/\D/g, "");

/** Each account with its own numbers, and those of its owner and company. */
export function buildBook(input: { accounts: any[]; customers: any[]; companies: any[]; countries: any[] }): Book {
  const customers = new Map(input.customers.map((c) => [c.id, c]));
  const companies = new Map(input.companies.map((c) => [c.id, c]));
  const codes = new Map(input.countries.map((c) => [c.id, callingCode(c.phone_code, c.iso2)]));
  const codeOf = (id: string | null | undefined) => codes.get(id) ?? "";
  return input.accounts.map((a) => {
    const company = companies.get(a.company_id);
    const owner = customers.get(company?.owner_person_id) ?? customers.get(a.customer_id);
    const place = a.address_country_id ?? a.country_id;
    const [account, person, firm] = roleWhatsAppGroups({
      accountContacts: a.contacts, ownerNumbers: [owner?.whatsapp, owner?.mobile], companyContacts: company?.contacts,
      accountCode: codeOf(place), ownerCode: codeOf(owner?.country_id ?? place), companyCode: codeOf(company?.address_country_id ?? company?.country_id ?? place),
    });
    const { id, name, account_number, code, country_id, country_branch_id, city_branch_id } = a;
    return { id, name, account_number, code, country_id, country_branch_id, city_branch_id, own: new Set(account.numbers.map(digits)), linked: new Set([...person.numbers, ...firm.numbers].map(digits)) };
  });
}

/** The accounts of one number that this viewer may see. An account's own number comes before its owner's or company's. */
export function accountsOf(book: Book, phone: string, viewer: WhatsAppViewer): ErpAccountName[] {
  const key = digits(phone);
  const seen = book.filter((a) => canSeeWhatsAppRow(viewer, a));
  const own = seen.filter((a) => a.own.has(key));
  return [...own, ...seen.filter((a) => !a.own.has(key) && a.linked.has(key))]
    .map((a) => ({ id: a.id, name: a.name ?? "", number: a.account_number ?? a.code ?? "", code: a.code ?? "" }));
}

let kept: { at: number; book: Promise<Book> } | null = null;

async function all(supabase: any, table: string, columns: string, deletable = true): Promise<any[]> {
  const rows: any[] = [];
  for (let from = 0; ; from += 1000) {
    let query = supabase.from(table).select(columns);
    if (deletable) query = query.is("deleted_at", null);
    const { data, error } = await query.order("id").range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

/** The screens ask every few seconds, so the numbers are read from the database at most once a minute. */
function loadBook(supabase: any): Promise<Book> {
  if (kept && Date.now() - kept.at < 60_000) return kept.book;
  const book = Promise.all([
    all(supabase, "enterprise_accounts", "id, name, account_number, code, contacts, customer_id, company_id, country_id, country_branch_id, city_branch_id, address_country_id"),
    all(supabase, "customers", "id, mobile, whatsapp, country_id"),
    all(supabase, "companies", "id, owner_person_id, contacts, country_id, address_country_id", false),
    all(supabase, "countries", "id, iso2, phone_code", false),
  ]).then(([accounts, customers, companies, countries]) => buildBook({ accounts, customers, companies, countries }));
  kept = { at: Date.now(), book };
  book.catch(() => { kept = null; });
  return book;
}

/** Adds `erp_accounts` to conversations. A failure leaves the list empty: the chat still opens with the contact's name. */
export async function withAccountNames<T extends { whatsapp_contacts?: { phone_number?: string } | null }>(supabase: any, viewer: WhatsAppViewer, conversations: T[], lang: SupportedLanguage): Promise<Array<T & { erp_accounts: ErpAccountName[] }>> {
  try {
    const book = conversations.length ? await loadBook(supabase) : [];
    const named = conversations.map((c) => ({ ...c, erp_accounts: accountsOf(book, c.whatsapp_contacts?.phone_number ?? "-", viewer) }));
    const flat = named.flatMap((c) => c.erp_accounts);
    const local = await localizeJoinedNames<any>(flat, lang, [{ idField: "id", nameField: "name", table: "enterprise_accounts", field: "name" }]).catch(() => flat);
    const names = new Map(local.map((a: any) => [a.id, a.name]));
    return named.map((c) => ({ ...c, erp_accounts: c.erp_accounts.map((a) => ({ ...a, name: names.get(a.id) ?? a.name })) }));
  } catch (error) {
    console.error("[WhatsApp] Account names could not be read:", error);
    return conversations.map((c) => ({ ...c, erp_accounts: [] }));
  }
}
