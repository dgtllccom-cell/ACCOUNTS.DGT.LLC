/**
 * The truck papers of the invoice templates (owner, 28-Dec-2026): a loading's bilty is printed on the owner's own two
 * bilties, the same design as the Truck Entry — راستہ بلٹی (route) and کرایہ بلٹی (freight) — not on an invoice layout.
 * What the bill does not carry (freight per bag, expenses on the way) stays an empty line to be written by hand. Pure.
 */
import { t } from "@/lib/i18n/ui";
import { biltyHtml } from "@/lib/reports/bilty-print";
import { BILTY_HEAD, emptyBilty, type BiltyFacts, type BiltyKind } from "@/lib/shipping/bilty";
import { documentName } from "./document-names";
import type { TradeDocType, TradeDocumentInput, TradeParty } from "./types";

export const biltyKindOf = (docType: TradeDocType | null | undefined): BiltyKind | null => (docType === "bilty" ? "route" : docType === "freight_bilty" ? "freight" : null);

const text = (v: unknown) => { const s = v == null ? "" : String(v).trim(); return s === "-" || s === "—" ? "" : s; };
const nameOf = (p?: TradeParty | null) => text(p?.name) || text(p?.accountName);
const place = (port?: string | null, country?: string | null) => [text(port), text(country)].filter(Boolean).join(", ");

/** The loading adds the driver to the notes; the bilty has a line of its own for him. */
const remarksOf = (input: TradeDocumentInput) => { const own = [text(input.truck?.number), text(input.truck?.driver)]; return text(input.notes).split(" · ").filter((x) => x && !own.includes(x)).join(" · "); };

export function biltyFactsOf(input: TradeDocumentInput): BiltyFacts {
  const tr = input.transport ?? {}, br = input.branding, buyer = nameOf(input.buyer), truck = input.truck ?? {};
  const company = text(br?.legalName) || (text(br?.entityName) !== text(br?.countryName) ? text(br?.entityName) : "");
  const lines = (input.goods ?? []).map((g, i) => ({
    id: String(i), goods: [text(g.description), [text(g.brand), text(g.size)].filter(Boolean).join(", ")].filter(Boolean).join(" · "),
    quantity: Number(g.quantity ?? g.packages) || 0, unit: text(g.unit), owner: buyer, fare: 0, total: 0,
  }));
  return {
    ...emptyBilty(BILTY_HEAD), currency: input.functionalCurrency || input.currency || "PKR",
    routeNo: input.docNo, freightNo: input.docNo, date: text(tr.etd) || text(input.docDate),
    sender: nameOf(input.seller), receiver: buyer, warehouse: text(tr.placeOfDelivery) || text(tr.finalDestination), phone: text(input.buyer?.phone), remarks: remarksOf(input),
    head: { ...BILTY_HEAD, name: company, offices: text(br?.address), phones: text(br?.phone), logo: text(br?.logoUrl) },
    from: place(tr.portOfLoading, tr.loadingCountry), to: place(tr.portOfDischarge, tr.dischargeCountry),
    truckNo: text(truck.number) || (tr.containers ?? []).map(text).filter(Boolean).join(", "), driver: text(truck.driver), driverPhone: text(truck.phone), truckName: text(truck.company),
    lines, quantity: lines.reduce((s, l) => s + l.quantity, 0), freight: 0, paid: 0, left: 0, spent: 0,
  };
}

export function renderBiltyDocument(input: TradeDocumentInput): string | null {
  const kind = biltyKindOf(input.docType);
  if (!kind) return null;
  const own = documentName(input.nameId), title = text(input.customTitle) || (own && own.id !== "bilty" && own.docType === input.docType ? t(input.lang, own.titleKey as never) : "");
  return biltyHtml(kind, input.lang, biltyFactsOf(input), title);
}
