/**
 * The four transport entries of the Shipping Line: BL Entry (sea), Truck Entry (road), Air Entry (air) and Train Entry (rail).
 * One table (shipping_bl_records), one register and one form; this file says what is different per way: words, fields and where a
 * field is kept. The way itself is `report_payload.shippingType`, which the BL form always wrote ("By Sea" when nothing was chosen),
 * so no migration is needed and an older "By Road" / "By Air" record already stands in the right register.
 *
 * Columns shared by all ways:  bl_number = the transport document · shipping_line_name = the carrier · container_number = container,
 * truck or wagon · voyage_number = voyage, flight or train · loading_port / discharge_port = from / to · etd / eta.
 * Fields only one way has are kept in `report_payload.transport`.
 */
import { calculateBlGoodsItem, roundPrecision, type BlGoodsItem } from "@/lib/shipping/entry-goods";
import type { OptionKind } from "@/lib/master-data/option-masters-client";
import { type EntryParties, type EntryRoute } from "@/lib/shipping/entry-route";
import { containerOf, transportPlan, type TransportPart, type Way } from "@/lib/clearing/transport-plan";

type Rec = Record<string, any>;
export const ENTRY_MODES = ["sea", "road", "air", "rail"] as const;
export type EntryMode = (typeof ENTRY_MODES)[number];
/** A text of lib/i18n/ui.ts: key and English fallback. */
export type Word = readonly [key: string, english: string];

export const ENTRY_STATUSES = ["draft", "booked", "in_transit", "arrived", "cleared", "delivered", "cancelled"] as const;
export const statusWord = (s: string): Word => [`slstage.status_${s}`, s.replace(/_/g, " ")];

export type EntryForm = ReturnType<typeof emptyEntryForm>;
export type FormKey = keyof EntryForm;
export type EntryField = { key: FormKey; word: Word; type?: "text" | "date" | "number" | "tel" | "select" | "carrier"; options?: ReadonlyArray<{ value: string; word: Word }>; ltr?: boolean; must?: boolean; auto?: boolean;
  /** chosen from this list of Settings, where "+ New" adds a name */ master?: OptionKind };

/** Kept in report_payload.transport */
export const EXTRA_KEYS = ["trailerNo", "driverName", "driverPhone", "borderPoint", "carriedContainer", "hawbNo", "pieces", "chargeableWeight"] as const satisfies readonly FormKey[];

const CONTAINER_TYPES = [
  { value: "Dry Container 20FT", word: ["ble.opt_dry_container_20ft", "Dry Container 20FT"] },
  { value: "Dry Container 40FT", word: ["ble.opt_dry_container_40ft", "Dry Container 40FT"] },
  { value: "Reefer Container 40FT", word: ["ble.opt_reefer_container_40ft", "Reefer Container 40FT"] },
] as const;
const TRUCK_TYPES = [
  { value: "22 Wheeler", word: ["tent.wheeler_22", "22 Wheeler"] },
  { value: "10 Wheeler", word: ["tent.wheeler_10", "10 Wheeler"] },
] as const;
const depart: EntryField = { key: "etd", word: ["tent.departure_date", "Departure Date"], type: "date" };
const arrive: EntryField = { key: "eta", word: ["tent.arrival_date", "Arrival Date"], type: "date" };
const seal: EntryField = { key: "sealNumber", word: ["ble.lbl_seal_number", "Seal Number"], ltr: true };

export type ModeConfig = {
  mode: EntryMode; way: Way; href: string;
  /** report_payload.shippingType: the value written, and every value that is read as this way */
  stored: string; aliases: readonly string[];
  /** prefix of the number made for an entry saved without one */
  prefix: string; bookingType: string;
  title: Word; formTitle: Word; newEntry: Word; search: Word; empty: Word; step: Word; vehicle: Word;
  carrier: EntryField; doc: EntryField; fields: readonly EntryField[]; from: EntryField; to: EntryField;
};

