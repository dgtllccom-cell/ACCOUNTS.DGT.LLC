/**
 * The headings one bill or loading can be printed under. Every name opens the same saved figures: only the heading changes and, for a
 * packing list, BL, bilty or slip, the prices are left out (that follows from the document type). Each name keeps its own design.
 */
import type { TradeDocType, TradeTxnKind } from "./types";

export type DocumentName = { id: string; docType: TradeDocType; titleKey: string };

const n = (id: string, docType: TradeDocType, titleKey = `tdoc.t_${id}`): DocumentName => ({ id, docType, titleKey });

const PURCHASE = n("purchase_invoice", "purchase_invoice");
const SALES = n("sales_invoice", "sales_invoice");
const PROFORMA = n("proforma_invoice", "proforma_invoice");
const COMMERCIAL = n("commercial_invoice", "commercial_invoice");
const IMPORT = n("import_invoice", "commercial_invoice");
const EXPORT = n("export_invoice", "export_invoice");
const PACKING = n("packing_list", "packing_list");
const TAX = n("tax_invoice", "tax_invoice");

export const PURCHASE_NAMES: readonly DocumentName[] = [PURCHASE, PROFORMA, IMPORT, EXPORT, COMMERCIAL, PACKING, TAX, n("purchase_order", "purchase_order"), n("purchase_contract", "contract")];
export const SALES_NAMES: readonly DocumentName[] = [SALES, PROFORMA, EXPORT, IMPORT, COMMERCIAL, PACKING, TAX, n("sales_contract", "contract")];
/** printed for one loading; BL and bilty come as the first copy and the copies that go with the goods */
export const LOADING_NAMES: readonly DocumentName[] = [
  COMMERCIAL, PROFORMA, IMPORT, EXPORT, PACKING,
  n("bl_receipt", "bl_receipt"), n("bl_draft", "bl_receipt"), n("bl_instruction", "bl_receipt"), n("bl_office", "bl_receipt"),
  n("bilty", "bilty"), n("bilty_driver", "bilty"), n("bilty_receiver", "bilty"), n("bilty_office", "bilty"),
  n("truck_receipt", "truck_receipt"), n("loading_slip", "loading_slip"),
];

const ALL = new Map([...PURCHASE_NAMES, ...SALES_NAMES, ...LOADING_NAMES].map((d) => [d.id, d]));
export const documentName = (id: string | null | undefined): DocumentName | null => (id ? ALL.get(id) ?? null : null);

export const namesFor = (kind: TradeTxnKind, loading: boolean): readonly DocumentName[] => (loading ? LOADING_NAMES : kind === "sales" ? SALES_NAMES : PURCHASE_NAMES);
/** the name that carries a document type's own heading */
export const nameOfType = (docType: TradeDocType, kind: TradeTxnKind): string => (docType === "contract" ? `${kind}_contract` : docType);
