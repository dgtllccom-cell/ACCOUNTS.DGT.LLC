import { describe, expect, it } from "vitest";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { OFFICE_TEMPLATE_ID } from "@/lib/reports/invoice-templates/office";
import { DEFAULT_TEMPLATE_FLAGS } from "@/lib/reports/invoice-templates/types";
import { readParts } from "@/lib/print-templates/form-design";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";

// Owner 31-Dec-2026: a PKR bill on AED books shows its frozen rate and the final AED amount in the goods table and the
// totals, on the DGT and the Office layout; each of them, and each report, is a tick under Settings.
const bill = (over: Partial<TradeDocumentInput> = {}): TradeDocumentInput => ({
  docType: "purchase_invoice", txnKind: "purchase", tradeScope: "international", lang: "en", docNo: "PI-DUBAI-0002", docDate: "2026-12-31",
  currency: "PKR", functionalCurrency: "AED", exchangeRate: 79, exchangeRateDivides: true,
  branding: { legalName: "DAMAAN GENERAL TRADING L.L.C" } as TradeDocumentInput["branding"],
  seller: { name: "Haji Abdullah Chaman" }, buyer: { name: "DAMAAN GENERAL TRADING L.L.C" },
  goods: [{ description: "Black Matpe", brand: "NO", size: "10-15 BROKEN / 100 GRAINS", hsCode: "071331", origin: "Afghanistan", packages: 1080, unit: "PP BAGS", quantity: 1080, netWeight: 54000, grossWeight: 54540, unitPrice: 8150, amount: 11002500 }],
  totals: { subTotal: 11002500, grandTotal: 11002500 },
  bookingReports: { loading: "LOADING REPORT\n1. Route: Afghanistan → Nimroz", quantity: "GOODS REPORT\n1. Double cleaned", payment: "PAYMENT REPORT\n1. Credit", final: "FINAL REPORT\n1. Quality check pass" },
  ...over,
} as TradeDocumentInput);
const flags = (design?: Record<string, unknown>) => ({ ...DEFAULT_TEMPLATE_FLAGS, ...(design ? { design: { design: "original", paper: "a4", textSize: 100, marginMm: 8, ...design } } : {}) }) as never;

describe("exchange rate and final currency on the invoice", () => {
  it("DGT layout: rate and AED amount in the table and in the totals", () => {
    const html = renderInvoiceHtml(bill(), "tax_invoice", flags());
    expect(html).toContain("÷ 79");
    expect(html).toContain("139,272.15");
    expect(html).toContain("1 AED = 79 PKR");
    expect(html).toMatch(/AED 139,272\.15/);
  });

  it("Office layout: rate and AED columns in the table, and the totals lines", () => {
    const html = renderInvoiceHtml(bill(), OFFICE_TEMPLATE_ID, flags());
    expect(html).toContain("÷ 79");
    expect(html).toContain("139,272.15 AED");
    const parts = readParts(html)!;
    expect(parts.lines.some((l) => /exchange rate/i.test(l))).toBe(true);
  });

  it("each can be ticked off under Settings", () => {
    const dgt = renderInvoiceHtml(bill(), "tax_invoice", flags({ hideColumns: ["Exchange Rate (frozen)", "Final Amount / AED"], hideLines: ["Exchange Rate (frozen)", "Total in final currency"] }));
    expect(dgt).not.toContain("÷ 79");
    expect(dgt).not.toContain("1 AED = 79 PKR");
    expect(dgt).not.toContain("139,272.15");
  });

  it("a bill in one currency prints no rate columns", () => {
    const html = renderInvoiceHtml(bill({ currency: "AED", exchangeRate: 1 }), "tax_invoice", flags());
    expect(html).not.toContain("÷ 1");
  });
});

describe("the four reports on every document, each a tick", () => {
  it("are offered in Settings on a proforma and an export invoice, not only the contract", () => {
    for (const nameId of ["proforma_invoice", "export_invoice"]) {
      const html = renderInvoiceHtml(bill({ docType: "proforma_invoice" as never, nameId }), OFFICE_TEMPLATE_ID, flags());
      const lines = readParts(html)!.lines;
      for (const title of ["Loading report", "Goods report", "Payment report", "Final contract report"]) expect(lines).toContain(title);
      expect(html).toContain("Route: Afghanistan");
    }
  });

  it("a report ticked off is left out of the paper but stays in the list", () => {
    const html = renderInvoiceHtml(bill(), "tax_invoice", flags({ hideLines: ["Loading report"] }));
    expect(html).not.toContain("Route: Afghanistan");
    expect(html).toContain("Quality check pass");
    expect(readParts(html)!.lines).toContain("Loading report");
  });

  it("DGT bill details keep each report line on its own line, its direction read per line", () => {
    const html = renderInvoiceHtml(bill({ lang: "ur" }), "tax_invoice", flags());
    expect(html).toMatch(/<div class="v" dir="auto" style="unicode-bidi:plaintext">1\. Quality check pass<\/div>/);
  });
});

describe("a dividing rate is never multiplied (other layouts)", () => {
  it("fxConvert / fxRateText follow the saved direction", async () => {
    const { fxConvert, fxRateText } = await import("@/lib/reports/trade-documents/line-money");
    expect(fxConvert(11002500, { exchangeRate: 79, exchangeRateDivides: true })).toBe(139272.15);
    expect(fxConvert(100, { exchangeRate: 3.6725 })).toBe(367.25);
    expect(fxRateText({ currency: "PKR", functionalCurrency: "AED", exchangeRate: 79, exchangeRateDivides: true })).toBe("1 AED = 79 PKR");
  });
});

describe("saved size translation prints in the document language", () => {
  it("uses record translations for items.N.size", async () => {
    const { purchaseOrderToTradeInput } = await import("@/lib/reports/trade-documents/from-transaction");
    const rec = {
      id: "x", purchase_order_no: "AE-001-0002",
      translations: { "items.0.size": { ur: "ہر 100 دانوں میں 10-15 ٹوٹے" } },
      form_data: { form: { purchaseDate: "2026-12-31" }, goodsEntries: [{ goodsName: "Black Matpe", size: "10-15 BROKEN / 100 GRAINS", brand: "NO", qtyNo: 1080, totalAmount: 11002500 }] },
    };
    const opts = { docType: "purchase_invoice", branding: { legalName: "D" }, bank: null } as never;
    const ur = purchaseOrderToTradeInput(rec, { ...(opts as object), lang: "ur" } as never);
    const en = purchaseOrderToTradeInput(rec, { ...(opts as object), lang: "en" } as never);
    expect(ur.goods[0].size).toBe("ہر 100 دانوں میں 10-15 ٹوٹے");
    expect(en.goods[0].size).toBe("10-15 BROKEN / 100 GRAINS");
  });
});