export const MODES: Record<EntryMode, ModeConfig> = {
  sea: {
    mode: "sea", way: "by_sea", href: "/dashboard/shipping-line/bl-entry", stored: "By Sea", aliases: ["By Sea", "by_sea"], prefix: "BL", bookingType: "Shipping Line",
    title: ["bler.title", "Bill of Lading Register"], formTitle: ["ble.title", "Bill of Lading (B/L)"], newEntry: ["bler.new_entry", "New B/L Entry"], search: ["bler.search_ph", "Search B/L, container, vessel..."],
    empty: ["bler.empty", "No B/L records found."], step: ["ble.step2_label", "2) BL Entry"], vehicle: ["bler.col_vessel_voyage", "Vessel / Voyage"],
    carrier: { key: "shippingLineName", word: ["bler.col_shipping_line", "Shipping Line"], type: "carrier", must: true },
    doc: { key: "blNumber", word: ["ble.lbl_bl_no", "BL No"], ltr: true, auto: true },
    fields: [
      { key: "vesselName", word: ["ble.lbl_vessel_name", "Vessel Name"], master: "vessel_name" }, { key: "voyageNumber", word: ["ble.lbl_voyage_number", "Voyage Number"], ltr: true },
      { key: "containerNumber", word: ["ble.lbl_container_numbers", "Container Numbers"], ltr: true }, seal, { key: "containerType", word: ["ble.lbl_container_type", "Container Type"], type: "select", options: CONTAINER_TYPES },
    ],
    from: { key: "loadingPort", word: ["ble.lbl_port_of_loading", "Port of Loading"] }, to: { key: "dischargePort", word: ["ble.lbl_port_of_discharge", "Port of Discharge"] },
  },
  road: {
    mode: "road", way: "by_road", href: "/dashboard/shipping-line/truck-entry", stored: "By Road", aliases: ["By Road", "by_road"], prefix: "TRK", bookingType: "Transport Company",
    title: ["tent.title_road", "Truck Entry Register"], formTitle: ["tent.form_road", "Truck Waybill"], newEntry: ["tent.new_road", "New Truck Entry"], search: ["tent.search_road", "Search waybill, truck, driver..."],
    empty: ["tent.empty_road", "No truck entry yet. Press New Truck Entry to write the first one."], step: ["tent.step_road", "2) Truck Entry"], vehicle: ["tent.vehicle_road", "Truck / Driver"],
    carrier: { key: "shippingLineName", word: ["tent.carrier_road", "Transport Company"], must: true, master: "transport_company" },
    doc: { key: "blNumber", word: ["tent.doc_road", "Truck Waybill / CMR No."], ltr: true, auto: true },
    fields: [
      { key: "containerNumber", word: ["tent.truck_no", "Truck No."], ltr: true, must: true }, { key: "trailerNo", word: ["tent.trailer_no", "Trailer No."], ltr: true },
      { key: "driverName", word: ["tent.driver_name", "Driver Name"] }, { key: "driverPhone", word: ["tent.driver_phone", "Driver Phone"], type: "tel", ltr: true },
      { key: "containerType", word: ["tent.truck_type", "Truck Type"], type: "select", options: TRUCK_TYPES, master: "truck_type" }, { key: "borderPoint", word: ["tent.border_point", "Border Crossing"] },
      { key: "carriedContainer", word: ["ble.gt_container_no", "Container No"], ltr: true }, seal,
    ],
    from: { key: "loadingPort", word: ["tent.from_road", "From (Place / Border)"] }, to: { key: "dischargePort", word: ["tent.to_road", "To (Place / Border)"] },
  },
  air: {
    mode: "air", way: "by_air", href: "/dashboard/shipping-line/air-entry", stored: "By Air", aliases: ["By Air", "by_air"], prefix: "AWB", bookingType: "Airline",
    title: ["tent.title_air", "Air Entry Register"], formTitle: ["tent.form_air", "Airway Bill"], newEntry: ["tent.new_air", "New Air Entry"], search: ["tent.search_air", "Search airway bill, airline, flight..."],
    empty: ["tent.empty_air", "No air entry yet. Press New Air Entry to write the first one."], step: ["tent.step_air", "2) Air Entry"], vehicle: ["tent.vehicle_air", "Flight / Pieces"],
    carrier: { key: "shippingLineName", word: ["tent.carrier_air", "Airline"], must: true, master: "airline" },
    doc: { key: "blNumber", word: ["tent.doc_air", "Master Airway Bill No. (MAWB)"], ltr: true, auto: true },
    fields: [
      { key: "hawbNo", word: ["tent.hawb_no", "House Airway Bill No. (HAWB)"], ltr: true }, { key: "voyageNumber", word: ["tent.flight_no", "Flight No."], ltr: true, must: true },
      { key: "pieces", word: ["tent.pieces", "Pieces"], type: "number", ltr: true }, { key: "chargeableWeight", word: ["tent.chargeable_weight", "Chargeable Weight (KG)"], type: "number", ltr: true },
    ],
    from: { key: "loadingPort", word: ["tent.from_air", "Airport of Departure"] }, to: { key: "dischargePort", word: ["tent.to_air", "Airport of Arrival"] },
  },
  rail: {
    mode: "rail", way: "by_rail", href: "/dashboard/shipping-line/train-entry", stored: "By Rail", aliases: ["By Rail", "by_rail"], prefix: "RWB", bookingType: "Rail Operator",
    title: ["tent.title_rail", "Train Entry Register"], formTitle: ["tent.form_rail", "Rail Waybill"], newEntry: ["tent.new_rail", "New Train Entry"], search: ["tent.search_rail", "Search rail waybill, train, wagon..."],
    empty: ["tent.empty_rail", "No train entry yet. Press New Train Entry to write the first one."], step: ["tent.step_rail", "2) Train Entry"], vehicle: ["tent.vehicle_rail", "Train / Wagon"],
    carrier: { key: "shippingLineName", word: ["tent.carrier_rail", "Rail Operator"], must: true, master: "rail_operator" },
    doc: { key: "blNumber", word: ["tent.doc_rail", "Rail Waybill No."], ltr: true, auto: true },
    fields: [
      { key: "voyageNumber", word: ["tent.train_no", "Train No."], ltr: true }, { key: "containerNumber", word: ["tent.wagon_no", "Wagon No."], ltr: true, must: true },
      { key: "carriedContainer", word: ["ble.gt_container_no", "Container No"], ltr: true }, seal,
    ],
    from: { key: "loadingPort", word: ["tent.from_rail", "Departure Station"] }, to: { key: "dischargePort", word: ["tent.to_rail", "Arrival Station"] },
  },
};
/** Every field of the way's own step, in the order it is written. */
export const wayFields = (m: ModeConfig): EntryField[] => [m.doc, m.carrier, ...m.fields, m.from, m.to, depart, arrive];

