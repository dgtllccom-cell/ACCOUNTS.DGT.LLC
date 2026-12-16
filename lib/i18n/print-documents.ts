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

/** The English wording of a title taken from the dictionary, so one form is recognised in all five languages. */
export function englishTitle(title: string): string {
  if (!title || /^[\x20-\x7e]*$/.test(title)) return title;
  const { en, ...others } = getUiDictionaries();
  for (const words of Object.values(others)) {
    const found = Object.entries(words).find(([, word]) => word === title);
    if (found) return en[found[0] as keyof typeof en];
  }
  return Object.entries(HEADER_TRANSLATIONS).find(([, row]) => Object.values(row).includes(title))?.[0] ?? title;
}
