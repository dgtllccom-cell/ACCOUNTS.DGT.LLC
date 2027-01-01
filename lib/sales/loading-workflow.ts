import { z } from "zod";
import { convertedSalesAmount, getBookingCurrencies } from "@/lib/sales/booking-currencies";
import { parseJsonish } from "@/lib/stock-journal/model";
import {
  LENT_ERR, normalizeTruckNo, parseDestination, parseNumber, storedEntryFields, validateDestination,
  type ExportMode, type LoadingDestination, type LoadingEntryValues, type PanelEntry,
} from "@/lib/loading/entry-model";

export const CONTAINER_TYPES = ["20 FT", "40 FT", "40 FT HC", "LCL / Loose", "20 FT Reefer", "40 FT Reefer", "Reefer Container", "Non Reefer", "Open Top", "Flat Rack", "LCL / Bulk", "Truck"] as const;
const safeText = (length: number) => z.string().trim().max(length).default("");
const measurement = z.number().finite().positive().max(1e12);
// Weights are optional on a loading entry (the panel pre-fills them from the booking); net <= gross still holds below.
const weight = z.number().finite().nonnegative().max(1e12).default(0);
export const receivingSchema = z.object({
  receivedCountry: safeText(160), receivedPort: safeText(160),
  receivedDate: z.string().date().nullable().default(null),
});
export const loadingPartiesSchema = z.object({
  notifyParty: safeText(240),
  notifyPartyCompanyId: safeText(80).optional(),
  consignee: safeText(240),
  shipper: safeText(240),
});
export type LoadingParties = z.infer<typeof loadingPartiesSchema>;