/** The way of a saved record. Everything that is not clearly road, air or rail is a sea BL, as it always was. */
export function modeOf(record: Rec | null | undefined): EntryMode {
  const v = String(record?.report_payload?.shippingType ?? "").trim();
  return ENTRY_MODES.find((m) => MODES[m].aliases.includes(v)) ?? "sea";
}

/** The PostgREST `or` filter that keeps one way only. */
export function modeFilter(mode: EntryMode): string {
  const list = (names: readonly string[]) => `(${names.map((n) => `"${n}"`).join(",")})`, col = "report_payload->>shippingType";
  if (mode !== "sea") return `${col}.in.${list(MODES[mode].aliases)}`;
  return `${col}.is.null,${col}.not.in.${list(ENTRY_MODES.filter((m) => m !== "sea").flatMap((m) => MODES[m].aliases))}`;
}

/** A record made for a Business purchase, sale or loading. It never belongs in a Shipping register. */
export const isBusinessLinked = (r: Rec) => Boolean(r.purchase_order_id || r.sales_order_id || r.loading_record_id);

/* ---------------------------------------------------------------- state of the work */

export type Tone = "red" | "yellow" | "done";
const NOT_STARTED = new Set(["", "draft", "booked", "pending"]), FINISHED = new Set(["delivered", "completed", "closed", "cancelled"]);
export function toneOf(status: string | null | undefined): Tone {
  const s = String(status ?? "").trim().toLowerCase();
  return NOT_STARTED.has(s) ? "red" : FINISHED.has(s) ? "done" : "yellow";
}
const ORDER: Record<Tone, number> = { red: 0, yellow: 1, done: 2 };
/** Not started first, then running, finished at the bottom; inside a group the order stays as it came (newest first). */
export const byWork = <T extends { shipment_status?: string | null }>(rows: readonly T[]): T[] => [...rows].sort((a, b) => ORDER[toneOf(a.shipment_status)] - ORDER[toneOf(b.shipment_status)]);

