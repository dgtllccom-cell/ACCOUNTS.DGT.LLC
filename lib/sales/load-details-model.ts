/**
 * Sales Loading — Load Details Form (owner developer brief "Sales Loading", Dec 2026).
 * Framework-free rules shared by the screen and the API: step validation, container format, the running
 * contract / loaded / balance ledger, edit limits and "copy shipping". Loading never posts to the ledger and
 * never takes money (brief §9): nothing here reads or writes amounts.
 */

import { carrierKeyOf } from "@/lib/loading/carrier-name";
import { PARTY_ROLES, partyNamesFromLinks, readPartyLinks, type PartyLink, type PartyRole } from "@/lib/purchases/loading-party-links";

export const SALES_TRANSPORT_MODES = ["By Sea", "By Road", "By Train", "By Air"] as const;
export type SalesTransportMode = (typeof SALES_TRANSPORT_MODES)[number];
/** Container size / type options of the brief (§4). Stored in sales_loading_records.container_type. */
export const SALES_CONTAINER_SIZES = ["20 FT", "40 FT", "40 FT HC", "LCL / Loose"] as const;
export const MAX_ENTRY_COUNT = 5;

/** By Sea container: 4 letters + 7 digits (ISO 6346 shape, e.g. CAAU8020851), upper case, no spaces. */
export const SEA_CONTAINER_RE = /^[A-Z]{4}\d{7}$/;
export const normalizeContainerNo = (value: string) => String(value ?? "").toUpperCase().replace(/[\s-]+/g, "");
export const isSeaContainerNo = (value: string) => SEA_CONTAINER_RE.test(normalizeContainerNo(value));

export type LoadStep1 = {
  entryCount: number;
  loadingCountry: string; loadingCountryId: string; loadingPort: string; loadingLocationId: string;
  receivedCountry: string; receivedCountryId: string; receivedPort: string; receivedLocationId: string;
  loadingDate: string; receivedDate: string;
  /** how each part goes; empty = the transport mode of the loading */
  loadingMode: string; receivingMode: string;
  transportMode: SalesTransportMode | "";
  /** the paper's number: B/L by sea, air waybill, bilty or rail reference on the other ways */
  bl: string; blDate: string; vessel: string; voyage: string;
  /** the name of what carries it when it is not a ship */
  aircraftName: string; flight: string; trainName: string; truckName: string; vehicle: string; driver: string; driverMobile: string; transportCompany: string;
  /** Notify Party, Importer and Exporter of this loading: an account and one of its companies */
  partyLinks: Partial<Record<PartyRole, PartyLink | null>>;
  /** names typed on older loadings, kept until a linked party replaces them */
  oldParties: { notifyParty: string; notifyPartyCompanyId: string; consignee: string; shipper: string };
  shippingLine: string; shippingLineId: string;
  departureDate: string; expectedArrival: string; transportRemarks: string;
};

export type LoadContainerDraft = {
  line: number; quantity: string; containerNo: string; size: string; seal: string;
  gross: string; tare: string; net: string; note: string;
};

/** One problem, as an i18n key (namespace sld.*) + English fallback + the field it belongs to. */
export type LoadIssue = { field: string; key: string; fallback: string; container?: number; values?: Record<string, string | number> };

const num = (v: unknown) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : NaN; };
const blank = (v: unknown) => !String(v ?? "").trim();

export function emptyStep1(): LoadStep1 {
  return {
    entryCount: 1, loadingCountry: "", loadingCountryId: "", loadingPort: "", loadingLocationId: "",
    receivedCountry: "", receivedCountryId: "", receivedPort: "", receivedLocationId: "",
    loadingDate: "", receivedDate: "", loadingMode: "", receivingMode: "", transportMode: "By Sea", bl: "", blDate: "", vessel: "", voyage: "",
    aircraftName: "", flight: "", trainName: "", truckName: "", vehicle: "", driver: "", driverMobile: "", transportCompany: "",
    partyLinks: {}, oldParties: { notifyParty: "", notifyPartyCompanyId: "", consignee: "", shipper: "" },
    shippingLine: "", shippingLineId: "", departureDate: "", expectedArrival: "", transportRemarks: "",
  };
}

export function emptyContainer(line = 0, size = "40 FT"): LoadContainerDraft {
  return { line, quantity: "", containerNo: "", size, seal: "", gross: "", tare: "", net: "", note: "" };
}

export const isSea = (mode: string) => mode === "By Sea";

