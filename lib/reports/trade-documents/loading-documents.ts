/**
 * Loading documents (owner, 08-Dec-2026): the six papers printed for ONE loading from every loading screen —
 * Purchase Booking, Local Purchase, Sales Booking and Local Sales. They all go through the same invoice-template
 * engine (Invoice Templates → the chosen / default template, e.g. "Damaan A4"), so the owner designs them in one
 * place. Only the Invoice carries prices; the other five are shipping papers (no prices, like the Packing List).
 *
 * A loading prints only what that loading carried: the bill's lines are scaled to the loaded quantity (owner rule
 * 06-Dec-2026: 10 containers, 2 loaded → the invoice is for the 2), and the loading's own B/L, vessel or truck,
 * container, ports and driver replace the bill's planned ones.
 */

import { PARTY_ROLES, readPartyLinks, type PartyRole } from "@/lib/purchases/loading-party-links";
import type { DocumentGroup } from "./document-names";
import type { TradeDocType, TradeDocumentInput, TradeLineItem, TradeParty } from "./types";

export type LoadingDocType = "commercial_invoice" | "packing_list" | "bl_receipt" | "air_waybill" | "truck_receipt" | "bilty" | "freight_bilty" | "loading_slip";

/** Menu order and labels (all keys exist in lib/i18n/ui.ts in five languages). */
export const LOADING_DOCUMENTS: ReadonlyArray<{ docType: LoadingDocType; labelKey: string; /** how the goods travel with this paper */ group: DocumentGroup }> = [
  { docType: "commercial_invoice", labelKey: "ldoc.invoice", group: "bill" },
  { docType: "packing_list", labelKey: "tdoc.t_packing_list", group: "bill" },
  { docType: "bl_receipt", labelKey: "tdoc.t_bl_receipt", group: "sea" },
  { docType: "air_waybill", labelKey: "tdoc.t_air_waybill", group: "air" },
  { docType: "truck_receipt", labelKey: "tdoc.t_truck_receipt", group: "road" },
  { docType: "bilty", labelKey: "bilty.route", group: "road" },
  { docType: "freight_bilty", labelKey: "bilty.freight", group: "road" },
  { docType: "loading_slip", labelKey: "tdoc.t_loading_slip", group: "other" },
];

const SHIPPING_DOCS: ReadonlySet<TradeDocType> = new Set<TradeDocType>(["packing_list", "bl_receipt", "air_waybill", "truck_receipt", "bilty", "freight_bilty", "loading_slip"]);

/** A shipping paper: printed without prices (packing-list layout). */
export function isShippingDocType(docType: TradeDocType | null | undefined): boolean {
  return !!docType && SHIPPING_DOCS.has(docType);
}

/** What one loading carried, read from the loading record by each screen. Every field is optional. */
export type LoadingDocOverride = {
  loadingNo?: string | null;
  loadingDate?: string | null;
  quantity?: number | null;
  unit?: string | null;
  netWeight?: number | null;
  grossWeight?: number | null;
  blNumber?: string | null;
  vessel?: string | null;
  vehicleNo?: string | null;
  driver?: string | null;
  driverPhone?: string | null;
  transportCompany?: string | null;
  containers?: string[] | null;
  containerSize?: string | null;
  portOfLoading?: string | null;
  portOfDischarge?: string | null;
  /** the goods of this loading when it names them; a multi-goods bill then prints only these, each at its own quantity */
  goods?: LoadingDocGoods[] | null;
  /** exporter → seller / shipper, importer → buyer / consignee, and the notify party chosen for this loading */
  parties?: LoadingDocParties | null;
};

export type LoadingDocGoods = { name: string; quantity: number; netWeight: number | null; grossWeight: number | null };
export type LoadingDocParties = Partial<Record<PartyRole, TradeParty & { companyId?: string }>>;

