import { localizeJoinedNames } from "@/lib/i18n/localize-records";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { roleWhatsAppGroups } from "@/lib/whatsapp/account-directory";
import { callingCode } from "@/lib/whatsapp/phone";
import { canSeeWhatsAppRow, type WhatsAppRowScope, type WhatsAppViewer } from "@/lib/whatsapp/visibility";

/** An ERP account that carries a WhatsApp number. */
export type ErpAccountName = { id: string; name: string; number: string; code: string; owner: string; company: string; phones: string[] };
type Book = Array<{ owner: string; company: string; id: string; name: string; account_number: string | null; code: string | null; country_id: string | null; country_branch_id: string | null; city_branch_id: string | null; own: Set<string>; linked: Set<string> }>;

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
    return { owner: owner?.customer_name ?? company?.owner_name ?? "", company: company?.name ?? "", id, name, account_number, code, country_id, country_branch_id, city_branch_id, own: new Set(account.numbers.map(digits)), linked: new Set([...person.numbers, ...firm.numbers].map(digits)) };
  });
}

/** Every account that carries a number. The one the chat was started from comes first, then those whose own number it is. */
function carriers(book: Book, phone: string, linkedId?: string | null): Book {
  const key = digits(phone);
  const rank = (a: Book[number]) => (a.id === linkedId ? 0 : a.own.has(key) ? 1 : 2);
  return book.filter((a) => a.id === linkedId || a.own.has(key) || a.linked.has(key)).sort((a, b) => rank(a) - rank(b));
}

/** The accounts of one number that this viewer may see. */
export function accountsOf(book: Book, phone: string, viewer: WhatsAppViewer, linkedId?: string | null): ErpAccountName[] {
  return carriers(book, phone, linkedId)
    .filter((a) => canSeeWhatsAppRow(viewer, a))
    .map((a) => ({ owner: a.owner, company: a.company, phones: [...new Set([...a.own, ...a.linked])].map((d) => `+${d}`), id: a.id, name: a.name ?? "", number: a.account_number ?? a.code ?? "", code: a.code ?? "" }));
}

/** The account a chat is started from ("Chaman Branch Safe Account (ACC-000085)"), when that account really carries the number. */
export function accountNamed(book: Book, phone: string, label: string | undefined): Book[number] | null {
  return carriers(book, phone).find((a) => [a.account_number, a.code].some((no) => no && label?.split(/[\s()·]+/).includes(no))) ?? null;
}

/** Where a new chat on the company's number belongs: the branch of the account that carries the number. Null when no account does. */
export async function accountForNewChat(supabase: any, phone: string, label?: string): Promise<{ named: string | null; scope: Required<WhatsAppRowScope> | null }> {
  try {
    const book = await loadBook(supabase);
    const named = accountNamed(book, phone, label);
    const home = named ?? carriers(book, phone)[0];
    return { named: named?.id ?? null, scope: home ? { country_id: home.country_id, country_branch_id: home.country_branch_id, city_branch_id: home.city_branch_id } : null };
  } catch (error) {
    console.error("[WhatsApp] The account of a number could not be read:", error);
    return { named: null, scope: null };
  }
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
    all(supabase, "customers", "id, customer_name, mobile, whatsapp, country_id"),
    all(supabase, "companies", "id, name, owner_name, owner_person_id, contacts, country_id, address_country_id", false),
    all(supabase, "countries", "id, iso2, phone_code", false),
  ]).then(([accounts, customers, companies, countries]) => buildBook({ accounts, customers, companies, countries }));
  kept = { at: Date.now(), book };
  book.catch(() => { kept = null; });
  return book;
}

/** Adds `erp_accounts` to conversations. A failure leaves the list empty: the chat still opens with the contact's name. */
export async function withAccountNames<T extends { whatsapp_contacts?: { phone_number?: string; linked_account_id?: string | null } | null }>(supabase: any, viewer: WhatsAppViewer, conversations: T[], lang: SupportedLanguage): Promise<Array<T & { erp_accounts: ErpAccountName[] }>> {
  try {
    const book = conversations.length ? await loadBook(supabase) : [];
    const named = conversations.map((c) => ({ ...c, erp_accounts: accountsOf(book, c.whatsapp_contacts?.phone_number ?? "-", viewer, c.whatsapp_contacts?.linked_account_id) }));
    const flat = named.flatMap((c) => c.erp_accounts);
    const local = await localizeJoinedNames<any>(flat, lang, [{ idField: "id", nameField: "name", table: "enterprise_accounts", field: "name" }]).catch(() => flat);
    const names = new Map(local.map((a: any) => [a.id, a.name]));
    return named.map((c) => ({ ...c, erp_accounts: c.erp_accounts.map((a) => ({ ...a, name: names.get(a.id) ?? a.name })) }));
  } catch (error) {
    console.error("[WhatsApp] Account names could not be read:", error);
    return conversations.map((c) => ({ ...c, erp_accounts: [] }));
  }
}