/** Step 1 (§3): routing, dates, transport. B/L number, B/L date and vessel are required only By Sea. */
export function validateStep1(s: LoadStep1): LoadIssue[] {
  const out: LoadIssue[] = [];
  if (!(s.entryCount >= 1 && s.entryCount <= MAX_ENTRY_COUNT)) out.push({ field: "entryCount", key: "sld.e_entry_count", fallback: "Entry count must be 1 to 5" });
  if (blank(s.loadingCountry)) out.push({ field: "loadingCountry", key: "sld.e_loading_country", fallback: "Select the loading country" });
  if (blank(s.loadingPort)) out.push({ field: "loadingPort", key: "sld.e_loading_port", fallback: "Select the loading port" });
  if (blank(s.receivedCountry)) out.push({ field: "receivedCountry", key: "sld.e_received_country", fallback: "Select the receiving country" });
  if (blank(s.receivedPort)) out.push({ field: "receivedPort", key: "sld.e_received_port", fallback: "Select the receiving port" });
  if (blank(s.loadingDate)) out.push({ field: "loadingDate", key: "sld.e_loading_date", fallback: "Enter the loading date" });
  if (s.receivedDate && s.loadingDate && s.receivedDate < s.loadingDate) out.push({ field: "receivedDate", key: "sld.e_received_before", fallback: "Receiving date cannot be before the loading date" });
  if (!SALES_TRANSPORT_MODES.includes(s.transportMode as SalesTransportMode)) out.push({ field: "transportMode", key: "sld.e_transport_mode", fallback: "Select the transport mode" });
  if (isSea(s.transportMode)) {
    if (blank(s.bl)) out.push({ field: "bl", key: "sld.e_bl", fallback: "Enter the B/L number" });
    if (blank(s.blDate)) out.push({ field: "blDate", key: "sld.e_bl_date", fallback: "Enter the B/L date" });
    if (blank(s.vessel)) out.push({ field: "vessel", key: "sld.e_vessel", fallback: "Enter the vessel name" });
  }
  if (s.departureDate && s.expectedArrival && s.expectedArrival < s.departureDate) out.push({ field: "expectedArrival", key: "sld.e_arrival_before", fallback: "Expected arrival cannot be before departure" });
  return out;
}

export type ContainerContext = {
  transportMode: string;
  /** Remaining to load per goods line BEFORE this save (in edit mode: remaining + the old quantity of the edited loading). */
  remainingByLine: ReadonlyMap<number, number>;
  /** Container numbers already used by OTHER loadings (all bills). */
  takenContainers: ReadonlySet<string>;
};

/** Step 2 (§4): quantity, container, seal, weights — one list of every problem (shown in one red box; the server repeats it). */
export function validateContainers(containers: LoadContainerDraft[], ctx: ContainerContext): LoadIssue[] {
  const out: LoadIssue[] = [];
  const usedByLine = new Map<number, number>();
  const seen = new Set<string>();
  containers.forEach((c, i) => {
    const n = i + 1;
    const qty = num(c.quantity);
    if (!(qty > 0)) out.push({ field: "quantity", container: n, key: "sld.e_quantity", fallback: "Enter a quantity above 0" });
    else usedByLine.set(c.line, (usedByLine.get(c.line) ?? 0) + qty);
    const no = normalizeContainerNo(c.containerNo);
    if (!no) out.push({ field: "containerNo", container: n, key: "sld.e_container", fallback: "Enter the container number" });
    else {
      if (isSea(ctx.transportMode) && c.size !== "LCL / Loose" && !SEA_CONTAINER_RE.test(no)) out.push({ field: "containerNo", container: n, key: "sld.e_container_format", fallback: "Container number must be 4 letters + 7 digits (e.g. CAAU8020851)" });
      if (seen.has(no)) out.push({ field: "containerNo", container: n, key: "sld.e_container_twice", fallback: "The same container is entered twice in this loading" });
      else if (ctx.takenContainers.has(no)) out.push({ field: "containerNo", container: n, key: "sld.e_container_used", fallback: "This container is already used in an earlier loading" });
      seen.add(no);
    }
    if (!SALES_CONTAINER_SIZES.includes(c.size as (typeof SALES_CONTAINER_SIZES)[number])) out.push({ field: "size", container: n, key: "sld.e_size", fallback: "Select the container size / type" });
    if (blank(c.seal)) out.push({ field: "seal", container: n, key: "sld.e_seal", fallback: "Enter the seal number" });
    const gross = num(c.gross), tare = num(c.tare || "0"), net = num(c.net);
    if (!(gross > 0)) out.push({ field: "gross", container: n, key: "sld.e_gross", fallback: "Enter the gross weight" });
    if (!(net > 0)) out.push({ field: "net", container: n, key: "sld.e_net", fallback: "Enter the net weight" });
    if (!(tare >= 0)) out.push({ field: "tare", container: n, key: "sld.e_tare", fallback: "Tare weight cannot be negative" });
    if (gross > 0 && net > 0 && tare >= 0 && Math.abs(gross - tare - net) > 0.001) out.push({ field: "net", container: n, key: "sld.e_weights", fallback: "Gross − tare must equal net" });
  });
  for (const [line, used] of usedByLine) {
    const remaining = ctx.remainingByLine.get(line) ?? 0;
    if (used - remaining > 1e-8) out.push({ field: "quantity", key: "sld.e_over_remaining", fallback: "Total quantity is more than Remaining to Load ({remaining})", values: { remaining: round(remaining) } });
  }
  return out;
}

