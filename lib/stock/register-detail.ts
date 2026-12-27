/**
 * Full detail of one purchase bill, one loading entry or one stock transfer, shaped from EXISTING rows only.
 * Nothing is invented: a value the database does not hold is returned as null and shown as a dash.
 * Internal custody transfers are history, not reductions to owned stock.
 */

import { createHash } from "node:crypto";
import { destinationReference, parseDestination } from "@/lib/loading/entry-model";

export const DASH = "—";

const txt = (v: unknown): string => {
  const s = String(v ?? "").trim();
  return s || DASH;
};

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
};

const day = (v: unknown): string => {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? DASH : v.toISOString().slice(0, 10);
  const s = String(v ?? "").slice(0, 10);
  return s || DASH;
};

/** Event detail as readable text: a plain string as is, a JSON object as "key: value" pairs (never "[object Object]"). */
const detailText = (v: unknown): string => {
  if (v === null || v === undefined) return DASH;
  if (typeof v === "string") return txt(v);
  if (typeof v === "object" && !Array.isArray(v)) {
    const pairs = Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => x !== null && x !== undefined && String(x).trim() !== "")
      .map(([k, x]) => `${k}: ${typeof x === "object" ? JSON.stringify(x) : String(x)}`);
    return pairs.length ? pairs.join("; ") : DASH;
  }
  return txt(v);
};

const stamp = (v: unknown): string => {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? DASH : v.toISOString().slice(0, 16).replace("T", " ");
  const s = String(v ?? "").replace("T", " ").slice(0, 16);
  return s || DASH;
};

export type GoodsLine = {
  goodsName: string;
  qty: number | null;
  unit: string;
  gross: number | null;
  net: number | null;
  totalAmount: number | null;
  currency: string;
  /** As entered on the purchase booking / local purchase line (display only). */
  brand?: string;
  size?: string;
  quality?: string;
  /** Packing: kilograms in one package, as entered (e.g. 50 for 50 KG bags). */
  packing?: number | null;
};

export type EntryLink = { kind: "loading" | "transfer" | "goods_transfer"; id: string; type?: "local"; billId?: string };
export type EntryNavigation = { previous: EntryLink | null; next: EntryLink | null };
export const EMBEDDED_LOADING_ID = /^(?:[0-9a-f-]{36}|lp-load-[0-9a-f]{64})$/i;
export const RECORD_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LaneSummary = {
  entryType?: "local";
  entryBillId?: string;
  id: string;
  loadingNo: string;
  loadingDate: string;
  goodsName: string;
  qty: number | null;
  unit: string;
  gross: number | null;
  net: number | null;
  container: string;
  truck: string;
  driver: string;
  bl: string;
  loadingPort: string;
  receivingPort: string;
  status: string;
  disposition: string;
  /** false for Local Purchase loading entries kept on the bill itself (no lane row to open). */
  linkable?: boolean;
  /** Full vehicle detail of the truck / container that carried this load. */
  driverPhone?: string;
  containerType?: string;
  transportMode?: string;
  tare?: number | null;
  currentLocation?: string;
  warehouse?: string;
  responsible?: string;
  remarks?: string;
  /** Container / truck evidence for the bill view (display only). */
  seal?: string;
  /** The saved loading batch this container belongs to (purchase loading wizard), when recorded. */
  batchKey?: string;
  batchNo?: string;
  recordNo?: string;
  receivedAt?: string;
  shipmentStatus?: string;
};

export type SaleSummary = {
  id: string;
  saleNo: string;
  date: string;
  customer: string;
  goodsName: string;
  qty: number | null;
  unit: string;
  net: number | null;
  amount: number | null;
  currency: string;
  status: string;
  paymentStatus: string;
  deliveryStatus: string;
  quantityLines?: { unit: string; qty: number | null }[];
  entrySerial?: string;
  invoiceType?: string;
  gross?: number | null;
};

