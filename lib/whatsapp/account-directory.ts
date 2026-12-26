import { splitNumbers } from "@/lib/whatsapp/directory";
import { toInternational } from "@/lib/whatsapp/phone";

/**
 * The WhatsApp Contacts list, one row per account: the account's own numbers and e-mail, its owner's numbers and e-mail,
 * where the account was opened (country, main branch, city branch), where the party really is (country, state, city and
 * address) and the account's category. A customer that no account points to still gets a row, so no number is lost.
 */
export type AccountDirectoryRow = {
  id: string;
  accountNo: string;
  accountName: string;
  accountWhatsapp: string[];
  companyName: string;
  companyWhatsapp: string[];
  accountPhones: string[];
  accountEmails: string[];
  ownerName: string;
  ownerWhatsapp: string[];
  ownerEmails: string[];
  country: string;
  mainBranch: string;
  cityBranch: string;
  locationShort: string;
  locationFull: string;
  category: string;
  customerOnly: boolean;
};

type Row = Record<string, any>;
export type AccountDirectoryInput = {
  accounts: Row[];
  customers: Row[];
  companies: Row[];
  /** id → { name, code } where code is the calling code digits */
  countries: Map<string, { name: string; code: string }>;
  mainBranches: Map<string, string>;
  cityBranches: Map<string, string>;
  states: Map<string, string>;
  cities: Map<string, string>;
  categoriesById: Map<string, string>;
  categoriesByCode: Map<string, string>;
  customerLabel: string;
};

const WHATSAPP_TYPES = new Set(["whatsapp", "mobile", "whatsapp number", "mobile number"]);
const PHONE_TYPES = new Set(["office", "phone", "landline", "telephone", "tel"]);
const numberKey = (value: string) => value.replace(/\D/g, ""); // inputs are already international; never collapse different country codes.
const clean = (value: unknown) => String(value ?? "").trim();
const list = (value: unknown): Row[] => (Array.isArray(value) ? value.filter((c) => c && typeof c === "object") : []);