/** Goods lines saved on a purchase loading (report_payload.goodsEntries), or null when it names none. */
export function loadingGoodsOf(payload: any): LoadingDocGoods[] | null {
  const n = (v: unknown) => Number(String(v ?? "").replace(/,/g, "")) || 0;
  const lines = (Array.isArray(payload?.goodsEntries) ? payload.goodsEntries : []).map((e: any) => {
    const quantity = n(e?.quantityNo || e?.quantity), gross = n(e?.oneQtyKgs), empty = n(e?.oneEmptyKgs);
    return { name: String(e?.goodsName ?? "").trim(), quantity, grossWeight: gross > 0 ? round(gross * quantity, 3) : null, netWeight: gross > 0 ? round(Math.max(0, gross - empty) * quantity, 3) : null };
  }).filter((g: LoadingDocGoods) => g.name && g.quantity > 0);
  return lines.length ? lines : null;
}

/** The companies chosen for this loading (Notify Party, Importer, Exporter), or null. */
export function loadingPartiesOf(payload: any): LoadingDocParties | null {
  const links = readPartyLinks(payload?.partyLinks);
  const out: LoadingDocParties = {};
  for (const role of PARTY_ROLES) {
    const l = links[role];
    if (l) out[role] = { name: l.companyName || l.accountName, accountCode: l.accountNo, accountName: l.accountName, companyId: l.companyId };
  }
  return Object.keys(out).length ? out : null;
}

/** "1080 PP BAGS" on the bill's line is the whole bill's packing; a part of it is printed with the quantity that was loaded. */
const partPacking = (g: TradeLineItem, whole: number, quantity: number | null | undefined) =>
  g.packing && quantity != null && quantity !== whole && Number(String(g.packing).replace(/,/g, "").match(/^\s*([\d.]+)/)?.[1]) === whole ? String(g.packing).replace(/^\s*[\d.,]+/, String(quantity)) : g.packing;

/** The bill's lines for exactly the goods this loading names; null when a name does not point at one bill line. */
function linesOfLoading(bill: TradeLineItem[], loaded: LoadingDocGoods[] | null | undefined): TradeLineItem[] | null {
  if (!loaded?.length || bill.length < 2) return null;
  const key = (v: unknown) => String(v ?? "").trim().toLowerCase();
  const out: TradeLineItem[] = [];
  for (const l of loaded) {
    const match = bill.filter((g) => key(g.description) === key(l.name));
    const whole = match.length === 1 ? Number(match[0].quantity) : 0;
    if (!(whole > 0)) return null;
    const g = match[0], f = l.quantity / whole;
    const part = (v: number | null | undefined, dp = 2) => (v == null ? v ?? null : round(v * f, dp));
    out.push({ ...g, quantity: l.quantity, packing: partPacking(g, whole, l.quantity), packages: part(g.packages, 0), amount: part(g.amount), discount: part(g.discount), taxAmount: part(g.taxAmount), netWeight: l.netWeight ?? part(g.netWeight, 3), grossWeight: l.grossWeight ?? part(g.grossWeight, 3) });
  }
  return out;
}

const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};
const text = (v: unknown): string | null => {
  const s = v == null ? "" : String(v).trim();
  return s && s !== "-" ? s : null;
};
const round = (v: number, dp = 2) => Math.round(v * 10 ** dp) / 10 ** dp;

/**
 * The bill's document narrowed to one loading. Pure: the input is not changed.
 * Lines and money are scaled by loaded quantity ÷ bill quantity; advance / balance are dropped (they belong to the bill).
 */