export const loadContainerSchema = receivingSchema.extend({
  parties: loadingPartiesSchema.optional(),
  containerNumber: z.string().trim().min(1).max(160).transform(s => s.toUpperCase().replace(/\s+/g, "")),
  containerType: z.enum(CONTAINER_TYPES), loadingDate: z.string().date(),
  loadingCountry: safeText(160), loadingPort: safeText(160), vessel: safeText(160), bl: safeText(120),
  // Route & Location Master ids (country + port / border / airport); the names above stay the readers' source.
  loadingCountryId: safeText(80), loadingLocationId: safeText(80), receivedCountryId: safeText(80), receivedLocationId: safeText(80),
  // how each part goes (By Sea / By Road / By Train / By Air); empty = the booking's own ship type
  loadingMode: safeText(20), receivingMode: safeText(20),
  shippingLine: safeText(160), seal: safeText(120), voyage: safeText(120),
  vehicle: safeText(120), driver: safeText(160), driverMobile: safeText(40), flight: safeText(160),
  awb: safeText(120), rail: safeText(120), remarks: safeText(1000),
  // Truck from the central Truck Registration (registered = picked by id, data filled from the registry) or a temporary truck typed in.
  truckRegistrationType: z.enum(["registered", "temporary", ""]).default(""),
  truckId: z.union([z.string().uuid(), z.literal("")]).default(""),
  truckName: safeText(160), aircraftName: safeText(160), trainName: safeText(160),
  // accounts and companies of the parties; the save checks each company against its account (sanitizeLoadingPartyPayload)
  partyLinks: z.record(z.string(), z.unknown()).optional(),
  truckOwner: safeText(160), transportCompany: safeText(160),
  // Load Details Form (Sales Loading brief, Dec 2026): transport mode, B/L date, departure / arrival, line id, tare, transport remarks.
  transportMode: z.enum(["By Sea", "By Road", "By Train", "By Air", ""]).default(""),
  blDate: z.union([z.string().date(), z.literal("")]).default(""),
  departureDate: z.union([z.string().date(), z.literal("")]).default(""),
  expectedArrival: z.union([z.string().date(), z.literal("")]).default(""),
  shippingLineId: safeText(80), tare: safeText(40), transportRemarks: safeText(1000),
  destination: z.unknown().optional().transform((val) => (val !== undefined ? (parseDestination(val) ?? undefined) : undefined)),
  items: z.array(z.object({ line: z.number().int().min(0), quantity: measurement, gross: weight, net: weight })).min(1).max(100),
}).superRefine((c, ctx) => {
  if (c.truckRegistrationType === "registered" && !c.truckId) ctx.addIssue({ code: "custom", path: ["truckId"], message: "Select the registered truck" });
  if (c.truckRegistrationType === "temporary" && !c.vehicle) ctx.addIssue({ code: "custom", path: ["vehicle"], message: "Enter the temporary truck number" });
  if (c.receivedDate && c.receivedDate < c.loadingDate) ctx.addIssue({ code: "custom", path: ["receivedDate"], message: "Received date cannot precede loading date" });
  if (c.departureDate && c.expectedArrival && c.expectedArrival < c.departureDate) ctx.addIssue({ code: "custom", path: ["expectedArrival"], message: "Expected arrival cannot precede departure" });
  // Load Details Form rules (brief §3–4), only when the form says how it ships: By Sea needs B/L, B/L date, vessel and a
  // 4-letter + 7-digit container number; every container needs a seal; gross − tare = net. Older clients send no mode.
  if (c.transportMode) {
    if (c.transportMode === "By Sea") {
      if (!c.bl) ctx.addIssue({ code: "custom", path: ["bl"], message: "Enter the B/L number" });
      if (!c.blDate) ctx.addIssue({ code: "custom", path: ["blDate"], message: "Enter the B/L date" });
      if (!c.vessel) ctx.addIssue({ code: "custom", path: ["vessel"], message: "Enter the vessel name" });
      if (c.containerType !== "LCL / Loose" && c.containerType !== "Truck" && !/^[A-Z]{4}\d{7}$/.test(c.containerNumber)) ctx.addIssue({ code: "custom", path: ["containerNumber"], message: "Container number must be 4 letters + 7 digits" });
    }
    if (!c.seal) ctx.addIssue({ code: "custom", path: ["seal"], message: "Enter the seal number" });
    const tare = c.tare ? Number(c.tare) : 0;
    if (!Number.isFinite(tare) || tare < 0) ctx.addIssue({ code: "custom", path: ["tare"], message: "Tare weight cannot be negative" });
    const gross = c.items.reduce((t, it) => t + it.gross, 0), net = c.items.reduce((t, it) => t + it.net, 0);
    if (c.tare && Number.isFinite(tare) && Math.abs(gross - tare - net) > 0.001) ctx.addIssue({ code: "custom", path: ["tare"], message: "Gross − tare must equal net" });
  }
  const seen = new Set<number>();
  c.items.forEach((it, i) => {
    if (seen.has(it.line)) ctx.addIssue({ code: "custom", path: ["items", i, "line"], message: "A goods line can appear only once per container" });
    if (it.net > it.gross) ctx.addIssue({ code: "custom", path: ["items", i, "net"], message: "Net weight cannot exceed gross weight" });
    seen.add(it.line);
  });
});
export const salesLoadingSource = z.enum(["booking", "local"]).default("booking");
export type SalesLoadingSource = z.infer<typeof salesLoadingSource>;
export const createSalesLoadingSchema = z.object({ source: salesLoadingSource, orderId: z.string().uuid(), containers: z.array(loadContainerSchema).min(1).max(30) })
  // Weights are blank-able only on the Local panel (it pre-fills them from the booking and lets the operator clear one).
  // Booking container loading keeps the stricter rule it always had: every goods line needs a real gross and net weight.
  .superRefine((input, ctx) => {
    if (input.source === "local") return;
    input.containers.forEach((c, ci) => c.items.forEach((it, ii) => {
      if (!(it.gross > 0)) ctx.addIssue({ code: "custom", path: ["containers", ci, "items", ii, "gross"], message: "Enter the gross weight" });
      if (!(it.net > 0)) ctx.addIssue({ code: "custom", path: ["containers", ci, "items", ii, "net"], message: "Enter the net weight" });
    }));
  });
export type SalesLoadingInput = z.infer<typeof createSalesLoadingSchema>;
export type SalesLoadingContainer = SalesLoadingInput["containers"][number];
export type LoadingStatus = "pending" | "partial" | "loaded";

const text = (v: unknown) => typeof v === "string" ? v.trim() : "";
const number = (v: unknown) => Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0;