/** A number once, however it was typed (+971 54…, 054…): the international form wins. */
function uniqueNumbers(values: string[]): string[] {
  const seen = new Map<string, string>();
  for (const value of values) {
    const key = numberKey(value);
    if (!key) continue;
    const kept = seen.get(key);
    if (kept === undefined || (value.startsWith("+") && !kept.startsWith("+"))) seen.set(key, value);
  }
  return [...seen.values()];
}
const uniqueText = (values: string[]) => {
  const seen = new Map<string, string>();
  for (const value of values.map(clean).filter(Boolean)) if (!seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
  return [...seen.values()];
};

const contactValues = (contacts: Row[], types: Set<string>) =>
  contacts.filter((c) => types.has(clean(c.type).toLowerCase())).map((c) => clean(c.value)).filter(Boolean);

export type WhatsAppRole = "E" | "O" | "C";
export type RoleWhatsAppGroup = { role: WhatsAppRole; numbers: string[] };

export function roleWhatsAppGroups(input: {
  accountContacts?: unknown; ownerNumbers?: unknown[]; companyContacts?: unknown;
  accountCode: string; ownerCode?: string; companyCode?: string;
}): RoleWhatsAppGroup[] {
  const intl = (values: string[], code: string) =>
    uniqueNumbers(values.flatMap(splitNumbers).map(v => toInternational(v, code)).filter((v): v is string => !!v));
  return [
    { role: "E", numbers: intl(contactValues(list(input.accountContacts), WHATSAPP_TYPES), input.accountCode) },
    { role: "O", numbers: intl((input.ownerNumbers ?? []).map(clean), input.ownerCode ?? input.accountCode) },
    { role: "C", numbers: intl(contactValues(list(input.companyContacts), WHATSAPP_TYPES), input.companyCode ?? input.accountCode) },
  ];
}

/** Each distinct international number gets one delivery even if saved under several roles. */
export function roleRecipientRows(groups: RoleWhatsAppGroup[], name: string): import("@/lib/whatsapp/directory").DirectoryRow[] {
  const byNumber = new Map<string, string[]>();
  for (const group of groups) group.numbers.forEach((phone, index) => {
    const key = numberKey(phone);
    const labels = byNumber.get(key) ?? [];
    labels.push(`${group.role}${index + 1}`);
    byNumber.set(key, labels);
  });
  return [...byNumber].map(([digits, labels]) => ({
    numbers: [`+${digits}`], names: [`${name} · ${labels.join(" / ")}`], countries: [], branches: [],
    ...(labels.includes("E1") ? { primaryAccount: true } : {}),
  }));
}

export function buildAccountDirectory(input: AccountDirectoryInput): AccountDirectoryRow[] {
  const customerById = new Map(input.customers.map((c) => [String(c.id), c]));
  const companyById = new Map(input.companies.map((c) => [String(c.id), c]));
  const codeOf = (countryId: string | null | undefined) => input.countries.get(String(countryId ?? ""))?.code ?? "";
  const countryName = (countryId: string | null | undefined) => input.countries.get(String(countryId ?? ""))?.name ?? "";
  const intl = (values: string[], countryId: string | null | undefined) =>
    uniqueNumbers(values.flatMap(splitNumbers).map((v) => toInternational(v, codeOf(countryId))).filter((v): v is string => !!v));

  const place = (countryId: string | null | undefined, stateId: string | null | undefined, cityId: string | null | undefined, address: string) => {
    const country = countryName(countryId);
    const state = input.states.get(String(stateId ?? "")) ?? "";
    const city = input.cities.get(String(cityId ?? "")) ?? "";
    const short = [city, state, country].filter(Boolean).join(", ");
    const full = uniqueText([short, address]).join(" — ");
    return { short: short || address, full };
  };

  const linkedCustomers = new Set<string>();
  const rows: AccountDirectoryRow[] = input.accounts.map((a) => {
    const company = a.company_id ? companyById.get(String(a.company_id)) : undefined;
    const customer = a.customer_id ? customerById.get(String(a.customer_id)) : undefined;
    const owner = (company?.owner_person_id ? customerById.get(String(company.owner_person_id)) : undefined) ?? customer;
    if (owner) linkedCustomers.add(String(owner.id));
    const contacts = [...list(a.contacts), ...list(company?.contacts)];
    // A number saved without a country code gets the code of the country the party is in.
    const partyCountryId = a.address_country_id ?? a.country_id;

    const [accountGroup, ownerGroup, companyGroup] = roleWhatsAppGroups({
      accountContacts: a.contacts, ownerNumbers: [owner?.whatsapp, owner?.mobile], companyContacts: company?.contacts,
      accountCode: codeOf(partyCountryId), ownerCode: codeOf(owner?.country_id ?? partyCountryId),
      companyCode: codeOf(company?.address_country_id ?? company?.country_id ?? partyCountryId),
    });
    const accountWhatsapp = accountGroup.numbers;
    const ownerWhatsapp = ownerGroup.numbers;
    const companyWhatsapp = companyGroup.numbers;
    const where = place(partyCountryId, a.address_state_id, a.address_city_id, clean(a.full_address) || clean(a.account_address?.fullAddress));
    const categoryName = (a.category_id && input.categoriesById.get(String(a.category_id))) || input.categoriesByCode.get(clean(a.category)) || clean(a.category);
    return {
      id: String(a.id),
      accountNo: clean(a.account_number),
      accountName: clean(a.name),
      accountWhatsapp,
      companyName: clean(company?.name),
      companyWhatsapp,
      accountPhones: intl(contactValues(contacts, PHONE_TYPES), partyCountryId).filter((n) => ![...accountWhatsapp, ...companyWhatsapp].some((w) => numberKey(w) === numberKey(n))),
      accountEmails: uniqueText(contactValues(contacts, new Set(["email"]))),
      ownerName: clean(owner?.customer_name) || clean(owner?.company_name) || clean(company?.owner_name),
      ownerWhatsapp,
      ownerEmails: uniqueText([clean(owner?.email)]),
      country: countryName(a.country_id),
      mainBranch: input.mainBranches.get(String(a.country_branch_id ?? "")) ?? "",
      cityBranch: input.cityBranches.get(String(a.city_branch_id ?? "")) ?? "",
      locationShort: where.short,
      locationFull: where.full,
      category: categoryName,
      customerOnly: false,
    };
  });

  for (const c of input.customers) {
    if (linkedCustomers.has(String(c.id))) continue;
    const numbers = intl([clean(c.whatsapp), clean(c.mobile)], c.country_id);
    if (!numbers.length) continue;
    const where = place(c.country_id, c.state_province_id, c.city_id, clean(c.address));
    rows.push({
      id: `customer:${c.id}`, accountNo: "", accountName: "", accountWhatsapp: [], companyName: "", companyWhatsapp: [], accountPhones: [], accountEmails: [],
      ownerName: clean(c.customer_name) || clean(c.company_name), ownerWhatsapp: numbers, ownerEmails: uniqueText([clean(c.email)]),
      country: countryName(c.country_id), mainBranch: "", cityBranch: "", locationShort: where.short, locationFull: where.full,
      category: input.customerLabel, customerOnly: true,
    });
  }

  // Accounts without any number, owner or e-mail have nothing to show in a contact list.
  return rows
    .filter((r) => r.accountWhatsapp.length || r.companyWhatsapp.length || r.accountPhones.length || r.accountEmails.length || r.ownerWhatsapp.length || r.ownerEmails.length)
    .sort((a, b) => (a.accountName || a.ownerName).localeCompare(b.accountName || b.ownerName));
}

/** The text of a row for the search box. */
export const accountRowText = (r: AccountDirectoryRow) =>
  [r.accountNo, r.accountName, ...r.accountWhatsapp, r.companyName, ...r.companyWhatsapp, ...r.accountPhones, ...r.accountEmails, r.ownerName, ...r.ownerWhatsapp, ...r.ownerEmails,
    r.country, r.mainBranch, r.cityBranch, r.locationFull, r.category].join(" ").toLowerCase();
