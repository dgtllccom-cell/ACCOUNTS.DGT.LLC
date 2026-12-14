/**
 * Maps the prepared trade document of a bill to the data the Invoice Template Studio page (public/invoice-studio)
 * renders. Only real values are passed: anything the bill does not have stays empty and the Studio shows a dash.
 */

import { localLineAmount, priceBasisLabel } from "@/lib/reports/trade-documents/line-money";
import type { TradeDocumentInput, TradeDocType, TradeParty } from "@/lib/reports/trade-documents/types";

export type StudioDocKey = "ci" | "pl" | "ii" | "ct" | "pf" | "pg";

export function studioDocKey(docType: TradeDocType): StudioDocKey {
  switch (docType) {
    case "packing_list": return "pl";
    case "purchase_invoice": case "purchase_order": return "ii";
    case "contract": return "ct";
    case "proforma_invoice": return "pf";
    default: return "ci";
  }
}

const lines = (p: TradeParty | null | undefined): string[] => {
  if (!p) return [];
  const out: string[] = [];
  if (p.name) out.push(String(p.name));
  if (p.address) out.push(String(p.address));
  else if (p.country) out.push(String(p.country));
  if (p.taxId) out.push(`TRN: ${p.taxId}`);
  return out;
};

export function toStudioData(input: TradeDocumentInput) {
  const b = input.branding;
  const tr = input.transport || {};
  const tot = input.totals || {};
  const rate = Number(input.exchangeRate);
  const grand = Number(tot.grandTotal) || 0;
  const adv = Number(tot.advanceAmount) || 0;
  return {
    docKey: studioDocKey(input.docType),
    txn: input.txnKind,
    reports: input.bookingReports || null,
    company: {
      co_name: b.entityName || b.legalName || "", co_addr: b.address || "", co_trn: b.taxNumber || "",
      co_phone: b.phone || "", co_mail: b.email || "", co_web: b.website || "", logo_img: b.logoUrl || "",
    },
    country: b.countryName || "", branch: b.branchName || "",
    currency: input.currency || "",
    local: input.functionalCurrency && input.functionalCurrency !== input.currency ? input.functionalCurrency : "",
    fx: rate > 0 ? rate : "",
    fxDivide: Boolean(input.exchangeRateDivides),
    docNo: input.docNo, date: input.docDate || "", bookingNo: input.referenceNos?.booking || "", poNo: input.referenceNos?.po || "",
    payTerms: input.delivery?.paymentTerms || "", incoterms: input.delivery?.incoterms || "",
    sellerLines: lines(input.seller), buyerLines: lines(input.buyer), buyerName: input.buyer?.name || "",
    loadFrom: tr.portOfLoading || "", loadTo: tr.portOfDischarge || tr.placeOfDelivery || "", loadCountry: tr.loadingCountry || "",
    loadDate: tr.etd || "", recvCountry: tr.dischargeCountry || "", receiveDate: tr.eta || "", container: (tr.containers || []).filter(Boolean).join(", "), vessel: tr.vessel || "", voyage: tr.voyage || "",
    shipLine: tr.shippingLine || "", bl: tr.blNumber || "", marks: tr.marks || "",
    costs: { freight: Number(tot.freight) || 0, insurance: Number(tot.insurance) || 0 },
    advancePct: grand > 0 && adv > 0 ? Math.round((adv / grand) * 10000) / 100 : 0,
    goods: (input.goods || []).map((g) => ({
      desc: g.description || "", packing: g.packing || "", hs: g.hsCode || "", origin: "", qn: g.unit || "",
      qty: Number(g.quantity) || 0, gross: Number(g.grossWeight) || 0, empty: Math.max(0, (Number(g.grossWeight) || 0) - (Number(g.netWeight) || 0)),
      net: Number(g.netWeight) || 0, on: priceBasisLabel(g) || "—", rate: Number(g.unitPrice) || 0, marks: "", cbm: 0,
      amount: Number(g.amount) || null, final: localLineAmount(g, rate, Boolean(input.exchangeRateDivides)),
    })),
  };
}
