/**
 * Pure rules for the New Account -> Upload screen when the file is a structured account list
 * (Excel / CSV with an account name column and an account type column, English or Urdu headers).
 * No database and no I/O: the extract route reads the file and the branches, these functions turn
 * them into review rows, and the bulk-create route saves what the user confirms.
 */
import type { Table } from "@/lib/name-dictionary/read-table";

export type AccountImportKind = "asset" | "liability" | "equity" | "income" | "expense";
export type AccountImportContact = { type: "Mobile" | "WhatsApp" | "Landline" | "Email"; value: string };
export type AccountImportNames = Partial<Record<"en" | "ur" | "ar" | "fa" | "ps", string>>;

export type AccountImportBranch = {
  id: string;
  code: string | null;
  name: string | null;
  city_name: string | null;
  operational_domain: string | null;
};

export type AccountImportType = { code: string; name: string; kind: AccountImportKind; isControlAccount: boolean };

export type AccountWorkbookRow = {
  rowIndex: number;
  sheet: string | null;
  reference: string | null;
  name: string | null;
  names: AccountImportNames;
  typeLabel: string | null;
  type: AccountImportType | null;
  branchLabel: string | null;
  branch: AccountImportBranch | null;
  contacts: AccountImportContact[];
  /** phone numbers and emails that are incomplete, so they are not saved */
  rejectedContacts: string[];
};

const HEADERS: Record<string, string[]> = {
  reference: ["کھاتہ#", "کھاتہ نمبر", "ٹرک نمبر", "manual reference", "manual reference number", "reference", "account no", "account number", "khata no"],
  name: ["کھاتہ نام (ٹرک نمبر)", "کھاتہ نام (درست)", "کھاتہ نام", "account name", "name"],
  type: ["اکاؤنٹ ٹائپ", "account type", "type"],
  category: ["کیٹیگری", "category"],
  branch: ["برانچ", "branch", "branch code", "branch name"],
  mobile: ["موبائل", "mobile"],
  whatsapp: ["واٹس ایپ", "whatsapp"],
  phone: ["فون", "phone", "landline"],
  email: ["ای میل", "email"],
  name_en: ["name (en)", "english name"],
  name_ur: ["name (ur)", "urdu name"],
  name_fa: ["name (fa)", "persian name"],
  name_ar: ["name (ar)", "arabic name"],
  name_ps: ["name (ps)", "pashto name"]
};

const norm = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
const key = (value: unknown) => norm(value).toLowerCase();

/** Header of the sheet for a field; the aliases are in priority order. */
function headerFor(headers: string[], field: string): string | null {
  for (const alias of HEADERS[field]) {
    const found = headers.find((h) => key(h) === key(alias));
    if (found) return found;
  }
  return null;
}

/** A structured account list has a name column and an account type or category column. */
export function isAccountWorkbookTable(table: Table): boolean {
  return Boolean(headerFor(table.headers, "name") && (headerFor(table.headers, "type") || headerFor(table.headers, "category")));
}

const asset = (code: string, name: string, isControlAccount = false): AccountImportType => ({ code, name, kind: "asset", isControlAccount });

/** Account type (and the optional category column) -> category master code, name and account kind. */
export function accountImportType(typeLabel: unknown, categoryLabel?: unknown): AccountImportType | null {
  const type = key(typeLabel);
  const category = key(categoryLabel);
  if (/^(na|not available)\b/.test(category)) return asset("NA", "Not Available");
  const value = type || category;
  if (/^(c|customers?|customer accounts?)$/.test(value)) return asset("C", "Customers");
  if (/^(b|banks?|bank accounts?)$/.test(value)) return asset("B", "Bank Accounts", true);
  if (/^(s|personal|personal accounts?)$/.test(value)) return asset("S", "Personal Accounts");
  if (/^(trk|trucks?|truck drivers?)$/.test(value)) return asset("TRK", "Truck Driver");
  if (/^(bz|business|business accounts?)$/.test(value)) return asset("BZ", "Business Accounts");
  if (/^(u|expenses?|expenses? accounts?)$/.test(value)) return { code: "U", name: "U", kind: "expense", isControlAccount: false };
  return null;
}

