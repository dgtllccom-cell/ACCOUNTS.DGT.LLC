import type { TradeDocType } from "@/lib/reports/trade-documents/types";

/**
 * The DGT invoice layout (owner 25-Dec-2026) is the first paper of every invoice in Purchase Booking, Sales Booking,
 * Local Purchase and Local Sales (contracts print as the two-sheet DGT contract); packing lists and orders keep their own paper.
 */
export const DGT_TEMPLATE_ID = "tax_invoice";
const NOT_INVOICE = new Set<string>(["packing_list", "purchase_order", "sales_order", "loading_report", "delivery_note"]);
export const isInvoicePaper = (docType: TradeDocType | string | null | undefined, nameId?: string | null): boolean => {
  const id = String(nameId || docType || "");
  if (String(docType || "") === "contract" || /contract/.test(id)) return true; // the two-sheet DGT contract
  if (!id || NOT_INVOICE.has(String(docType || "")) || /packing|order|loading|delivery|waybill|manifest/.test(id)) return false;
  return /invoice/.test(id) || /invoice/.test(String(docType || ""));
};