export type TransferSummary = {
  entryKind?: "transfer" | "goods_transfer";
  id: string;
  transferNo: string;
  date: string;
  destination: string;
  warehouse: string;
  goodsName: string;
  qty: number | null;
  unit: string;
  status: string;
  reference: string;
  /** The loading (truck / container) that brought this stock into the warehouse, when known. */
  loadingNo?: string;
  truck?: string;
  container?: string;
  driver?: string;
  driverPhone?: string;
  loadingDate?: string;
};

export type QuantityGroup = { unit: string; original: number | null; loaded: number | null; transferred: number | null; sold: number | null; remaining: number | null; shortage?: number };

export type BillDetail = {
  kind: "bill";
  billType: "booking" | "local";
  id: string;
  purchaseNo: string;
  purchaseDate: string;
  manualNo: string;
  supplier: string;
  purchaseAccount: string;
  salesAccount: string;
  country: string;
  branch: string;
  currency: string;
  exchangeRate: number | null;
  totalAmount: number | null;
  paymentType: string;
  status: string;
  paymentStatus: string;
  goods: GoodsLine[];
  loads: LaneSummary[];
  transfers: TransferSummary[];
  sales: SaleSummary[];
  quantities: Omit<QuantityGroup, "unit">;
  quantityGroups: QuantityGroup[];
  /** The four audit serials of the bill (global, country, branch, entry), as stored. */
  serials?: { superAdmin: string; country: string; branch: string; entry: string };
};

export type EntryHistory = { at: string; event: string; from: string; to: string; detail: string; actor: string };

export type LoadDetail = {
  kind: "loading";
  id: string;
  purchaseNo: string;
  loadingNo: string;
  loadingDate: string;
  goodsName: string;
  qty: number | null;
  unit: string;
  gross: number | null;
  net: number | null;
  tare: number | null;
  container: string;
  containerType: string;
  seal: string;
  truck: string;
  driver: string;
  driverPhone: string;
  bl: string;
  transport: string;
  loadingPort: string;
  receivingPort: string;
  status: string;
  disposition: string;
  dispositionAt: string;
  dispositionNote: string;
  stockInLane: number | null;
  billType: "booking" | "local" | null;
  billId: string | null;
  history: EntryHistory[];
  warehouse?: string;
  actor?: string;
  navigation?: EntryNavigation;
};

export type TransferDetail = {
  journal?: "stock" | "goods";
  sourceWarehouse?: string;
  truck?: string;
  container?: string;
  driver?: string;
  driverPhone?: string;
  bl?: string;
  actor?: string;
  navigation?: EntryNavigation;
  kind: "transfer";
  id: string;
  transferNo: string;
  date: string;
  destination: string;
  warehouse: string;
  goodsName: string;
  qty: number | null;
  unit: string;
  status: string;
  reference: string;
  remarks: string;
  confirmedAt: string;
  issuedAt: string;
  reversedAt: string;
  customer: string;
  salesOrderNo: string;
  billType: "booking" | "local" | null;
  billId: string | null;
  purchaseNo: string;
};

type Row = Record<string, unknown>;

/** The goods lines of a purchase booking, read from its saved form (form_data.goodsEntries). */
export function goodsLinesOf(formData: unknown, currency: string): GoodsLine[] {
  const fd = typeof formData === "string" ? safeJson(formData) : formData;
  const entries = rows(objectOf(fd).goodsEntries);
  return entries.map((g) => ({
    goodsName: txt(g.goodsName),
    qty: num(g.qtyNo ?? g.quantity),
    unit: unitOf(g.qtyName ?? g.unit),
    gross: num(g.grossWeight),
    net: num(g.netWeight),
    totalAmount: num(g.totalAmount),
    currency: txt(g.currencyType ?? g.purchaseCurrency ?? currency),
    brand: txt(g.brand),
    size: txt(g.size),
    quality: txt(g.variety ?? g.quality ?? g.qualityReport),
    packing: num(g.qtyKgs),
  }));
}

