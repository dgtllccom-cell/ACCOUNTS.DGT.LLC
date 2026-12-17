/**
 * Purchase Loading — parties and route of ONE loading entry (Issue #672).
 *
 * Each loading (truck / container) keeps its own choices in report_payload, so two loadings of the same booking can
 * name different companies:
 *   partyLinks.purchaseCompanyId / salesCompanyId — a company linked to the booking's DR / CR account (the accounting
 *     accounts themselves never change here);
 *   partyLinks.notifyParty / importer / exporter — an existing account (searched by name or code) plus one of ITS
 *     linked companies.
 * The name keys older readers use (parties.notifyParty / consignee / shipper) are still written, so prints, slips and
 * reports keep working; there is no separate "Shipper" input any more — the Exporter is written to `shipper`.
 *
 * transitStops — the stops between loading and receiving, defaulted from the booking's transit; the first stop is also
 * written to the flat transitCountry / transitPort / transitDate keys.
 *
 * Operational only: no ledger, no stock, no money.
 */

import { parseJsonish } from "@/lib/stock-journal/model";

export type PartyLink = {
  accountId: string;
  accountNo: string;
  accountName: string;
  companyId: string;
  companyName: string;
};

export type PartyRole = "notifyParty" | "importer" | "exporter";
export const PARTY_ROLES: PartyRole[] = ["notifyParty", "importer", "exporter"];

export type LoadingPartyLinks = {
  purchaseCompanyId?: string | null;
  purchaseCompanyName?: string | null;
  salesCompanyId?: string | null;
  salesCompanyName?: string | null;
} & Partial<Record<PartyRole, PartyLink | null>>;

export type TransitStop = {
  countryId: string;
  countryName: string;
  locationId: string;
  locationName: string;
  date: string;
  /** By Sea / By Road / By Train / By Air, when it was asked for this stop */
  mode?: string;
};

const s = (v: unknown) => (typeof v === "string" ? v.trim() : v == null ? "" : String(v).trim());
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function readPartyLink(v: unknown): PartyLink | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const link = { accountId: s(o.accountId), accountNo: s(o.accountNo), accountName: s(o.accountName), companyId: s(o.companyId), companyName: s(o.companyName) };
  return UUID.test(link.accountId) && UUID.test(link.companyId) ? link : null;
}

export function readPartyLinks(v: unknown): LoadingPartyLinks {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const id = (x: unknown) => (UUID.test(s(x)) ? s(x) : null);
  return {
    purchaseCompanyId: id(o.purchaseCompanyId), purchaseCompanyName: s(o.purchaseCompanyName) || null,
    salesCompanyId: id(o.salesCompanyId), salesCompanyName: s(o.salesCompanyName) || null,
    notifyParty: readPartyLink(o.notifyParty), importer: readPartyLink(o.importer), exporter: readPartyLink(o.exporter),
  };
}

/** The legacy name keys (parties.*) every existing reader uses, filled from the account-linked parties. */
export function partyNamesFromLinks(links: LoadingPartyLinks, previous: Record<string, unknown> = {}) {
  const name = (l: PartyLink | null | undefined) => (l ? (l.companyName || l.accountName).slice(0, 240) : "");
  return {
    ...previous,
    notifyParty: name(links.notifyParty) || s(previous.notifyParty),
    notifyPartyCompanyId: links.notifyParty?.companyId || s(previous.notifyPartyCompanyId),
    consignee: name(links.importer) || s(previous.consignee),
    shipper: name(links.exporter) || s(previous.shipper),
  };
}

/** Every company that must belong to its account: [accountId, companyId, label] (DR / CR are checked by the caller). */
export function linkedPartyChecks(links: LoadingPartyLinks): Array<[string, string, PartyRole]> {
  return PARTY_ROLES.flatMap((role) => {
    const l = links[role];
    return l ? [[l.accountId, l.companyId, role] as [string, string, PartyRole]] : [];
  });
}

export function readTransitStops(payload: Record<string, unknown> | null | undefined): TransitStop[] {
  const p = payload || {};
  const list = Array.isArray(p.transitStops) ? p.transitStops : [];
  const stops = list
    .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : {}))
    .map((x) => ({ countryId: s(x.countryId), countryName: s(x.countryName), locationId: s(x.locationId), locationName: s(x.locationName), date: s(x.date).slice(0, 10), ...(s(x.mode) ? { mode: s(x.mode) } : {}) }))
    .filter((x) => x.countryName || x.locationName);
  if (stops.length) return stops.slice(0, 10);
  // older entries / the booking itself: one flat transit
  const flat = { countryId: s(p.transitCountryId), countryName: s(p.transitCountry), locationId: s(p.transitLocationId), locationName: s(p.transitPort), date: s(p.transitDate).slice(0, 10), ...(s(p.transitMode) ? { mode: s(p.transitMode) } : {}) };
  return flat.countryName || flat.locationName ? [flat] : [];
}

/** The booking's transit (Purchase Booking keeps one transit stop) — the default for a new loading. */
export function bookingTransitStops(form: Record<string, unknown> | null | undefined): TransitStop[] {
  const f = form || {};
  if (s(f.hasTransit) !== "yes" && !s(f.transitCountry)) return [];
  return readTransitStops({ transitCountryId: f.transitCountryId, transitCountry: f.transitCountry, transitLocationId: f.transitLocationId, transitPort: f.transitPort, transitDate: f.transitDate, transitMode: f.transitMode });
}

/** report_payload keys for the stops: the full list plus the flat first stop older readers know. */
export function transitPayload(stops: TransitStop[]) {
  const clean = stops.filter((x) => x.countryName || x.locationName).slice(0, 10);
  const first = clean[0];
  return {
    transitStops: clean,
    transitCountry: first?.countryName || "", transitCountryId: first?.countryId || "",
    transitPort: first?.locationName || "", transitLocationId: first?.locationId || "", transitDate: first?.date || "",
  };
}

/** "Loading → Transit … → Receiving" text for lists and prints. */
export function routeText(loading: string, stops: TransitStop[], receiving: string) {
  return [loading, ...stops.map((x) => x.locationName || x.countryName), receiving].filter(Boolean).join(" → ");
}

/** DR = the booking's purchase account (else the first goods line's), CR = its sales account — numbers as stored. */
export function bookingAccountNumbers(formData: unknown) {
  const data = parseJsonish(formData) || {};
  const form = data.form || {};
  const lines: any[] = Array.isArray(data.goodsEntries) ? data.goodsEntries : [];
  const dr = s(form.purchaseAccountNumber) || s(form.purchaseAccountNo) || s(lines.find((g) => s(g?.purchaseAccountNo))?.purchaseAccountNo);
  const cr = s(form.salesAccountNumber) || s(form.salesAccountNo);
  return { dr, cr };
}
