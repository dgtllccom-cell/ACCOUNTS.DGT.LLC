"use client";

/** Opens a bilty in the print window. Kept apart from the paper itself, which the server draws too (shared invoice links). */
import { t } from "@/lib/i18n/ui";
import type { SupportedLanguage } from "@/lib/i18n/languages";
import { biltyHtml } from "@/lib/reports/bilty-print";
import { resolveDocumentBranding, type DocumentBranding } from "@/lib/reports/resolve-document-branding";
import { printStore } from "@/lib/store/print-store";
import type { BlGoodsItem } from "@/lib/shipping/entry-goods";
import type { EntryForm } from "@/lib/shipping/transport-entries";
import { biltyFacts, type Bilty, type BiltyKind } from "@/lib/shipping/bilty";

/** What the user wrote on the paper's top, else the branch's own company, address and phone. */
function withLetterhead(b: Bilty, br: DocumentBranding | null): Bilty {
  const h = b.head;
  return { ...b, head: { ...h, name: h.name || (h.nameLocal ? "" : br?.legalName || br?.entityName || ""), offices: h.offices || br?.address || "", phones: h.phones || br?.phone || "", logo: br?.logoUrl || "" } };
}
export async function openBiltyPrint(kind: BiltyKind, lang: SupportedLanguage, bilty: Bilty, form: EntryForm, goods: readonly BlGoodsItem[]) {
  const branding = form.countryId ? await resolveDocumentBranding({ countryId: form.countryId, countryBranchId: form.countryBranchId || null, cityBranchId: form.cityBranchId || null }, lang).catch(() => null) : null;
  const facts = biltyFacts(withLetterhead(bilty, branding), form, goods), title = `${t(lang, `bilty.${kind}` as never, kind === "route" ? "Route Bilty" : "Freight Bilty")} ${kind === "route" ? facts.routeNo : facts.freightNo}`.trim();
  printStore.openPrint(biltyHtml(kind, lang, facts), title, { lang, templateKey: `bilty-${kind}`, formKey: `shipping|bilty-${kind}`, rebuild: (o) => biltyHtml(kind, o.lang as SupportedLanguage, facts) });
}
