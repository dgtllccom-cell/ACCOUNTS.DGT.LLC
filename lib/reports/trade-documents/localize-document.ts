/**
 * One place that puts the DATA words of a trade document (goods, brand, size, packing, unit, origin, ports,
 * countries, delivery terms, party addresses, bank name) into the language the document is printed in, from the
 * ERP's own dictionary (/api/erp/i18n/translate-batch → erp_translation_memory). Labels and headings are already
 * translated by every template through lib/i18n/ui.ts; this is the same for the saved words of the bill.
 * Every invoice template and loading document goes through here (openInvoiceDocument + the invoice viewer), so no
 * template keeps a language of its own. Party names keep their own saved translation (record_translations). A word the dictionary does not know stays as saved — never invented.
 */
import type { SupportedLanguage } from "@/lib/i18n/languages";
import type { TradeDocumentInput, TradeParty, TradeTransport } from "./types";

type Row = Partial<Record<"ur" | "ar" | "fa" | "ps", string>>;
export type TranslationMap = Record<string, Row>;
const TARGETS = ["ur", "ar", "fa", "ps"] as const;
const GOODS_FIELDS = ["description", "brand", "size", "packing", "unit", "origin"] as const;
const PARTY_FIELDS = ["address", "country"] as const;
const TRANSPORT_FIELDS = ["mode", "portOfLoading", "loadingCountry", "portOfDischarge", "dischargeCountry", "placeOfDelivery", "finalDestination", "shippingLine"] as const;
const DELIVERY_FIELDS = ["incoterms", "paymentTerms", "deliveryTerms"] as const;

/** only Latin-script words with letters are looked up; numbers, codes and text already in Arabic script stay */
const wantsTranslation = (v: unknown): v is string => typeof v === "string" && /[A-Za-z]{2,}/.test(v) && !/[\u0600-\u06FF]/.test(v);

function eachField(input: TradeDocumentInput, visit: (get: () => unknown, set: (v: string) => void) => void) {
  const obj = (o: any, keys: readonly string[]) => {
    if (!o) return;
    for (const k of keys) visit(() => o[k], (v) => { o[k] = v; });
  };
  for (const g of input.goods ?? []) obj(g, GOODS_FIELDS);
  for (const p of [input.seller, input.buyer, input.notifyParty] as Array<TradeParty | null | undefined>) obj(p, PARTY_FIELDS);
  obj(input.transport as TradeTransport | null | undefined, TRANSPORT_FIELDS);
  obj(input.delivery, DELIVERY_FIELDS);
  obj(input.bank, ["bankName", "branchName"]);
}

export function collectDocumentTexts(input: TradeDocumentInput): string[] {
  const out = new Set<string>();
  eachField(input, (get) => { const v = get(); if (wantsTranslation(v)) out.add(v.trim()); });
  return Array.from(out);
}

export function applyDocumentTranslations(input: TradeDocumentInput, lang: SupportedLanguage, map: TranslationMap): TradeDocumentInput {
  if (lang === "en") return input;
  const copy: TradeDocumentInput = JSON.parse(JSON.stringify(input));
  eachField(copy, (get, set) => {
    const v = get();
    if (!wantsTranslation(v)) return;
    const hit = map[v.trim()]?.[lang as (typeof TARGETS)[number]];
    if (hit) set(hit);
  });
  copy.lang = lang;
  return copy;
}

/** ask the ERP dictionary for the document's data words (one request); an empty map when it cannot be reached */
export async function fetchTranslationMap(input: TradeDocumentInput): Promise<TranslationMap> {
  const texts = collectDocumentTexts(input);
  if (!texts.length || typeof fetch === "undefined") return {};
  try {
    const res = await fetch("/api/erp/i18n/translate-batch", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts: texts.slice(0, 400) }),
    });
    return res.ok ? ((await res.json())?.data?.map ?? {}) : {};
  } catch { return {}; /* offline: the document keeps the saved words */ }
}

/** the document in each of the five languages (en = as saved), from ONE dictionary request */
export async function localizeTradeDocument(input: TradeDocumentInput): Promise<Record<SupportedLanguage, TradeDocumentInput>> {
  const map = await fetchTranslationMap(input);
  const out = {} as Record<SupportedLanguage, TradeDocumentInput>;
  for (const l of ["en", "ur", "ar", "fa", "ps"] as SupportedLanguage[]) out[l] = applyDocumentTranslations({ ...input, lang: l }, l, map);
  return out;
}