/* ---------------------------------------------------------------- the form */

const today = () => new Date().toISOString().slice(0, 10);
export function emptyEntryForm(mode: EntryMode = "sea") {
  const bookingCompanyType: string = MODES[mode].bookingType;
  return {
    id: "", countryId: "", countryBranchId: "", cityBranchId: "", ledgerId: "", orderId: "", orderNo: "", orderPart: "",
    shippingLineId: "", shippingLineName: "", clearingAgentId: "", blNumber: "", containerNumber: "", vesselName: "", voyageNumber: "", loadingPort: "", dischargePort: "",
    // dates are written by the user: a date nobody chose must not stand in the register
    eta: "", etd: "", shipmentStatus: "draft", accountNumber: "", debit: "0", credit: "0", currencyCode: "USD", customerName: "", customerAccountNo: "", shipmentType: "Import",
    importer: "", exporter: "", notifyParty: "", bookingNo: "", bookingCompanyType, bookingCompanyName: "", bookingDate: "", issueDate: today(), issueSerial: "", blType: "New BL",
    routeCountry: "", containerType: "", sealNumber: "", carrierRemarks: "",
    trailerNo: "", driverName: "", driverPhone: "", borderPoint: "", carriedContainer: "", hawbNo: "", pieces: "", chargeableWeight: "",
  };
}

const str = (v: unknown) => (v == null ? "" : String(v)), day = (v: unknown) => str(v).slice(0, 10);

/** A saved record as the form shows it. A value that was never written stays empty. */
export function formFromRecord(r: Rec): EntryForm {
  const mode = modeOf(r), p: Rec = r.report_payload || {}, b: Rec = p.booking || {}, c: Rec = p.containerLoading || {}, x: Rec = p.transport || {}, blank = emptyEntryForm(mode);
  return {
    ...blank,
    id: str(r.id), countryId: str(r.country_id), countryBranchId: str(r.country_branch_id), cityBranchId: str(r.city_branch_id), ledgerId: str(r.ledger_id),
    orderId: str(p.orderId), orderNo: str(p.orderNo), orderPart: str(p.orderPart),
    shippingLineId: str(r.shipping_line_id), shippingLineName: str(r.shipping_line_name), clearingAgentId: str(r.clearing_agent_id), blNumber: str(r.bl_number), containerNumber: str(r.container_number),
    vesselName: str(r.vessel_name), voyageNumber: str(r.voyage_number), loadingPort: str(r.loading_port), dischargePort: str(r.discharge_port), eta: day(r.eta), etd: day(r.etd),
    shipmentStatus: r.shipment_status || "draft", accountNumber: str(r.account_number), debit: String(r.debit ?? 0), credit: String(r.credit ?? 0), currencyCode: r.currency_code || "USD",
    customerName: str(p.customerName), customerAccountNo: str(p.customerAccountNo), shipmentType: p.shipmentType || "Import", importer: str(p.importer), exporter: str(p.exporter), notifyParty: str(p.notifyParty),
    bookingNo: str(b.bookingNo), bookingCompanyType: b.bookingCompanyType || blank.bookingCompanyType, bookingCompanyName: str(b.bookingCompanyName), bookingDate: day(b.bookingDate),
    issueDate: day(b.issueDate), issueSerial: str(b.issueSerial), blType: b.blType || "New BL", routeCountry: str(b.routeCountry),
    containerType: str(c.containerType), sealNumber: str(c.sealNumber), carrierRemarks: str(p.carrierRemarks ?? c.carrierRemarks),
    ...Object.fromEntries(EXTRA_KEYS.map((k) => [k, str(x[k])])),
  };
}

export function totalsOf(items: readonly BlGoodsItem[]) {
  const sum = (k: "totalGrossWeight" | "netWeight" | "finalAmount") => roundPrecision(items.reduce((n, i) => n + (Number(i[k]) || 0), 0), 2);
  return { totalKgs: sum("totalGrossWeight"), netWeight: sum("netWeight"), finalAmount: sum("finalAmount") };
}