export type LoadingLine = { line: number; goods: string; brand: string; size: string; hs: string; lot: string; unit: string; quantity: number; gross: number; net: number; amount: number; purchaseDR: string[] };
export type LoadedLine = Pick<LoadingLine, "line" | "quantity" | "gross" | "net"> & Partial<LoadingLine>;
export type LoadingRecord = {
  id: string; entry_no: string | number; sales_order_id: string; sales_booking_no: string; container_number: string;
  container_type: string; loading_date: string; received_date: string | null; details: Record<string, string>;
  goods: LoadedLine[]; created_by_name: string | null;
  /** Display serials (read only): position in its country and in its branch (entry_no is the global serial). */
  country_seq?: number; branch_seq?: number;
  /** Booking loadings: where the loading went in the P/S Transit Lane (absent = not transferred yet). */
  lane?: { laneId: string; laneStatus: string; transferDestination: string | null; assignedTo: string | null; rerouteLocked?: boolean };
};
export type LoadingOrder = ReturnType<typeof toLoadingOrder>;
export class LoadingValidationError extends Error {
  constructor(public readonly reason: "DUPLICATE_CONTAINER" | "INVALID_LINE" | "OVERLOAD", message: string) { super(message); }
}

// Select only fields needed by the operational screen; never send raw financial form_data.
export function toLoadingOrder(row: Record<string, unknown>, viewFinancials: boolean) {
  const data = parseJsonish(row.form_data) || {};
  const form = data.form || {};
  const rows = Array.isArray(data.goodsEntries) ? data.goodsEntries : [];
  const iso = (v: unknown) => text(v).split(" ")[0]?.toUpperCase() || "";
  const currencies = getBookingCurrencies(form);
  const transferCurrency = iso(data.transferTrace?.settlement?.finalCurrency || data.transferVerification?.creditCurrency);
  const finalCurrency = viewFinancials ? [transferCurrency, iso(form.secondaryCurrency), iso(form.baseCurrency), form.bookingCurrencyConfigured === true ? iso(currencies.final) : ""].find(v => /^[A-Z]{3}$/.test(v)) || "" : "";
  const goods: LoadingLine[] = rows.map((g: Record<string, unknown>, line: number) => ({
    line, goods: text(g.goodsName), brand: text(g.brand), size: text(g.size), hs: text(g.hsCode),
    lot: text(g.lotNo) || text(g.allotName) || text(g.lotRef) || text(g.stockLotNo) || text(g.lotName),
    unit: text(g.qtyName) || text(g.unit), quantity: number(g.qtyNo ?? g.quantity), gross: number(g.grossWeight),
    net: number(g.netWeight),
    amount: viewFinancials && finalCurrency ? (number(g.finalAmount) || (iso(currencies.final) === finalCurrency ? number(convertedSalesAmount(number(g.totalAmount), currencies.rate)) : 0)) : 0,
    purchaseDR: viewFinancials ? [text(g.purchaseAccountNo), text(g.purchaseAccountName)].filter(Boolean) : [],
  })).filter((g: LoadingLine) => g.quantity > 0);
  return {
    id: text(row.id), bookingNo: text(row.sales_order_no), contractNo: text(row.sales_contract_no),
    orderDate: text(row.order_date), customer: text(row.customer_name) || text(form.customerAccountName),
    mainBranch: text(row.main_branch_name), cityBranch: text(row.city_branch_name), country: text(row.country_name),
    countryId: text(row.country_id), mainBranchId: text(row.country_branch_id), cityBranchId: text(row.city_branch_id), byUser: text(form.transferAudit?.userName) || text(form.userName),
    // Bookings keep the purchase account on each goods line; the bill-level DR falls back to the first line that has one.
    purchaseDR: viewFinancials ? ([text(form.purchaseAccountNo), text(form.purchaseAccountName)].filter(Boolean).length
      ? [text(form.purchaseAccountNo), text(form.purchaseAccountName)].filter(Boolean)
      : goods.find((g: LoadingLine) => g.purchaseDR.length)?.purchaseDR ?? []) : [],
    salesCR: viewFinancials ? [text(form.salesAccountNo), text(form.salesAccountName)].filter(Boolean) : [],
    notify: text(form.notifyPartyName) || text(form.notifyParty), supplier: text(form.supplierName), shipper: text(form.exporterName),
    loadingCountry: text(form.loadingCountry), loadingPort: text(form.loadingPort) || text(form.airportName) || text(form.loadingBorder),
    receivedCountry: text(form.receivedCountry) || text(form.destinationCountry), receivedPort: text(form.receivedPort) || text(form.receivingPort) || text(form.destinationPort),
    loadingCountryId: text(form.loadingCountryId), loadingLocationId: text(form.loadingLocationId),
    receivedCountryId: text(form.receivedCountryId), receivedLocationId: text(form.receivedLocationId),
    loadingMode: text(form.loadingMode), receivingMode: text(form.receivingMode),
    shippingMode: text(form.shippingMode), shippingLine: text(form.shippingLine), vessel: text(form.vesselName),
    voyage: text(form.voyageNo), bl: text(form.blNumber) || text(form.billOfLadingNo), finalCurrency, goods,
  };
}