export function applyLoadingOverride(input: TradeDocumentInput, o: LoadingDocOverride | null | undefined): TradeDocumentInput {
  if (!o) return input;
  const billQty = input.goods.reduce((s, g) => s + (num(g.quantity) ?? 0), 0);
  const loadedQty = num(o.quantity);
  const own = linesOfLoading(input.goods, o.goods);
  const amountOf = (list: TradeLineItem[]) => list.reduce((s, g) => s + (Number(g.amount) || 0), 0);
  // the bill's money follows the value of the goods that were loaded; without named goods, the share of the quantity
  const factor = own && amountOf(input.goods) > 0 ? Math.min(1, amountOf(own) / amountOf(input.goods)) : loadedQty != null && billQty > 0 ? Math.min(1, loadedQty / billQty) : null;
  const scale = (v: number | null | undefined, dp = 2) => (v == null || factor == null ? v ?? null : round(v * factor, dp));

  const goods: TradeLineItem[] = own ? own : factor == null ? input.goods : input.goods.map((g) => ({
    ...g,
    quantity: scale(g.quantity, 3),
    packing: partPacking(g, Number(g.quantity), scale(g.quantity, 3)),
    packages: scale(g.packages, 0),
    amount: scale(g.amount),
    discount: scale(g.discount),
    taxAmount: scale(g.taxAmount),
    netWeight: scale(g.netWeight, 3),
    grossWeight: scale(g.grossWeight, 3),
    ...(o.unit && !g.unit ? { unit: o.unit } : {}),
  }));
  // A single-line bill takes the loading's own weights; several lines keep the scaled share.
  if (goods.length === 1 && !own) {
    if (num(o.netWeight) != null) goods[0] = { ...goods[0], netWeight: num(o.netWeight) };
    if (num(o.grossWeight) != null) goods[0] = { ...goods[0], grossWeight: num(o.grossWeight) };
  }

  // named goods: the totals are the sum of the printed lines, so the foot always agrees with the rows above it
  const ownSum = (k: "netWeight" | "grossWeight" | "packages", fallback: number | null | undefined) => (!own ? fallback : own.every((g) => g[k] != null) ? round(own.reduce((s, g) => s + Number(g[k]), 0), 3) : null);
  const t = input.totals || {};
  const totals = {
    ...t,
    totalQuantity: factor == null ? t.totalQuantity : loadedQty,
    totalPackages: ownSum("packages", scale(t.totalPackages, 0)),
    totalNetWeight: num(o.netWeight) ?? ownSum("netWeight", scale(t.totalNetWeight, 3)),
    totalGrossWeight: num(o.grossWeight) ?? ownSum("grossWeight", scale(t.totalGrossWeight, 3)),
    subTotal: scale(t.subTotal),
    taxAmount: scale(t.taxAmount),
    freight: scale(t.freight),
    insurance: scale(t.insurance),
    grandTotal: scale(t.grandTotal),
    advanceAmount: factor == null ? t.advanceAmount : null,
    balanceAmount: factor == null ? t.balanceAmount : null,
  };

  const tr = input.transport || {};
  const containers = (o.containers || []).map(text).filter((c): c is string => !!c);
  const vehicle = text(o.vehicleNo);
  const transport = {
    ...tr,
    ...(text(o.blNumber) ? { blNumber: text(o.blNumber) } : {}),
    ...(text(o.vessel) || vehicle ? { vessel: text(o.vessel) || vehicle } : {}),
    ...(vehicle && !text(o.vessel) ? { mode: tr.mode || "Truck" } : {}),
    ...(containers.length ? { containers } : {}),
    ...(text(o.containerSize) ? { containerSize: text(o.containerSize) } : {}),
    ...(text(o.portOfLoading) ? { portOfLoading: text(o.portOfLoading) } : {}),
    ...(text(o.portOfDischarge) ? { portOfDischarge: text(o.portOfDischarge) } : {}),
    ...(text(o.loadingDate) ? { etd: text(o.loadingDate) } : {}),
  };

  const p = o.parties ?? {};
  const party = (x: TradeParty & { companyId?: string }): TradeParty => { const { companyId: _id, ...rest } = x; return { ...rest, other: true }; };
  const loadingNo = text(o.loadingNo);
  const driver = text(o.driver);
  const extraNotes = [vehicle && text(o.vessel) ? vehicle : null, driver].filter(Boolean).join(" · ");
  return {
    ...input,
    docNo: loadingNo ? `${input.docNo}-${loadingNo}` : input.docNo,
    docDate: text(o.loadingDate) || input.docDate,
    goods,
    totals,
    transport,
    ...(p.exporter ? { seller: party(p.exporter) } : {}),
    ...(p.importer ? { buyer: party(p.importer) } : {}),
    ...(p.notifyParty ? { notifyParty: party(p.notifyParty) } : {}),
    ...(vehicle || driver ? { truck: { number: vehicle, driver, phone: text(o.driverPhone), company: text(o.transportCompany) } } : {}),
    notes: extraNotes ? [input.notes, extraNotes].filter(Boolean).join(" · ") : input.notes,
  };
}