/** The first thing that keeps the entry from being saved, with the step it is written in. */
export function problemOf(mode: EntryMode, f: EntryForm): { step: 1 | 2; word: Word; name?: Word; /** a draft may be saved with this still open */ later?: true } | null {
  if (!f.importer.trim()) return { step: 1, word: ["ble.err_importer", "Please enter or select a valid Importer."] };
  if (!f.exporter.trim()) return { step: 1, word: ["ble.err_exporter", "Please enter or select a valid Exporter."] };
  const open = wayFields(MODES[mode]).find((x) => x.must && f[x.key].trim().length < (x.key === "shippingLineName" ? 2 : 1));
  if (open) return { step: 2, word: ["tent.err_must", "Write this field before saving: {name}"], name: open.word, later: true };
  if (f.blNumber.trim().length === 1) return { step: 2, word: ["tent.err_must", "Write this field before saving: {name}"], name: MODES[mode].doc.word };
  if (f.eta && f.etd && f.eta < f.etd) return { step: 2, word: ["ble.err_eta_etd", "ETA (Arrival Date) must be on or after ETD (Departure Date)"] };
  return null;
}

/**
 * What the form sends. `before` is the record that is being changed: the carrier and vessel names come from the server in the reader's
 * language, so a name the user did not touch is not sent back (it would replace the original spelling), nor is an untouched status.
 */
export function bodyFromForm(mode: EntryMode, f: EntryForm, goodsItems: readonly BlGoodsItem[], before?: Rec | null, extra?: { route?: EntryRoute; partyLinks?: EntryParties; bilty?: Record<string, unknown> }): Rec {
  const m = MODES[mode], own = new Set(wayFields(m).map((x) => x.key)), only = (k: FormKey) => (own.has(k) && f[k].trim() ? f[k].trim() : null), totals = totalsOf(goodsItems), hadGoods = Boolean(before?.report_payload?.goodsItems?.length);
  const currency = goodsItems[0]?.currency2 || f.currencyCode || "USD", untouched = (k: FormKey, column: string) => Boolean(before) && f[k] === str(before?.[column]);
  return {
    ...(before ? { id: f.id } : f.blNumber.trim() ? {} : { autoNumber: true }), transportMode: mode,
    countryId: f.countryId || null, countryBranchId: f.countryBranchId || null, cityBranchId: f.cityBranchId || null, ledgerId: f.ledgerId || null, orderId: f.orderId || null,
    shippingLineId: mode === "sea" ? f.shippingLineId || null : null, shippingLineName: untouched("shippingLineName", "shipping_line_name") ? undefined : f.shippingLineName.trim(), clearingAgentId: f.clearingAgentId || null,
    blNumber: f.blNumber.trim() || `${m.prefix}-${Date.now().toString().slice(-9)}`,
    containerNumber: only("containerNumber"), vesselName: untouched("vesselName", "vessel_name") ? undefined : only("vesselName"), voyageNumber: only("voyageNumber"), loadingPort: only("loadingPort"), dischargePort: only("dischargePort"),
    eta: f.eta || null, etd: f.etd || null, shipmentStatus: untouched("shipmentStatus", "shipment_status") ? undefined : f.shipmentStatus, accountNumber: f.accountNumber || null,
    debit: goodsItems.length || hadGoods ? totals.finalAmount : Number(f.debit || 0), credit: Number(f.credit || 0), currencyCode: currency,
    importer: f.importer.trim(), exporter: f.exporter.trim(), notifyParty: f.notifyParty.trim() || null, remarks: f.carrierRemarks.trim() || null,
    reportPayload: {
      shippingType: m.stored, shipmentType: f.shipmentType, customerName: f.customerName, customerAccountNo: f.customerAccountNo, orderId: f.orderId || null, orderNo: f.orderNo || null, orderPart: f.orderPart || null,
      booking: { bookingNo: f.bookingNo, bookingCompanyType: f.bookingCompanyType, bookingCompanyName: f.bookingCompanyName, bookingDate: f.bookingDate, issueDate: f.issueDate, issueSerial: f.issueSerial, ...(mode === "sea" ? { blType: f.blType } : {}), routeCountry: f.routeCountry },
      goodsItems, totalGrossWeight: totals.totalKgs, netWeight: totals.netWeight, grandFinalAmount: totals.finalAmount, currency,
      containerLoading: { containerType: only("containerType") ?? "", sealNumber: only("sealNumber") ?? "" },
      ...(extra?.route ? { route: extra.route } : {}), ...(extra?.partyLinks ? { partyLinks: extra.partyLinks } : {}), ...(extra?.bilty && mode === "road" ? { bilty: extra.bilty } : {}),
      transport: Object.fromEntries(EXTRA_KEYS.filter((k) => own.has(k)).map((k) => [k, f[k].trim()])),
    },
  };
}