export function loadingProgress(goods: LoadingLine[], existing: { goods: LoadedLine[] }[]) {
  const loadedByLine = new Map<number, number>();
  for (const record of existing) for (const item of record.goods) loadedByLine.set(item.line, (loadedByLine.get(item.line) ?? 0) + number(item.quantity));
  const hasLoad = goods.some(g => (loadedByLine.get(g.line) ?? 0) > 0);
  const complete = goods.length > 0 && goods.every(g => g.quantity - (loadedByLine.get(g.line) ?? 0) <= 1e-8);
  return { loadedByLine, status: (complete ? "loaded" : hasLoad ? "partial" : "pending") as LoadingStatus };
}

const CONTAINER_NUMBER_MAX = 160;
/**
 * A truck can take several partial loads on one booking, but sales_loading_records is UNIQUE(sales_order_id, container_number).
 * Without a schema change the repeat load keeps the truck number and gets a running suffix: "DXB11111", "DXB11111 (2)", ...
 * (the real truck number stays in details.vehicle). Containers of any other type still may not repeat.
 */
export function repeatTruckNumber(base: string, taken: ReadonlySet<string>) {
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const candidate = base.slice(0, CONTAINER_NUMBER_MAX - suffix.length) + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}

/**
 * Called inside the order's row lock so concurrent requests cannot exceed booking quantities.
 * Only a Local Sales truck may take several partial loads on one booking (the repeat keeps the truck
 * number and gets a running suffix). A Booking container, and any non-truck container, is still unique:
 * a repeat is refused with DUPLICATE_CONTAINER, which is also the double-submit guard the route relies on.
 */
export function planSalesLoading(goods: LoadingLine[], existing: Pick<LoadingRecord, "goods" | "container_number">[], containers: SalesLoadingContainer[], source: SalesLoadingSource = "booking") {
  const byLine = new Map(goods.map(line => [line.line, line]));
  const consumed = loadingProgress(goods, existing).loadedByLine;
  const numbers = new Set(existing.map(record => record.container_number));
  return containers.map(container => {
    let containerNumber = container.containerNumber;
    if (numbers.has(containerNumber)) {
      if (source !== "local" || container.containerType !== "Truck") throw new LoadingValidationError("DUPLICATE_CONTAINER", "This container already belongs to the booking");
      containerNumber = repeatTruckNumber(containerNumber, numbers);
    }
    numbers.add(containerNumber);
    const items = container.items.map(item => {
      const source = byLine.get(item.line);
      if (!source) throw new LoadingValidationError("INVALID_LINE", "The selected line does not belong to this Sales Booking");
      const used = (consumed.get(item.line) ?? 0) + item.quantity;
      if (used - source.quantity > 1e-8) throw new LoadingValidationError("OVERLOAD", "Loading quantity exceeds the booking balance for a goods line");
      consumed.set(item.line, used);
      return { line: source.line, goods: source.goods, brand: source.brand, size: source.size, hs: source.hs, lot: source.lot, unit: source.unit, quantity: item.quantity, gross: item.gross, net: item.net };
    });
    return { ...container, containerNumber, items };
  });
}

/**
 * Destination rules of a Sales loading entry, re-checked on the server (never trust the client form).
 * Local Sales must always say where the goods go; a Booking loading may leave it out. null = nothing wrong.
 */
export function loadingDestinationIssues(source: SalesLoadingSource, destination: LoadingDestination | undefined, truckNo: string) {
  if (!destination) return source === "local" ? { "destination.kind": LENT_ERR.required } : null;
  // Local Sales loads like Local Purchase: export details are optional and a warehouse needs only the warehouse itself.
  const local = source === "local";
  const result = validateDestination(destination, { truckNo, exportOptional: local, warehouseMobileOptional: local });
  return result.ok ? null : result.errors;
}

