import { withGroupSeal } from "@/lib/print-templates/group-seal";
import { describe, expect, it } from "vitest";
import { sameHeading } from "@/lib/i18n/print-documents";
import { t } from "@/lib/i18n/ui";
import { applyColumns, columnHeadings } from "@/lib/print-templates/form-columns";
import { cleanFormDesign } from "@/lib/print-templates/form-design";
import { officeInvoiceDocument } from "@/lib/reports/invoice-templates/office";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { DEFAULT_TEMPLATE_FLAGS as FLAGS } from "@/lib/reports/invoice-templates/types";
import type { TradeDocumentInput } from "@/lib/reports/trade-documents/types";

const bill = (over: Partial<TradeDocumentInput> = {}): TradeDocumentInput => ({
  docType: "tax_invoice", txnKind: "sales", tradeScope: "international", lang: "en", docNo: "SB-42", docDate: "2026-12-10",
  branding: { legalName: "North Star Trading", entityName: "UAE", countryName: "UAE", taxNumber: "100" } as TradeDocumentInput["branding"],
  seller: { name: "North Star Trading", taxId: "100" }, buyer: { name: "Al Noor Foods", taxId: "123-456" },
  goods: [
    { description: "Walnut", brand: "Gold", hsCode: "080232", quantity: 10, unit: "Cartons", netWeight: 100, unitPrice: 5, amount: 500, taxAmount: 25 },
    { description: "Almond", brand: "Gold", hsCode: "080212", quantity: 10, unit: "Cartons", netWeight: 100, unitPrice: 5, amount: 500, taxAmount: 25 },
  ],
  currency: "USD", exchangeRate: 3.6725, functionalCurrency: "AED", taxTerms: { taxLabel: "VAT", taxIdLabel: "TRN" },
  totals: { subTotal: 1000, taxAmount: 50, grandTotal: 1050 }, bank: { bankName: "Test Bank", iban: "AE00" }, ...over,
});
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const heads = (d: Document) => Array.from(d.querySelector(".tb")!.querySelectorAll("thead th"), (c) => c.textContent);

describe("purchase and sales documents on the new template", () => {
  it("prints the bill's own figures, the full exchange rate, and the country's tax words", () => {
    const d = officeInvoiceDocument(bill(), FLAGS);
    const value = (label: string) => d.totals?.find((x) => x.label === label)?.value;
    expect([value("VAT"), value("Grand Total"), value("Exchange Rate (frozen)")]).toEqual(["50.00 USD", "1,050.00 USD", "1 USD = 3.6725 AED"]);
    expect(d.parties?.[1].lines).toContain("TRN: 123-456");
    expect(d.rows?.[0]).toMatchObject({ rate: "5%", tax: "25.00", final: "525.00", price: "5.00\nUSD / KG", qty: "10\nCartons", weight: "—\n100" });
  });

  it("divides by the rate when the bill does", () => {
    const d = officeInvoiceDocument(bill({ exchangeRate: 280, exchangeRateDivides: true, functionalCurrency: "USD", currency: "PKR", totals: { grandTotal: 2800 } }), FLAGS);
    expect(d.totals?.map((x) => x.value)).toEqual(expect.arrayContaining(["1 USD = 280 PKR", "10.00 USD"]));
  });

  it("shows no prices, tax or bank on a packing list", () => {
    const html = renderInvoiceHtml(bill({ docType: "packing_list" }), "dgt_office", FLAGS);
    for (const word of ["Unit Price", "Grand Total", "VAT", "Test Bank", "525.00"]) expect(html).not.toContain(word);
  });

  it("has no built-in company name or logo", () => {
    expect(renderInvoiceHtml(bill({ branding: { countryName: "UAE", entityName: "UAE" } as TradeDocumentInput["branding"] }), "dgt_office", FLAGS).replace(/damaan-business-group-seal\.svg/g, "")).not.toMatch(/damaan|digital dock/i);
  });

  it("carries the Damaan Business Group seal once, in the centre (owner 25-Dec-2026)", () => {
    const html = renderInvoiceHtml(bill(), "dgt_office", FLAGS);
    expect(html.match(/damaan-business-group-seal\.svg/g)).toHaveLength(1);
    expect(withGroupSeal(html)).toBe(html);
  });

  it("keeps text from the bill as text", () => {
    expect(renderInvoiceHtml(bill({ notes: "<img src=x onerror=alert(1)>" }), "dgt_office", FLAGS)).not.toContain("<img src=x");
  });

  it("leaves hidden columns out of the public page, in every language", () => {
    for (const lang of ["en", "ur", "ar", "fa", "ps"] as const) {
      const html = renderInvoiceHtml(bill({ lang }), "dgt_office", { ...FLAGS, finalColumns: true, design: { hideColumns: ["Brand", "Unit Price", "Amount"], addColumns: ["Checked"] } });
      const h = heads(parse(html));
      expect(h).not.toContain(t(lang, "tdoc.brand")); expect(h).not.toContain(t(lang, "tdoc.col_unit_price")); expect(h).not.toContain(t(lang, "tdoc.col_amount")); expect(h.at(-1)).toBe("Checked");
    }
  });
});