/** A Sales Booking / Local Sales loading (sales_loading_records row as the screens hold it) as a loading override. */
export function salesLoadingOverride(rec: {
  entry_no?: string | number | null; container_number?: string | null; container_type?: string | null; loading_date?: string | null;
  details?: Record<string, string> | null; goods?: Array<{ quantity?: number | null; gross?: number | null; net?: number | null; unit?: string | null }> | null;
}): LoadingDocOverride {
  const d = rec.details || {};
  const goods = rec.goods || [];
  const sum = (k: "quantity" | "gross" | "net") => goods.reduce((s, g) => s + (Number(g[k]) || 0), 0);
  const entry = rec.entry_no == null || rec.entry_no === "" ? null : `LE-${String(rec.entry_no).padStart(6, "0")}`;
  return {
    loadingNo: entry,
    loadingDate: rec.loading_date || null,
    quantity: sum("quantity") || null,
    unit: goods.find((g) => g.unit)?.unit || null,
    netWeight: sum("net") || null,
    grossWeight: sum("gross") || null,
    blNumber: d.bl || null,
    vessel: d.vessel || null,
    vehicleNo: d.vehicle || d.truckName || null,
    driver: [d.driver, d.driverMobile].filter(Boolean).join(" ") || null,
    containers: rec.container_number ? [rec.container_number] : null,
    containerSize: rec.container_type || null,
    portOfLoading: [d.loadingPort, d.loadingCountry].filter(Boolean).join(", ") || null,
    portOfDischarge: [d.receivedPort, d.receivedCountry].filter(Boolean).join(", ") || null,
  };
}

/** A Local Purchase loading entry (truck dispatch saved on the bill) as a loading override. */
export function localPurchaseEntryOverride(e: {
  loadedQuantity?: number | string | null; grossWeight?: number | string | null; netWeight?: number | string | null;
  truckNo?: string | null; driverName?: string | null; driverPhone?: string | null; transportCompany?: string | null; loadingDate?: string | null;
}, index?: number): LoadingDocOverride {
  return {
    loadingNo: index == null ? null : `L${index + 1}`,
    loadingDate: e.loadingDate || null,
    quantity: Number(e.loadedQuantity) || null,
    netWeight: Number(e.netWeight) || null,
    grossWeight: Number(e.grossWeight) || null,
    vehicleNo: e.truckNo || null,
    driver: e.driverName || null,
    driverPhone: e.driverPhone || null,
    transportCompany: e.transportCompany || null,
  };
}

/** Several loadings of one bill printed together (a bill-level menu): quantities and weights added, references listed. */
export function combineLoadingOverrides(list: LoadingDocOverride[]): LoadingDocOverride | null {
  if (list.length === 0) return null;
  if (list.length === 1) return list[0];
  const add = (k: "quantity" | "netWeight" | "grossWeight") => list.reduce((s, o) => s + (Number(o[k]) || 0), 0) || null;
  const join = (k: "blNumber" | "vessel" | "vehicleNo" | "driver") => [...new Set(list.map((o) => o[k]).filter((v): v is string => !!v))].join(", ") || null;
  const last = list[list.length - 1];
  return {
    loadingNo: null,
    loadingDate: last.loadingDate ?? null,
    quantity: add("quantity"),
    unit: list.find((o) => o.unit)?.unit ?? null,
    netWeight: add("netWeight"),
    grossWeight: add("grossWeight"),
    blNumber: join("blNumber"),
    vessel: join("vessel"),
    vehicleNo: join("vehicleNo"),
    driver: join("driver"),
    containers: [...new Set(list.flatMap((o) => o.containers || []))],
    containerSize: last.containerSize ?? null,
    portOfLoading: last.portOfLoading ?? null,
    portOfDischarge: last.portOfDischarge ?? null,
  };
}