/** Branch by code, then by name, then by city plus Shipping / Business when exactly one branch fits. */
export function matchImportBranch(label: unknown, branches: readonly AccountImportBranch[]): AccountImportBranch | null {
  const text = key(label);
  if (!text) return null;
  const exact = branches.filter((b) => key(b.code) === text || key(b.name) === text);
  if (exact.length === 1) return exact[0];
  if (exact.length > 1) return null;
  const wantsShipping = /shipping|clearing/.test(text);
  const wantsBusiness = /business/.test(text);
  if (!wantsShipping && !wantsBusiness) return null;
  const domain = wantsShipping ? "shipping" : "business";
  const near = branches.filter((b) => {
    const city = key(b.city_name);
    return Boolean(city) && text.includes(city) && (b.operational_domain ?? "business") === domain;
  });
  return near.length === 1 ? near[0] : null;
}

/** "+92 300-3984500" / "0300 3984500" / "+93 070-3040953" -> "+92 300 3984500"; null when digits are missing. */
export function normalizeImportPhone(value: unknown): string | null {
  let digits = norm(value).replace(/\D/g, "");
  if (!digits) return null;
  digits = digits.replace(/^00/, "");
  let country = "92";
  if (/^0/.test(digits)) digits = digits.replace(/^0+/, "");
  else if (/^971/.test(digits)) { country = "971"; digits = digits.slice(3).replace(/^0+/, ""); }
  else if (/^9[23]/.test(digits)) { country = digits.slice(0, 2); digits = digits.slice(2).replace(/^0+/, ""); }
  else return null;
  if (country === "92") {
    if (/^3\d{9}$/.test(digits)) return `+92 ${digits.slice(0, 3)} ${digits.slice(3)}`;
    if (/^[24-9]\d{8,9}$/.test(digits)) return `+92 ${digits.slice(0, 2)} ${digits.slice(2)}`;
    return null;
  }
  if (country === "93") return /^[2-7]\d{8}$/.test(digits) ? `+93 ${digits.slice(0, 2)} ${digits.slice(2)}` : null;
  return /^[2-9]\d{7,8}$/.test(digits) ? `+971 ${digits.slice(0, 2)} ${digits.slice(2)}` : null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/** One review row per record of every structured sheet. */
export function readAccountWorkbook(tables: readonly Table[], branches: readonly AccountImportBranch[]): AccountWorkbookRow[] {
  const out: AccountWorkbookRow[] = [];
  for (const table of tables) {
    if (!isAccountWorkbookTable(table)) continue;
    const column = Object.fromEntries(Object.keys(HEADERS).map((field) => [field, headerFor(table.headers, field)]));
    // a truck list keeps the truck number as the reference, even when an old account number column exists
    for (const record of table.records) {
      const get = (field: string) => (column[field] ? norm(record[column[field] as string]) : "") || null;
      const name = get("name");
      const reference = get("reference");
      if (!name && !reference) continue;
      const contacts: AccountImportContact[] = [];
      const rejectedContacts: string[] = [];
      for (const [field, type] of [["mobile", "Mobile"], ["whatsapp", "WhatsApp"], ["phone", "Landline"]] as const) {
        const raw = get(field);
        if (!raw) continue;
        const value = normalizeImportPhone(raw);
        if (!value) { if (!rejectedContacts.includes(raw)) rejectedContacts.push(raw); continue; }
        // the old list repeats the mobile number in the phone column: keep it once
        if (type === "Landline" && contacts.some((c) => c.value === value)) continue;
        contacts.push({ type, value });
      }
      const email = get("email");
      if (email) {
        if (EMAIL.test(email)) contacts.push({ type: "Email", value: email.toLowerCase() });
        else rejectedContacts.push(email);
      }
      const names: AccountImportNames = {};
      for (const lang of ["en", "ur", "fa", "ar", "ps"] as const) {
        const value = get(`name_${lang}`);
        if (value) names[lang] = value;
      }
      const branchLabel = get("branch");
      out.push({
        rowIndex: out.length + 1,
        sheet: table.sheet ?? null,
        reference: reference ? reference.toUpperCase() : null,
        name,
        names,
        typeLabel: get("type") ?? get("category"),
        type: accountImportType(get("type"), get("category")),
        branchLabel,
        branch: matchImportBranch(branchLabel, branches),
        contacts,
        rejectedContacts
      });
    }
  }
  return out;
}

/** The same old account is the same reference and the same name in one branch. */
export function accountImportKey(branchId: string | null | undefined, reference: unknown, name: unknown): string {
  return `${branchId ?? ""}|${key(reference)}|${key(name)}`;
}