const objectOf = (v: unknown): Row => {
  const parsed = typeof v === "string" ? safeJson(v) : v;
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Row : {};
};
const rows = (v: unknown): Row[] => Array.isArray(v) ? v.filter((x): x is Row => Boolean(x) && typeof x === "object" && !Array.isArray(x)) : [];
const unitOf = (v: unknown): string => txt(v) === DASH ? "" : txt(v);
const key = (v: unknown): string => String(v ?? "").trim().toLowerCase();
const saleLinks = (r: Row): string[] => {
  const ids = [r.managedLotId, r.selectedLotId, r.lotPurchaseId].map(key).filter(Boolean);
  // The legacy picker stores the canonical reference with `@location` appended, not a prefix match.
  return ids.length ? ids : [r.lotRef, r.stockLotNo, r.lotNo].map((v) => key(v).split("@", 1)[0].trim()).filter(Boolean);
};

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

export function laneSummaryOf(r: Row): LaneSummary {
  return {
    id: String(r.id ?? ""),
    loadingNo: txt(r.loading_record_no),
    loadingDate: day(r.loading_date),
    goodsName: txt(r.goods_name),
    qty: num(r.loaded_quantity),
    unit: txt(r.unit) === DASH ? "" : txt(r.unit),
    gross: num(r.gross_weight),
    net: num(r.net_weight),
    container: txt(r.container_number),
    truck: txt(r.truck_number),
    driver: txt(r.driver_name),
    bl: txt(r.bl_number),
    loadingPort: txt(r.origin_text),
    receivingPort: txt(r.destination_text),
    status: txt(r.lane_status),
    disposition: txt(r.disposition),
    driverPhone: txt(r.driver_phone),
    containerType: txt(r.container_type),
    transportMode: txt(r.transport_mode),
    tare: num(r.tare_weight),
    currentLocation: txt(r.current_location),
    warehouse: txt(r.transfer_destination),
    responsible: txt(r.owner_user_name ?? r.owner_agent_name),
    remarks: txt(r.disposition_note),
    seal: txt(r.seal_number ?? r.rec_seal),
    batchKey: String(r.loading_batch_id ?? r.rec_batch_id ?? r.loading_batch_no ?? r.rec_batch_no ?? "").trim() || undefined,
    batchNo: txt(r.loading_batch_no ?? r.rec_batch_no),
    recordNo: txt(r.rec_no ?? r.loading_record_no),
    receivedAt: day(r.received_at ?? r.actual_arrival_date ?? r.rec_received_at ?? r.rec_arrival),
    shipmentStatus: txt(r.shipment_status ?? r.rec_shipment),
  };
}

/**
 * Local Purchase loading entries are written by the Local Purchase Loading page into
 * local_purchases.loading_details.entries (not into purchase_lane_loads). Shape them as lane summaries.
 * Older rows hold loading_details as a JSON string, so both forms are read.
 */