describe("table columns of any form", () => {
  const table = '<table><thead><tr><th>Date</th><th>Details</th><th>Debit USD</th></tr></thead><tbody><tr><td>1</td><td>a</td><td>5</td></tr><tr><td colspan="3">note</td></tr></tbody><tfoot><tr><td colspan="2">Total</td><td>5</td></tr></tfoot></table>';

  it("takes out one column from every row and keeps the sums under their own column", () => {
    const d = parse(table);
    expect(columnHeadings(d)).toEqual(["Date", "Details", "Debit USD"]);
    applyColumns(d, ["Details"], undefined);
    expect(Array.from(d.querySelectorAll("tr"), (r) => Array.from(r.cells, (c) => `${c.textContent}/${c.colSpan}`))).toEqual([["Date/1", "Debit USD/1"], ["1/1", "5/1"], ["note/2"], ["Total/1", "5/1"]]);
  });

  it("adds an empty column at the end", () => {
    const d = parse(table);
    applyColumns(d, undefined, ["Remarks"]);
    expect(Array.from(d.querySelectorAll("tr"), (r) => [r.cells[r.cells.length - 1].textContent, r.cells[r.cells.length - 1].colSpan])).toEqual([["Remarks", 1], ["", 1], ["note", 4], ["", 1]]);
  });

  it("never empties a table, and leaves tables with joined rows alone", () => {
    const d = parse(table);
    applyColumns(d, ["Date", "Details", "Debit USD"], undefined);
    expect(d.querySelectorAll("thead th").length).toBe(1);
    expect(columnHeadings(parse(table.replace("<td>1</td>", '<td rowspan="2">1</td>')))).toEqual([]);
  });

  it("knows a heading in five languages and accepts only plain, short names", () => {
    const words = ["en", "ur", "ar", "fa", "ps"].map((l) => `${t(l, "tdoc.col_amount")} USD`);
    for (const a of words) for (const b of words) expect(sameHeading(a, b)).toBe(true);
    const pairs = ["en", "ur", "ar", "fa", "ps"].map((l) => `${t(l, "tdoc.col_gross_wt")} / ${t(l, "tdoc.col_net_wt")}`);
    for (const a of pairs) for (const b of pairs) expect(sameHeading(a, b)).toBe(true);
    expect(sameHeading("Amount", "Total Amount")).toBe(false);
    expect(sameHeading("Debit", "Debit USD")).toBe(false);
    expect(cleanFormDesign({ addColumns: ["a", "a", "b", "c", "d", "e", 5, " "], hideColumns: "x" })).toMatchObject({ addColumns: ["a", "b", "c", "d"] });
  });
});
