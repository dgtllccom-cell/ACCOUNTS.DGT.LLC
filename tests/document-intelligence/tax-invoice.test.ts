import { describe, expect, it } from "vitest";
import { extractFields, extractLineItems } from "@/lib/document-intelligence/extractors";
import { parseTaxInvoice } from "@/lib/document-intelligence/tax-invoice-parser";
import { initialReview } from "@/lib/document-intelligence/review-init";
import { getIntakeModule } from "@/lib/document-intelligence/intake-modules";
import { buildTargetPayload, handoffBlockers } from "@/lib/document-intelligence/review-state";
import { partyNameScore } from "@/lib/document-intelligence/party-match";
import { localPurchaseLines } from "@/lib/purchases/intake-goods";

const HEAD = "S# \tGOODS\nNAME \tBRAND / SIZE \tHS\nCODE\nQUANTITY\nUNIT\nPER CARTON\nGROSS / NET\nTOTAL WEIGHT\nGROSS / NET\nRATE\nAED/KG\nAMOUNT\nAED\nVAT %\nVAT AED\nFINAL\nAED\n";
const top = (nos: string) => `SALES TAX INVOICE ORIGINAL FOR\nRECIPIENT\nShipper:\nSAMPLE GENERAL TRADING LLC\nOFFICE NO 1\nDUBAI, UAE\n${nos}Consignee (Notify Party):\nTEST BUYER\nCITY\nPlace of Delivery:\nFREE ZONE\nFINAL DESTINATION\nLOCAL DELIVERY\n`;
/** boxes in reading order */
const PLAIN = top("Tax Invoice No:\nTI/71/2026\nDate:\n14/11/2026\nInvoice No:\n71\nInvoice Date:\n14/11/2026\n")
  + "PRICING BASIS:\n2,100 CARTONS × 10.000 KG NET\nAED 17.00 PER KG\nPAYMENT TERMS: CASH / TRANSFER\nBENEFICIARY BANK ADDRESS: Ground Floor\n" + HEAD
  + "1 WALNUT\nKERNELS\nBrand\nSAMPLE QUALITY\nSize\nNOT SPECIFIED\n08023200 \t2,100\nCARTONS\nGross\n10.250 KG\nNet\n10.000 KG\nGross\n21,525.000 KG\nNet\n21,000.000 KG\n17.00 \t357,000.00 \t0%\nAED 0.00\n357,000.00\nTOTAL AMOUNT AED 357,000.00\nLESS: EXPENSES AED 3,000.00\nTOTAL VAT (0%) AED 0.00\nFINAL TOTAL AED 354,000.00";
/** an edited invoice: number, rate and amount are printed after everything else */
const EDITED = top("Tax Invoice No: \tDate:\n14/11/2026\nInvoice No: \tInvoice Date:\n14/11/2026\n") + HEAD
  + "1 WALNUT\nKERNELS\nBrand\nSAMPLE QUALITY\nSize\nNOT SPECIFIED\n08023200\nCARTONS\nGross\n10.250 KG\nNet\n10.000 KG\nGross\nNet\n0%\nAED 0.00\n000 KG NET\n2500 CARTONS\n2,500 25,625.000 KG\n25,000.000 KG\nPAYMENT TERMS - 30 DAYS CREDIT\nGoods are supplied on 30 days credit.\nFull payment is due 30 calendar days\nPAYMENT: 30 DAYS FROM GOODS COLLECTION\nTI/72/2026\n72\n16.50 412,500.00 412,500.00\nAED 16.50 PER KG\nTOTAL AMOUNT (BEFORE VAT) AED 412,500.00\nTOTAL VAT (0%) AED 0.00\nFINAL TOTAL AED 412,500.00";
/** an edited invoice that prints its dates, number, rate, amount and totals after all headings */
const MOVED = top("Tax Invoice No: \tDate:\nInvoice No: \tInvoice Date:\n") + HEAD
  + "1 WALNUT\nKERNELS\nBrand\nSAMPLE QUALITY\nSize\nNOT SPECIFIED\n08023200\nCARTONS\nGross\n10.250 KG\nNet\n10.000 KG\nGross\nNet\n0%\nAED 0.00\n2500 CARTONS\n2,500 25,625.000 KG\n25,000.000 KG\nPAYMENT TERMS - 30 DAYS CREDIT\nGoods are supplied on 30 days credit.\nPAYMENT: 30 DAYS FROM GOODS COLLECTION\nTOTAL AMOUNT (BEFORE VAT)\nTOTAL VAT (0%) AED 0.00\nFINAL TOTAL\n14/11/2026\n14/11/2026\nNot confirmed\n2,500 CARTONS x 10.000 KG NET\nTI/73/2026\n73\n15.50 387,500.00 387,500.00\nAED 15.50 PER KG\nAED 387,500.00\nAED 387,500.00";