export function localLoadingEntriesOf(loadingDetails: unknown, fallbackGoods: string, fallbackUnit: string, billId?: string): LaneSummary[] {
  let ld: unknown = loadingDetails;
  if (typeof ld === "string") {
    try { ld = JSON.parse(ld); } catch { ld = null; }
  }
  const entries = ld && typeof ld === "object" && Array.isArray((ld as Row).entries) ? ((ld as Row).entries as Row[]) : [];
  return entries
    .filter((e) => e && typeof e === "object" && (num(e.loadedQuantity) ?? 0) > 0)
    .map((e, i) => {
      const savedId = String(e.id ?? "");
      // A lookup token for older embedded rows, not a new DB identity. Bind it to the exact
      // saved entry and its order; stale anonymous URLs fail closed if edited or reordered.
      const id = RECORD_UUID.test(savedId) || !billId ? savedId || `entry-${i + 1}`
        : `lp-load-${createHash("sha256").update(JSON.stringify([billId, i, e])).digest("hex")}`;
      // A new entry stores a destination OBJECT (warehouse / shift / export); an old one a plain string.
      const dest = parseDestination(e.destination);
      const legacyDest = typeof e.destination === "string" && !dest ? e.destination : undefined;
      return {
        id,
        loadingNo: txt(e.loadingNumber ?? (e.entryNo ? `#${e.entryNo}` : null)),
        loadingDate: day(e.loadingDate ?? e.createdAt),
        goodsName: txt(e.goodsName ?? fallbackGoods),
        qty: num(e.loadedQuantity),
        unit: txt(e.quantityName ?? fallbackUnit) === DASH ? "" : txt(e.quantityName ?? fallbackUnit),
        gross: num(e.grossWeight),
        net: num(e.netWeight),
        container: txt(e.containerNo ?? e.blOrContainerNo),
        truck: txt(e.truckNo),
        driver: txt(e.driverName),
        bl: txt(e.blNo ?? e.blOrContainerNo),
        loadingPort: txt(e.route),
        receivingPort: txt(dest ? destinationReference(dest) || dest.warehouse?.name : legacyDest ?? e.warehouseName),
        status: txt(e.status ?? "loaded"),
        disposition: txt(e.transportDetails ?? e.remarks),
        linkable: Boolean(billId),
        entryType: "local",
        entryBillId: billId,
        driverPhone: txt(e.driverPhone ?? e.driverMobile),
        containerType: txt(e.containerType),
        transportMode: txt(e.transportDetails ?? e.shipmentType),
        tare: num(e.tareWeight ?? e.emptyWeight),
        currentLocation: txt(e.currentLocation),
        warehouse: txt(e.warehouseName ?? dest?.warehouse?.name ?? legacyDest),
        responsible: txt(e.responsibleUser),
        remarks: txt(e.remarks),
        seal: txt(e.sealNo ?? e.sealNumber),
        receivedAt: day(e.receivedAt ?? e.receivedDate),
      };
    });
}

/** The same loading can appear as a booking record and an exactly linked lane projection. */
export function normalizeBookingLoad(r: Row): Row {
  const payload = objectOf(r.report_payload);
  const goods = rows(payload.goodsEntries);
  const units = new Set(goods.map((g) => key(g.quantityName ?? g.qtyName ?? g.unit)));
  const recordedUnit = unitOf(r.unit ?? payload.quantityName ?? payload.qtyName ?? payload.unit);
  const unit = units.size === 1 && !units.has("")
    ? recordedUnit || unitOf(goods[0]?.quantityName ?? goods[0]?.qtyName ?? goods[0]?.unit)
    : units.size > 1 ? "" : recordedUnit;
  return {
    ...r,
    loading_date: r.loaded_at ?? r.created_at,
    goods_name: goods.map((g) => g.goodsName).filter(Boolean).join(", ") || payload.goodsName,
    loaded_quantity: r.loaded_quantity ?? payload.loadedQuantity ?? payload.loadingQuantity,
    unit,
    gross_weight: r.gross_weight ?? payload.grossWeight,
    net_weight: r.net_weight ?? payload.netWeight,
    tare_weight: r.tare_weight ?? payload.tareWeight,
    truck_number: r.vehicle_no ?? payload.truckNo,
    driver_phone: r.driver_mobile ?? payload.driverPhone,
    driver_name: r.driver_name ?? payload.driverName,
    bl_number: r.bl_number ?? payload.blNumber ?? payload.blNo,
    origin_text: r.loading_location,
    destination_text: r.receiving_location,
    lane_status: r.loading_status,
    disposition_note: r.remarks,
    purchase_ref_no: r.purchase_order_no,
  };
}

export function mergeBillLoads(lanes: Row[], bookingLoads: Row[]): Row[] {
  const laneSourceIds = new Set(lanes.filter((row) => row.source_type === "purchase_booking").map((row) => String(row.source_id ?? "")));
  return [...lanes, ...bookingLoads.filter((row) => !laneSourceIds.has(String(row.id))).map(normalizeBookingLoad)];
}

