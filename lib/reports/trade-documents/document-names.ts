/**
 * The headings one bill or loading can be printed under. Every name opens the same saved figures: only the heading changes and, for a
 * packing list, BL, bilty or slip, the prices are left out (that follows from the document type). Each name keeps its own design.
 */
import type { TradeDocType, TradeTxnKind } from "./types";

export type DocumentGroup = "bill" | "road" | "sea" | "air" | "other";
export type DocumentName = { id: string; docType: TradeDocType; titleKey: string };

const GROUP_OF: Partial<Record<TradeDocType, DocumentGroup>> = { bl_receipt: "sea", air_waybill: "air", truck_receipt: "road", bilty: "road", freight_bilty: "road", loading_slip: "other" };
/** which file a document belongs to: the bill, or the paper of the truck, the ship or the plane */
export const groupOf = (docType: TradeDocType): DocumentGroup => GROUP_OF[docType] ?? "bill";
/** how a loading travels, from the words saved on the bill ("By Sea", "Truck", "By Road and By Sea") */
export function travelGroups(mode: string | null | undefined): DocumentGroup[] {
  const m = String(mode ?? "").toLowerCase();
  return ([["road", /road|truck/], ["sea", /sea|ship|vessel/], ["air", /\bair\b|plane|flight/]] as const).filter(([, re]) => re.test(m)).map(([g]) => g);
}
/** the names in their files; the papers of this loading's own transport come right after the bills */
export function groupedNames(names: readonly DocumentName[], mode?: string | null): Array<{ group: DocumentGroup; names: DocumentName[]; own: boolean }> {
  const own = travelGroups(mode);
  const order: DocumentGroup[] = ["bill", ...own, ...(["road", "sea", "air"] as const).filter((g) => !own.includes(g)), "other"];
  return order.map((group) => ({ group, own: own.includes(group), names: names.filter((d) => groupOf(d.docType) === group) })).filter((g) => g.names.length);
}

const n = (id: string, docType: TradeDocType, titleKey = `tdoc.t_${id}`): DocumentName => ({ id, docType, titleKey });

const PURCHASE = n("purchase_invoice", "purchase_invoice");
const SALES = n("sales_invoice", "sales_invoice");
const PROFORMA = n("proforma_invoice", "proforma_invoice");
const COMMERCIAL = n("commercial_invoice", "commercial_invoice");
const IMPORT = n("import_invoice", "commercial_invoice");
const EXPORT = n("export_invoice", "export_invoice");
const PACKING = n("packing_list", "packing_list");
const TAX = n("tax_invoice", "tax_invoice");
/** both papers in one: the invoice, and the packing list under it */
const INVOICE_PACKING = n("invoice_packing_list", "commercial_invoice");
// the order the owner gave (17-Dec-2026): these six first, the others after them

/** the truck papers: the owner's route bilty and freight bilty */
const BILTIES = [n("bilty", "bilty", "bilty.route"), n("freight_bilty", "freight_bilty", "bilty.freight")] as const;

export const PURCHASE_NAMES: readonly DocumentName[] = [COMMERCIAL, PACKING, TAX, IMPORT, INVOICE_PACKING, n("purchase_contract", "contract"), PROFORMA, PURCHASE, EXPORT, n("purchase_order", "purchase_order"), ...BILTIES];
export const SALES_NAMES: readonly DocumentName[] = [COMMERCIAL, PACKING, TAX, IMPORT, INVOICE_PACKING, n("sales_contract", "contract"), PROFORMA, SALES, EXPORT, ...BILTIES];
/** printed for one loading; BL and bilty come as the first copy and the copies that go with the goods */
export const LOADING_NAMES: readonly DocumentName[] = [
  COMMERCIAL, PACKING, TAX, IMPORT, INVOICE_PACKING, PROFORMA, EXPORT,
  n("bl_receipt", "bl_receipt"), n("bl_draft", "bl_receipt"), n("bl_instruction", "bl_receipt"), n("bl_office", "bl_receipt"),
  n("air_waybill", "air_waybill"), n("air_office", "air_waybill"),
  ...BILTIES, n("bilty_driver", "bilty"), n("bilty_receiver", "bilty"), n("bilty_office", "bilty"),
  n("truck_receipt", "truck_receipt"), n("loading_slip", "loading_slip"),
];

const ALL = new Map([...PURCHASE_NAMES, ...SALES_NAMES, ...LOADING_NAMES].map((d) => [d.id, d]));
export const documentName = (id: string | null | undefined): DocumentName | null => (id ? ALL.get(id) ?? null : null);

export const namesFor = (kind: TradeTxnKind, loading: boolean): readonly DocumentName[] => (loading ? LOADING_NAMES : kind === "sales" ? SALES_NAMES : PURCHASE_NAMES);
/** the name that carries a document type's own heading */
export const nameOfType = (docType: TradeDocType, kind: TradeTxnKind): string => (docType === "contract" ? `${kind}_contract` : docType);