/** Existing details keys a destination's export fields also fill, so the register's B/L, vessel, port and search columns keep working. */
const EXPORT_DETAIL_KEYS: Record<ExportMode, Record<string, string>> = {
  sea: { sealNo: "seal", vesselVoyage: "vessel", blNo: "bl", portOfLoading: "loadingPort", portOfUnloading: "receivedPort" },
  road: { destinationCountry: "receivedCountry" },
  train: { wagonNo: "rail", fromStation: "loadingPort", toStation: "receivedPort" },
  air: { awbNo: "awb", flightNo: "flight", fromAirport: "loadingPort", toAirport: "receivedPort" },
};
function exportDetails(destination: LoadingDestination) {
  const mode = destination.export?.mode;
  const fields = destination.export?.fields ?? {};
  if (destination.kind !== "export" || !mode) return {};
  return Object.fromEntries(Object.entries(EXPORT_DETAIL_KEYS[mode]).filter(([key]) => fields[key]).map(([key, detail]) => [detail, fields[key]]));
}

/**
 * Local Sales loading panel -> the ONE container the existing POST /api/erp/sales/loading takes. One entry = one quantity on one
 * goods line (counted once toward "loaded"); a shift / export / warehouse choice only rides along as details.destination.
 * Registered trucks keep their id (the route re-reads the registry); anything else is a temporary truck.
 */
/** Row key prefix of a Local Sales loading recorded without a truck (never shown as a truck number). */
export const NO_TRUCK_PREFIX = "LOAD-";