export function embeddedLoadDetail(load: LaneSummary, purchaseNo: string): LoadDetail {
  return {
    kind: "loading", id: load.id, purchaseNo, loadingNo: load.loadingNo, loadingDate: load.loadingDate,
    goodsName: load.goodsName, qty: load.qty, unit: load.unit, gross: load.gross, net: load.net,
    tare: load.tare ?? null, container: load.container, containerType: load.containerType ?? DASH,
    seal: DASH, truck: load.truck, driver: load.driver, driverPhone: load.driverPhone ?? DASH, bl: load.bl,
    transport: load.transportMode ?? DASH, loadingPort: load.loadingPort, receivingPort: load.receivingPort,
    status: load.status, disposition: load.disposition, dispositionAt: DASH, dispositionNote: load.remarks ?? DASH,
    stockInLane: null, warehouse: load.warehouse, actor: load.responsible,
    billType: "local", billId: load.entryBillId ?? null, history: [],
  };
}

/** Scope is enforced in the route. Associate only exact stored bill/lot IDs or exact canonical lot refs. */
export function saleSummaryOf(r: Row, billId: string, lotRefs: string[]): SaleSummary | null {
  const fd = objectOf(r.form_data);
  const lines = rows(fd.goodsEntries);
  const form = objectOf(fd.form);
  const identities = new Set([billId, ...lotRefs].map(key));
  const headerLinks = [...saleLinks(form), key(r.purchase_order_id)].filter(Boolean);
  const headerMatch = headerLinks.some((v) => identities.has(v));
  const hasLineLinks = lines.some((line) => saleLinks(line).length);
  const pick = lines.filter((line) => {
    const links = saleLinks(line);
    return links.length ? links.some((v) => identities.has(v)) : headerMatch && !hasLineLinks;
  });
  if (!pick.length && (lines.length || !headerMatch) && r.linked_by_transfer !== true) return null;
  const wholeOrder = headerMatch && pick.length === lines.length;
  const unitSet = new Set(pick.map((l) => key(l.qtyName ?? l.unit)));
  const quantityLines = pick.map((l) => ({ unit: unitOf(l.qtyName ?? l.unit), qty: num(l.qtyNo ?? l.quantity) }));
  const sum = (values: (number | null)[]) => values.length && values.every((v) => v !== null)
    ? values.reduce<number>((a, v) => a + (v ?? 0), 0) : null;
  return {
    id: String(r.id ?? ""),
    saleNo: txt(r.sales_order_no ?? r.entry_serial),
    date: day(r.order_date ?? r.created_at),
    customer: txt(r.customer_name),
    goodsName: txt(pick.map((l) => l.goodsName ?? l.productName).filter(Boolean).join(", ")),
    qty: pick.length && unitSet.size === 1 ? sum(quantityLines.map((l) => l.qty)) : lines.length || !wholeOrder ? null : num(r.quantity),
    unit: unitSet.size === 1 ? unitOf(pick[0]?.qtyName ?? pick[0]?.unit) : "",
    net: pick.length ? sum(pick.map((l) => num(l.netWeight))) : wholeOrder ? num(r.total_weight) : null,
    amount: wholeOrder ? num(r.order_total) : sum(pick.map((l) => num(l.finalAmount))),
    currency: txt(r.currency_code),
    status: txt(r.sales_status),
    paymentStatus: txt(r.payment_status),
    deliveryStatus: txt(r.delivery_status),
    quantityLines,
    entrySerial: txt(r.entry_serial),
    invoiceType: txt(form.saleType ?? form.invoiceType ?? form.saleMode),
    gross: pick.length ? sum(pick.map((l) => num(l.grossWeight))) : null,
  };
}

