/**
 * Words printed on documents, in the language chosen for the print (which can differ from the screen language).
 * The words themselves are in the central dictionary, lib/i18n/ui.ts, under printdoc.*
 * (w_ = a label, t_ = a document title, c_ = a group of documents, d_ = a design, s_ = sample content).
 */
import { getUiDictionaries, t } from "@/lib/i18n/ui";
import { HEADER_TRANSLATIONS } from "@/lib/i18n/table-headers";
import type { PrintLang } from "@/lib/print-templates/types";

export const PRINT_LANGS: readonly PrintLang[] = ["en", "ur", "ar", "fa", "ps"];

export const PRINT_WORD_KEYS = [
  "number", "date", "due_date", "valid_until", "from", "to", "customer", "supplier", "shipper", "consignee", "notify", "received_from", "paid_to",
  "employee", "first_party", "second_party", "name", "address", "phone", "tax_no", "reference", "sn", "code", "description", "goods", "hs_code",
  "lot", "unit", "qty", "price", "amount", "cartons", "net_weight", "gross_weight", "volume", "ordered", "received", "difference", "debit", "credit",
  "balance", "opening", "closing", "stock_in", "stock_out", "account", "subtotal", "discount", "tax", "total", "paid", "in_words", "terms", "bank",
  "bank_name", "account_title", "payment_method", "purpose", "vessel", "container", "seal", "truck", "driver", "port_loading", "port_discharge",
  "origin", "destination", "incoterm", "designation", "department", "id_number", "nationality", "joining_date", "period", "status", "remarks",
  "earnings", "deductions", "basic_salary", "allowance", "net_pay", "check_in", "check_out", "prepared_by", "checked_by", "approved_by",
  "received_by", "authorised", "witness", "page_of", "subject",
] as const;

export type PrintWordKey = (typeof PRINT_WORD_KEYS)[number];
export const printWord = (key: PrintWordKey, lang: PrintLang): string => t(lang, `printdoc.w_${key}`);

/** Ids are written with hyphens in code and underscores in the dictionary. */
export const printName = (group: "t" | "c" | "d" | "s", id: string, lang: PrintLang): string => t(lang, `printdoc.${group}_${id.replace(/-/g, "_")}`);

let englishOf: Map<string, string[]> | null = null;

/** Every English wording a translated word can stand for, the first one found first. */
function englishWordings(word: string): string[] {
  if (!word || /^[\x20-\x7e]*$/.test(word)) return [word];
  if (!englishOf) {
    const found = new Map<string, string[]>();
    const add = (other: string, english: string) => { const list = found.get(other); if (!list) found.set(other, [english]); else if (!list.includes(english)) list.push(english); };
    const { en, ...others } = getUiDictionaries();
    for (const words of Object.values(others)) for (const [key, other] of Object.entries(words)) add(other, en[key as keyof typeof en]);
    for (const [english, row] of Object.entries(HEADER_TRANSLATIONS)) for (const other of Object.values(row)) add(other, english);
    englishOf = found;
  }
  return englishOf.get(word) ?? [word];
}

/** The English wording of a title, so one form is recognised in all five languages. */
export const englishTitle = (title: string): string => englishWordings(title)[0];

/** A heading can end in a currency code or a per cent sign ("Balance USD"), or name two things in one box ("Gross / Net"). */
function headingWordings(heading: string): string[] {
  const pair = heading.split(" / ");
  if (pair.length === 2 && pair.every((w) => englishWordings(w)[0] !== w)) return englishWordings(pair[0]).flatMap((x) => englishWordings(pair[1]).map((y) => `${x} / ${y}`.toLowerCase()));
  const parts = /^(.*\S)\s+([A-Z]{3}|%)$/.exec(heading);
  return (parts ? englishWordings(parts[1]).map((w) => `${w} ${parts[2]}`) : englishWordings(heading)).map((w) => w.toLowerCase());
}

/** Whether two table headings mean the same column, each in any of the five languages. */
export function sameHeading(a: string, b: string): boolean {
  if (a === b) return true;
  const other = headingWordings(b);
  return headingWordings(a).some((w) => other.includes(w));
}