export const round = (n: number, dp = 3) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Net = gross − tare, used to pre-fill net while typing (still editable). */
export function suggestNet(gross: string, tare: string) {
  const g = num(gross), t = num(tare || "0");
  return g > 0 && t >= 0 && g - t > 0 ? String(round(g - t)) : "";
}

/** Goods weight (information only, §4): quantity × (gross per unit − empty per unit). */
export function goodsWeight(quantity: number, grossPerUnit: number, emptyPerUnit = 0) {
  return quantity > 0 && grossPerUnit > 0 ? round(quantity * Math.max(0, grossPerUnit - emptyPerUnit)) : 0;
}

export type LedgerRecord = { id: string; entry_no: string | number; loading_date: string; container_number: string; goods: { line: number; quantity: number }[] };
export type LedgerRow = { id: string; entryNo: string; date: string; container: string; quantity: number; balanceAfter: number };

export const loadingNo = (entryNo: string | number | null | undefined) => entryNo == null || entryNo === "" ? "–" : `LE-${String(entryNo).padStart(6, "0")}`;
const recordQty = (r: { goods: { quantity: number }[] }) => r.goods.reduce((t, g) => t + (Number(g.quantity) || 0), 0);

/** §5: Loaded = sum of all loading rows; Remaining = contract − loaded; Pending (0) / Partial / Loaded (remaining 0). */
export function billTotals(contract: number, records: { goods: { quantity: number }[] }[]) {
  const loaded = round(records.reduce((t, r) => t + recordQty(r), 0));
  const remaining = round(Math.max(0, contract - loaded));
  const percent = contract > 0 ? Math.min(100, Math.round((loaded / contract) * 100)) : 0;
  const status: "pending" | "partial" | "loaded" = loaded <= 0 ? "pending" : remaining <= 1e-8 ? "loaded" : "partial";
  return { contract: round(contract), loaded, remaining, percent, status };
}

/** The entries popup (§5): contract first, then each loading oldest → newest with the balance after it. */
export function billLedger(contract: number, records: LedgerRecord[]): LedgerRow[] {
  let balance = contract;
  return [...records]
    .sort((a, b) => (a.loading_date < b.loading_date ? -1 : a.loading_date > b.loading_date ? 1 : (Number(a.entry_no) || 0) - (Number(b.entry_no) || 0)))
    .map((r) => {
      const q = recordQty(r);
      balance = round(balance - q);
      return { id: r.id, entryNo: loadingNo(r.entry_no), date: String(r.loading_date).slice(0, 10), container: r.container_number, quantity: round(q), balanceAfter: balance };
    });
}

/** Remaining per goods line; with `exceptId`, that loading counts as free again (edit mode, §7: limit = remaining + old quantity). */
export function remainingByLine(goods: { line: number; quantity: number }[], records: { id: string; goods: { line: number; quantity: number }[] }[], exceptId?: string) {
  const used = new Map<number, number>();
  for (const r of records) {
    if (exceptId && r.id === exceptId) continue;
    for (const g of r.goods) used.set(g.line, (used.get(g.line) ?? 0) + (Number(g.quantity) || 0));
  }
  return new Map(goods.map((g) => [g.line, round(Math.max(0, g.quantity - (used.get(g.line) ?? 0)))]));
}