export function transferSummaryOf(r: Row, warehouse: string, load?: LaneSummary): TransferSummary {
  return {
    entryKind: r.journal === "goods" ? "goods_transfer" : "transfer",
    loadingNo: load?.loadingNo ?? DASH,
    truck: r.truck_number != null ? txt(r.truck_number) : load?.truck ?? DASH,
    container: r.container_number != null ? txt(r.container_number) : load?.container ?? DASH,
    driver: r.driver_name != null ? txt(r.driver_name) : load?.driver ?? DASH,
    driverPhone: r.driver_phone != null ? txt(r.driver_phone) : load?.driverPhone ?? DASH,
    loadingDate: load?.loadingDate ?? DASH,
    id: String(r.id ?? ""),
    transferNo: txt(r.transfer_no),
    date: day(r.transfer_date),
    destination: txt(r.destination_type),
    warehouse: warehouse || DASH,
    goodsName: txt(r.goods_name),
    qty: num(r.quantity),
    unit: txt(r.unit) === DASH ? "" : txt(r.unit),
    status: txt(r.status),
    reference: txt(r.reference_no ?? r.sales_order_no),
  };
}

function localGoodsLinesOf(bill: Row, currency: string): GoodsLine[] {
  const stored = typeof bill.line_items === "string" ? safeJson(bill.line_items) : bill.line_items;
  const lines = rows(stored);
  if (lines.length) return lines.map((g) => ({
    goodsName: txt(g.goodsName ?? bill.goods_name), qty: num(g.numbers ?? g.quantityCount ?? g.qty),
    unit: unitOf(g.quantityName ?? bill.quantity_name), gross: num(g.totalGrossWeight), net: num(g.netWeight),
    totalAmount: num(g.totalAmount ?? g.purchaseCost), currency,
    brand: txt(g.brand ?? bill.brand), size: txt(g.size ?? bill.size), quality: txt(g.qualityDetails ?? g.variety),
    packing: num(g.weightPerPkg ?? g.oneQtyKg),
  }));
  return [{
    goodsName: txt(bill.goods_name), qty: (num(bill.numbers) ?? 0) > 0 ? num(bill.numbers) : num(bill.quantity_kgs),
    unit: unitOf(bill.quantity_name), gross: num(bill.total_gross_weight), net: num(bill.net_weight),
    totalAmount: num(bill.purchase_cost), currency, brand: txt(bill.brand), size: txt(bill.size), quality: DASH,
    packing: null,
  }];
}