export function localLoadingContainer(order: LoadingOrder, loadedByLine: ReadonlyMap<number, number>, values: LoadingEntryValues) {
  const open = (g: LoadingLine) => g.quantity - (loadedByLine.get(g.line) ?? 0) > 1e-8;
  const line = (values.goodsKey === undefined ? undefined : order.goods.find(g => String(g.line) === values.goodsKey)) ?? order.goods.find(open) ?? order.goods[0];
  if (!line) return null;
  const stored = storedEntryFields(values);
  const truckNo = normalizeTruckNo(values.truckNo);
  const kg = (v: string) => { const n = parseNumber(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  // The truck is the user's choice: a loading without one still needs a unique row key on the booking.
  const containerNumber = truckNo || `${NO_TRUCK_PREFIX}${Date.now().toString(36).toUpperCase()}`;
  return {
    containerNumber, containerType: "Truck" as const, loadingDate: values.loadingDate, receivedDate: null,
    loadingCountry: order.loadingCountry, loadingPort: order.loadingPort, receivedCountry: order.receivedCountry, receivedPort: order.receivedPort,
    loadingCountryId: order.loadingCountryId, loadingLocationId: order.loadingLocationId, receivedCountryId: order.receivedCountryId, receivedLocationId: order.receivedLocationId,
    truckRegistrationType: stored.truckId ? "registered" as const : truckNo ? "temporary" as const : "" as const, truckId: stored.truckId ?? "", truckName: stored.truckName ?? "",
    vehicle: truckNo, driver: values.driverName, driverMobile: stored.driverMobile ?? "", remarks: values.remarks,
    ...exportDetails(stored.destination), destination: stored.destination,
    items: [{ line: line.line, quantity: parseNumber(values.quantity), gross: kg(values.grossWeight), net: kg(values.netWeight) }],
  };
}

/**
 * Saved Sales loading records -> the panel's entries, OLDEST first (the panel treats a later position as newer for entries of the same
 * date, and the truck board adds a shift in the order it happened). One record is one entry with its quantity counted once.
 */
export function localLoadingPanelEntries(records: Pick<LoadingRecord, "id" | "entry_no" | "container_number" | "loading_date" | "received_date" | "details" | "goods">[], fallbackUnit = ""): PanelEntry[] {
  const sum = (record: { goods: LoadedLine[] }, key: "quantity" | "gross" | "net") => record.goods.reduce((total, g) => total + number(g[key]), 0);
  return [...records].sort((a, b) => (Number(a.entry_no) || 0) - (Number(b.entry_no) || 0)).map(record => {
    const details = record.details as Record<string, unknown>;
    const gross = sum(record, "gross"), net = sum(record, "net");
    return {
      id: record.id, truckId: text(details.truckId ?? details.truck_id) || undefined, truckNo: text(details.vehicle) || (String(record.container_number || "").startsWith(NO_TRUCK_PREFIX) ? "—" : record.container_number), truckName: text(details.truckName) || undefined, driverName: text(details.driver) || undefined,
      loadingDate: String(record.loading_date).slice(0, 10), quantity: sum(record, "quantity"), unit: record.goods[0]?.unit || fallbackUnit,
      gross: gross > 0 ? gross : undefined, net: net > 0 ? net : undefined, destination: parseDestination(details.destination),
      status: record.received_date ? "received" : undefined, createdAt: String(record.entry_no).padStart(12, "0"),
    };
  });
}

export function loadingValues(order: LoadingOrder, records: LoadingRecord[]) {
  const loaded = loadingProgress(order.goods, records).loadedByLine;
  const received = loadingProgress(order.goods, records.filter(r => r.received_date)).loadedByLine;
  return order.goods.reduce((t, line) => ({
    total: t.total + line.amount,
    loading: t.loading + line.amount * Math.min(1, (loaded.get(line.line) ?? 0) / line.quantity),
    received: t.received + line.amount * Math.min(1, (received.get(line.line) ?? 0) / line.quantity),
  }), { total: 0, loading: 0, received: 0 });
}

export const ACCOUNT_TRANSFER_LOADING_LABELS = ["account transfer", "account_transfer", "transfer account"] as const;
// "Final" posts the DR/CR directly with no separate payment, so the goods go straight to loading (its recorded kind is "remaining").
export const IMMEDIATE_LOADING_LABELS = ["credit", "credit payment", "cash", "cash payment", "final", "final payment", "remaining", ...ACCOUNT_TRANSFER_LOADING_LABELS] as const;
export const INVOICE_LOADING_LABELS = ["invoice", "invoice payment"] as const;
// Advance bills work like Purchase Booking: once the advance receipt is posted (paid_amount > 0) the goods may be loaded;
// the balance is then paid per loading entry (Remaining). Before any advance is received they stay not eligible.
export const ADVANCE_LOADING_LABELS = ["advance", "advance payment"] as const;

const normalizePayment = (v: unknown) => text(v).toLowerCase();
const inLabels = (labels: readonly string[], value: string) => labels.includes(value);

/** Operational eligibility only. Never reads receipts or changes payment status. */
export function loadingReadiness(row: Record<string, unknown>) {
  if (!["posted", "transferred"].includes(text(row.ledger_posting_status))) return "not_transferred";
  const data = parseJsonish(row.form_data) || {};
  const form = data.form || {};
  const recorded = normalizePayment(data.transferTrace?.paymentKind) || normalizePayment(data.workflow?.paymentKind);
  const originalType = normalizePayment(data.transferTrace?.paymentType) || normalizePayment(form.transferAudit?.paymentType);
  const savedType = normalizePayment(form.paymentType) || normalizePayment(data.paymentType) || normalizePayment(form.paymentCondition) || normalizePayment(data.paymentCondition);
  // Legacy Account Transfer was posted through the generic "advance" journal
  // route. An exact stored Account Transfer label (not a balance or later receipt)
  // distinguishes it from actual Advance; a frozen original label takes priority.
  const originalOrLegacy = originalType || savedType;
  const label = (recorded === "advance" && inLabels(ACCOUNT_TRANSFER_LOADING_LABELS, originalOrLegacy))
    ? originalOrLegacy : (recorded || originalOrLegacy);
  if (inLabels(INVOICE_LOADING_LABELS, label)) {
    if (row.invoice_finalized !== true) return "awaiting_invoice";
  } else if (inLabels(ADVANCE_LOADING_LABELS, label)) {
    if (!(Number(row.paid_amount) > 0)) return "payment_not_eligible";
  } else if (!inLabels(IMMEDIATE_LOADING_LABELS, label)) return "payment_not_eligible";
  const needsLot = form.isEndorseSale === true || form.saleType === "endorse" || data.isEndorseSale === true;
  if (needsLot && (!data.goodsEntries?.length || data.goodsEntries.some((g: any) => !text(g.managedLotId || g.journalTransferId || g.stockLotNo || g.lotNo || g.lotRef) || number(g.qtyNo ?? g.quantity) <= 0))) return "awaiting_lot";
  return "ready";
}