/* ---------------------------------------------------------------- customer order */

/** The parts of the customer orders that go this way: one line per part, since one order can need two trucks. */
export function orderParts(orders: readonly Rec[], mode: EntryMode): Array<{ value: string; order: Rec; part: TransportPart }> {
  return orders.flatMap((order) => transportPlan(order).filter((p) => p.way === MODES[mode].way).map((part) => ({ value: `${order.id}|${part.key}`, order, part })));
}

const num = (v: unknown) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };
/** The order's cargo as goods lines. Prices are left out: the value of the goods in an order is not a freight amount. */
export function goodsFromOrder(o: Rec): BlGoodsItem[] {
  return (Array.isArray(o.goods_items) ? (o.goods_items as Rec[]) : []).filter((g) => str(g?.goodsName).trim()).map((g, i) => {
    const qtyNo = num(g.quantity), gross = num(g.grossWeight) || num(g.totalKg), qtyKgs = num(g.kgPerQty) || (qtyNo ? gross / qtyNo : gross);
    const line = { qtyNo, qtyKgs: roundPrecision(qtyKgs, 4), emptyPerBag: num(g.emptyKgPerUnit), priceType: "P/KGs", divideType: "D/KGs", currency1: "USD", rate1: 0, op: "*", currency2: "USD", rate2: 1 };
    const { tons: _tons, ...amounts } = calculateBlGoodsItem(line);
    return {
      id: `order-${o.id}-${i}`, goodsId: g.goodsId || null, goodsVariationId: g.goodsVariationId || null, goodsName: str(g.goodsName), goodsSize: str(g.size), goodsBrand: str(g.brandQuality), goodsOrigin: str(g.originCountry), hsCode: str(g.goodsChsCode),
      allotName: str(g.lotName), warehouseId: g.warehouseId || null, warehouse: str(g.warehouseName), wAccId: null, wAcc: "", qtyName: str(g.unit), ...line, ...amounts, qualityReportStatus: "",
    };
  });
}

/** What the customer order already knows, written over the form. A field the order does not know keeps what the user wrote. */
export function formFromOrder(mode: EntryMode, f: EntryForm, o: Rec, part: TransportPart): EntryForm {
  const c = part.carrier ?? {}, plan = transportPlan(o), move = str(o.movement_type), carried = mode === "road" ? containerOf(o, part) : null;
  const known: Partial<Record<FormKey, unknown>> = {
    orderId: o.id, orderNo: o.order_no, orderPart: part.key, customerName: o.customer_name,
    importer: o.importer_name || o.consignee_name, exporter: o.exporter_name, notifyParty: o.notify_party_name,
    shipmentType: move.includes("transit") ? "Transit" : move === "export" ? "Export" : move === "import" ? "Import" : "",
    loadingPort: part.from, dischargePort: part.to, routeCountry: [o.loading_country_name, o.receiving_country_name].filter(Boolean).join(" / "),
    etd: plan[0]?.key === part.key ? day(o.loading_date || o.expected_loading_date) : "", eta: plan.at(-1)?.key === part.key ? day(o.receiving_date) : "",
    ...(mode === "sea" ? { blNumber: c.blNo, containerNumber: c.containerNo, sealNumber: c.sealNo, vesselName: c.vessel } : {}),
    ...(mode === "road" ? { containerNumber: c.truckNumber, driverName: c.driverName, driverPhone: c.driverMobile, shippingLineName: c.company, containerType: c.vehicleType, carriedContainer: carried?.containerNo, sealNumber: carried?.sealNo } : {}),
    ...(mode === "air" ? { blNumber: c.waybillNo, voyageNumber: c.carriageNo } : {}),
    ...(mode === "rail" ? { blNumber: c.waybillNo, containerNumber: c.carriageNo } : {}),
  };
  return { ...f, ...Object.fromEntries(Object.entries(known).filter(([, v]) => str(v).trim()).map(([k, v]) => [k, str(v)])) };
}