type StoredDetails = Record<string, unknown>;
const s = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** "New loading (copy shipping)" (§7): B/L, vessel, voyage, line and ports copied; container, seal, quantity, weights empty. */
export function copyShipping(details: StoredDetails, loadingDate: string, receivedDate?: string | null): LoadStep1 {
  const mode = s(details.transportMode), links = readPartyLinks(details.partyLinks);
  return {
    ...emptyStep1(),
    loadingCountry: s(details.loadingCountry), loadingCountryId: s(details.loadingCountryId), loadingPort: s(details.loadingPort), loadingLocationId: s(details.loadingLocationId),
    receivedCountry: s(details.receivedCountry), receivedCountryId: s(details.receivedCountryId), receivedPort: s(details.receivedPort), receivedLocationId: s(details.receivedLocationId),
    loadingMode: s(details.loadingMode), receivingMode: s(details.receivingMode),
    loadingDate: String(loadingDate ?? "").slice(0, 10), receivedDate: String(receivedDate ?? "").slice(0, 10),
    transportMode: (SALES_TRANSPORT_MODES as readonly string[]).includes(mode) ? (mode as SalesTransportMode) : "By Sea",
    bl: s(details.bl), blDate: s(details.blDate), vessel: s(details.vessel), voyage: s(details.voyage),
    aircraftName: s(details.aircraftName), flight: s(details.flight), trainName: s(details.trainName), truckName: s(details.truckName),
    vehicle: s(details.vehicle), driver: s(details.driver), driverMobile: s(details.driverMobile), transportCompany: s(details.transportCompany),
    partyLinks: Object.fromEntries(PARTY_ROLES.map((r) => [r, links[r] ?? null])),
    oldParties: {
      notifyParty: links.notifyParty ? "" : s(details.notifyParty), notifyPartyCompanyId: links.notifyParty ? "" : s(details.notifyPartyCompanyId),
      consignee: links.importer ? "" : s(details.consignee), shipper: links.exporter ? "" : s(details.shipper),
    },
    shippingLine: s(details.shippingLine), shippingLineId: s(details.shippingLineId),
    departureDate: s(details.departureDate), expectedArrival: s(details.expectedArrival), transportRemarks: s(details.transportRemarks),
  };
}

/** Edit mode (§7): the saved loading back into the two steps. */
export function draftFromRecord(record: { container_number: string; container_type: string; loading_date: string; received_date: string | null; details: StoredDetails; goods: { line: number; quantity: number; gross: number; net: number }[] }) {
  const step1 = copyShipping(record.details, record.loading_date, record.received_date);
  const g = record.goods[0] ?? { line: 0, quantity: 0, gross: 0, net: 0 };
  const container: LoadContainerDraft = {
    line: g.line, quantity: String(g.quantity ?? ""), containerNo: record.container_number, size: record.container_type,
    seal: s(record.details.seal), gross: String(g.gross ?? ""), tare: s(record.details.tare), net: String(g.net ?? ""), note: s(record.details.remarks),
  };
  return { step1: { ...step1, entryCount: 1 }, containers: [container] };
}

/** API payload of one container (the existing POST /api/erp/sales/loading shape, extended by the brief's fields). */
export function containerPayload(step1: LoadStep1, c: LoadContainerDraft) {
  // only the fields of the chosen way: a loading by air must not keep the ship of the booking
  const by = carrierKeyOf(step1.transportMode), on = (k: typeof by, v: string) => (by === k ? v.trim() : "");
  return {
    aircraftName: on("aircraft", step1.aircraftName), flight: on("aircraft", step1.flight), awb: on("aircraft", step1.bl),
    trainName: on("train", step1.trainName), rail: on("train", step1.bl),
    truckName: on("truck", step1.truckName), vehicle: on("truck", step1.vehicle), driver: on("truck", step1.driver), driverMobile: on("truck", step1.driverMobile), transportCompany: on("truck", step1.transportCompany),
    partyLinks: step1.partyLinks, parties: partyNamesFromLinks(step1.partyLinks, step1.oldParties),
    containerNumber: normalizeContainerNo(c.containerNo), containerType: c.size, loadingDate: step1.loadingDate, receivedDate: step1.receivedDate || null,
    loadingCountry: step1.loadingCountry, loadingPort: step1.loadingPort, receivedCountry: step1.receivedCountry, receivedPort: step1.receivedPort,
    loadingCountryId: step1.loadingCountryId, loadingLocationId: step1.loadingLocationId, receivedCountryId: step1.receivedCountryId, receivedLocationId: step1.receivedLocationId,
    loadingMode: step1.loadingMode, receivingMode: step1.receivingMode,
    transportMode: step1.transportMode, bl: step1.bl.trim(), blDate: step1.blDate, vessel: on("vessel", step1.vessel), voyage: on("vessel", step1.voyage),
    shippingLine: on("vessel", step1.shippingLine), shippingLineId: on("vessel", step1.shippingLineId), departureDate: step1.departureDate, expectedArrival: step1.expectedArrival,
    transportRemarks: step1.transportRemarks, seal: c.seal.trim(), tare: c.tare ? String(round(num(c.tare))) : "", remarks: c.note,
    items: [{ line: c.line, quantity: num(c.quantity), gross: num(c.gross), net: num(c.net) }],
  };
}