export function billDetailOf(
  billType: "booking" | "local",
  bill: Row,
  loads: Row[],
  transfers: Row[],
  warehouseNames: Map<string, string>,
  sales: Row[] = [],
  lotRefs: string[] = [],
  lotBalances: Row[] = [],
  canSeeSales = true
): BillDetail {
  const form = bill.form_data && typeof bill.form_data === "object" ? ((bill.form_data as Row).form as Row | undefined) ?? {} : {};
  const isBooking = billType === "booking";
  const currency = txt(isBooking ? bill.purchase_currency ?? bill.currency_code : bill.purchase_currency);
  const goods = isBooking ? goodsLinesOf(bill.form_data, currency) : localGoodsLinesOf(bill, currency);
  const laneLoads = loads.map(laneSummaryOf);
  const billLoads = isBooking ? [] : localLoadingEntriesOf(bill.loading_details, String(bill.goods_name ?? ""), String(bill.quantity_name ?? ""), String(bill.id ?? ""));
  const represented = new Set(loads.map((row) => String(row.source_id ?? "")));
  const allLoads = [...laneLoads, ...billLoads.filter((row) => !represented.has(row.id))]
    .sort((a, b) => a.loadingDate.localeCompare(b.loadingDate) || a.loadingNo.localeCompare(b.loadingNo) || a.id.localeCompare(b.id));
  const loadFor = (t: Row): LaneSummary | undefined => {
    const loadingId = String(t.loading_record_id ?? "");
    if (!loadingId) return undefined;
    const laneId = loads.find((row) => String(row.source_id ?? "") === loadingId)?.id;
    return allLoads.find((l) => l.id === loadingId || l.id === laneId);
  };
  const saleRows = sales.map((r) => saleSummaryOf(r, String(bill.id ?? ""), lotRefs)).filter((r): r is SaleSummary => r !== null);
  const transferRows = transfers.map((t) => transferSummaryOf(t, String(t.warehouse_label ?? warehouseNames.get(String(t.warehouse_id ?? "")) ?? ""), loadFor(t)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.transferNo.localeCompare(b.transferNo) || a.id.localeCompare(b.id));
  const quantityGroups = billQuantityGroups(goods, allLoads, transferRows, lotBalances, canSeeSales);
  const empty = { original: null, loaded: null, transferred: null, sold: null, remaining: null };
  return {
    kind: "bill",
    billType,
    id: String(bill.id ?? ""),
    purchaseNo: txt(isBooking ? bill.purchase_order_no : bill.journal_serial_no ?? bill.manual_bill_no),
    purchaseDate: day(bill.created_at),
    manualNo: txt(isBooking ? form.manualBillNumber : bill.manual_bill_no),
    supplier: txt(isBooking ? form.supplierName ?? bill.supplier_name : bill.supplier_name),
    purchaseAccount: txt(isBooking ? form.purchaseAccountName ?? form.purchaseAccountNo ?? null : bill.purchase_account_no),
    salesAccount: txt(isBooking ? form.salesAccountName ?? null : bill.sales_account_no),
    country: txt(bill.country_name),
    branch: txt(bill.branch_label),
    currency,
    exchangeRate: num(isBooking ? bill.exchange_rate : bill.exchange_rate),
    totalAmount: num(isBooking ? bill.order_total : bill.final_cost),
    paymentType: txt(form.paymentType ?? bill.payment_mode),
    status: txt(bill.status),
    paymentStatus: txt(bill.payment_status),
    goods,
    loads: allLoads,
    transfers: transferRows,
    sales: saleRows,
    quantities: quantityGroups.length === 1 ? quantityGroups[0] : empty,
    quantityGroups,
    serials: {
      superAdmin: txt(bill.super_admin_serial_number ?? bill.super_admin_serial),
      country: txt(bill.country_transaction_serial_number ?? bill.country_serial_no ?? bill.country_serial),
      branch: txt(bill.branch_transaction_serial_number ?? bill.city_branch_transaction_serial ?? bill.branch_serial_no ?? bill.branch_serial),
      entry: txt(bill.entry_serial),
    },
  };
}

/** Transfer rows are event history, not additional stock. The current transferred quantity and
 * remainder come only from conserved stock slots, or stay unknown without canonical proof. */
export function billQuantityGroups(goods: GoodsLine[], loads: LaneSummary[], transfers: TransferSummary[], balances: Row[], canSeeSales = true): QuantityGroup[] {
  const count = (items: { unit: string; qty: number | null }[], unit: string) => {
    if (items.some((x) => x.qty !== 0 && !x.unit && unit)) return null;
    const matching = items.filter((x) => key(x.unit) === key(unit));
    return matching.some((x) => x.qty === null) ? null : matching.reduce((n, x) => n + (x.qty ?? 0), 0);
  };
  const liveLoads = loads.filter((x) => !/draft|pending|cancel|void|reject/i.test(x.status));
  const liveTransfers = transfers.filter((x) => !/draft|pending|cancel|void|reject|revers|returned/i.test(x.status));
  const units = new Map<string, string>();
  for (const x of [...goods, ...liveLoads, ...liveTransfers]) {
    if (x.unit || !units.size) units.set(key(x.unit), x.unit);
  }
  if (units.size > 1 && !goods.some((x) => !x.unit)) units.delete("");
  return [...units.values()].map((unit) => {
    const original = count(goods, unit);
    const lotRows = balances.filter((b) => key(b.unit_name) === key(unit));
    const all = lotRows.reduce((n, b) => n + (num(b.original) ?? 0), 0);
    const complete = original !== null && lotRows.length > 0 && Math.abs(original - all) < 0.0001
      && lotRows.every((b) => Math.abs((num(b.original) ?? 0) - (num(b.total) ?? 0)) < 0.0001);
    const shortage = lotRows.reduce((n, b) => n + (num(b.shortage) ?? 0), 0);
    return {
      unit, original,
      ...(shortage > 0 ? { shortage } : {}),
      loaded: count(liveLoads, unit),
      transferred: complete
        ? lotRows.every((b) => num(b.transferred) !== null) ? lotRows.reduce((n, b) => n + (num(b.transferred) ?? 0), 0) : null
        : count(liveTransfers, unit) === 0 ? 0 : null,
      sold: complete && canSeeSales ? lotRows.reduce((n, b) => n + (num(b.sold) ?? 0), 0) : null,
      remaining: complete && lotRows.every((b) => num(b.remaining) !== null)
        ? lotRows.reduce((n, b) => n + (num(b.remaining) ?? 0), 0) : null,
    };
  });
}

export function entryNavigation<T extends EntryLink>(entries: T[], kind: EntryLink["kind"], id: string): EntryNavigation {
  const at = entries.findIndex((entry) => entry.kind === kind && entry.id === id);
  return { previous: at > 0 ? entries[at - 1] : null, next: at >= 0 ? entries[at + 1] ?? null : null };
}

export function loadDetailOf(lane: Row, events: Row[]): LoadDetail {
  const s = laneSummaryOf(lane);
  return {
    kind: "loading",
    id: s.id,
    purchaseNo: txt(lane.purchase_ref_no),
    loadingNo: s.loadingNo,
    loadingDate: s.loadingDate,
    goodsName: s.goodsName,
    qty: s.qty,
    unit: s.unit,
    gross: s.gross,
    net: s.net,
    tare: num(lane.tare_weight),
    container: s.container,
    containerType: txt(lane.container_type),
    seal: txt(lane.seal_numbers),
    truck: s.truck,
    driver: s.driver,
    driverPhone: txt(lane.driver_phone),
    bl: s.bl,
    transport: txt(lane.transport_mode),
    loadingPort: s.loadingPort,
    receivingPort: s.receivingPort,
    status: s.status,
    disposition: s.disposition,
    dispositionAt: stamp(lane.disposition_at),
    dispositionNote: txt(lane.disposition_note),
    stockInLane: num(lane.lane_stock_qty),
    billType: lane.purchase_order_id ? "booking" : lane.local_purchase_id ? "local" : null,
    billId: lane.purchase_order_id ? String(lane.purchase_order_id) : lane.local_purchase_id ? String(lane.local_purchase_id) : null,
    warehouse: s.warehouse,
    actor: s.responsible,
    history: events.map((e) => ({
      at: stamp(e.created_at),
      event: txt(e.event_type),
      from: txt(e.from_status),
      to: txt(e.to_status),
      detail: detailText(e.detail),
      actor: txt(e.actor_name),
    })),
  };
}

export function transferDetailOf(t: Row, warehouse: string, billType: "booking" | "local" | null, billId: string | null, purchaseNo: string, load?: LaneSummary): TransferDetail {
  const s = transferSummaryOf(t, warehouse, load);
  return {
    kind: "transfer",
    journal: t.journal === "goods" ? "goods" : "stock",
    sourceWarehouse: txt(t.source_warehouse_label),
    truck: s.truck, container: s.container, driver: s.driver, driverPhone: s.driverPhone,
    bl: txt(t.bl_number ?? load?.bl), actor: txt(t.actor_name),
    id: s.id,
    transferNo: s.transferNo,
    date: s.date,
    destination: s.destination,
    warehouse: s.warehouse,
    goodsName: s.goodsName,
    qty: s.qty,
    unit: s.unit,
    status: s.status,
    reference: s.reference,
    remarks: txt(t.remarks),
    confirmedAt: stamp(t.confirmed_at),
    issuedAt: stamp(t.issued_at ?? (t.journal === "goods" && t.status === "completed" ? t.completed_at : null)),
    reversedAt: stamp(t.reversed_at),
    customer: txt(t.customer_name),
    salesOrderNo: txt(t.sales_order_no),
    billType,
    billId,
    purchaseNo,
  };
}