const bundle = (text: string) => {
  const pages = [{ pageNumber: 1, text }] as any;
  return {
    job: {},
    fields: extractFields(text, pages, "tax_invoice").map((c) => ({ field_key: c.key, raw_value: c.rawValue, normalized_value: c.normalizedValue })),
    lineItems: extractLineItems(text, pages).map((l) => ({ description: l.description, hs_code: l.hsCode, brand: l.brand, quantity: l.quantity, unit: l.unit, packages: l.packages, unit_price: l.unitPrice, amount: l.amount, gross_weight: l.grossWeight, net_weight: l.netWeight, page_number: l.pageNumber })),
  };
};
const ACC = "11111111-1111-4111-8111-111111111111", PS = "22222222-2222-4222-8222-222222222222";
const ctx: any = { candidates: [], accountOptions: [], selectedPartyId: null, documentPartyName: "TEST BUYER CITY", rate: { rate: 1, baseCurrency: "AED" }, partyAccountId: ACC, branchTradeAccountId: PS };

describe("tax invoice → Local Purchase bill", () => {
  it.each([
    ["boxes in order", PLAIN, "TI/71/2026", 2100, 21525, 21000, 17, 357000, null],
    ["edited invoice", EDITED, "TI/72/2026", 2500, 25625, 25000, 16.5, 412500, 30],
    ["figures after the totals", MOVED, "TI/73/2026", 2500, 25625, 25000, 15.5, 387500, 30],
  ])("%s", (_n, text, no, packages, gross, net, rate, amount, days) => {
    const v = parseTaxInvoice(text as string);
    expect(v).toMatchObject({ isTaxInvoice: true, taxInvoiceNo: no, date: "2026-11-14", recipient: "TEST BUYER CITY", issuer: "SAMPLE GENERAL TRADING LLC", creditDays: days, currency: "AED" });
    expect(v.goods).toHaveLength(1);
    expect(v.goods[0]).toMatchObject({ description: "WALNUT KERNELS", brand: "SAMPLE QUALITY", size: null, hsCode: "08023200", packages, packageUnit: "Cartons", grossWeight: gross, netWeight: net, rate, amount, rateBasis: "kg" });

    expect(extractFields(text as string, [{ pageNumber: 1, text }] as any, "tax_invoice").find((x) => x.key === "consignee")?.rawValue).toBe("TEST BUYER CITY");
    const mod = getIntakeModule("local_purchase")!;
    const s = initialReview(bundle(text as string), mod, ctx);
    expect(s.accounts).toMatchObject({ supplierAccountId: ACC, purchaseAccountId: PS });
    expect(handoffBlockers(mod, s)).toEqual([]);
    const p = buildTargetPayload(mod, s, {});
    expect(p).toMatchObject({ supplierName: "TEST BUYER CITY", manualBillNo: no, purchaseDate: "2026-11-14", currency: "AED", ...(days ? { creditDays: days } : {}) });
    const [line] = localPurchaseLines(s.items as any, [{ id: "g1", goodsName: "Walnut Kernel" }], "AED");
    expect(line).toMatchObject({ goodsId: "g1", goodsName: "Walnut Kernel", brand: "SAMPLE QUALITY", quantityName: "Cartons", quantityCount: packages, weightPerPkg: 10.25, emptyKgs: 0.25, totalGrossWeight: gross, netWeight: net, purchaseRate: rate, finalCost: amount, rateType: "per_kg" });
  });
  it("expenses deducted on the invoice are flagged, not decided", () => {
    const f = extractFields(PLAIN, [{ pageNumber: 1, text: PLAIN }] as any, "tax_invoice");
    expect(f.find((x) => x.key === "grand_total")).toMatchObject({ normalizedValue: "354000", validationStatus: "amber" });
    expect(f.find((x) => x.key === "supplier_name")?.rawValue).toBe("SAMPLE GENERAL TRADING LLC");
  });
  it("figures that do not prove each other stay empty", () => {
    const v = parseTaxInvoice(PLAIN.replace("21,000.000 KG", "20,900.000 KG"));
    expect(v.goods[0]).toMatchObject({ packages: null, netWeight: null, amount: null });
  });
  it("totals and date away from their headings are read only when they are certain", () => {
    expect(parseTaxInvoice(MOVED)).toMatchObject({ goodsTotal: 387500, finalTotal: 387500, lessExpenses: null });
    expect(parseTaxInvoice(MOVED.replace("FINAL TOTAL\n14/11/2026", "FINAL TOTAL\n15/11/2026")).date).toBeNull();
    const wrong = parseTaxInvoice(MOVED.replace("15.50 387,500.00 387,500.00\nAED 15.50", "15.60 387,500.00 387,500.00\nAED 15.60"));
    expect(wrong).toMatchObject({ goodsTotal: null, finalTotal: null });
    expect(wrong.goods[0]).toMatchObject({ rate: null, amount: null, netWeight: 25000 });
  });
  it("L.L.C and LLC are the same company name", () => expect(partyNameScore("SAMPLE GENERAL TRADING LLC", "SAMPLE GENERAL TRADING L.L.C")).toBe(1));
  it("another document is not read as a tax invoice", () => expect(parseTaxInvoice("SALES CONTRACT\nThe Seller: A\nThe Buyer: B").isTaxInvoice).toBe(false));
});
