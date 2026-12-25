import { describe, expect, it } from "vitest";
import { findDocumentKind, PRINT_DOCUMENTS, PURCHASE_BILL_FORM_KEY, PURCHASE_TRANSFER_BILL_KIND, documentTitle } from "@/lib/print-templates/documents";
import { sampleDocument } from "@/lib/print-templates/samples";
import { defaultOptions, renderPrintDocument } from "@/lib/print-templates/render";
import { PURCHASE_BILL_FORM_KEY as BILL_KEY } from "@/lib/reports/purchase-bill/build-purchase-bill";

describe("Purchase Booking — Transfer payment bill in Print Templates", () => {
  it("is a purchase document kind tied to the bill's form design", () => {
    const k = findDocumentKind(PURCHASE_TRANSFER_BILL_KIND);
    expect(PRINT_DOCUMENTS.filter((d) => d.id === PURCHASE_TRANSFER_BILL_KIND)).toHaveLength(1);
    expect(k.category).toBe("purchase");
    expect(k.formKey).toBe(PURCHASE_BILL_FORM_KEY);
    expect(BILL_KEY).toBe("purchase|bill-with-payments");
  });
  it("has its name in all five languages", () => {
    const names = (["en", "ur", "ar", "fa", "ps"] as const).map((l) => documentTitle(findDocumentKind(PURCHASE_TRANSFER_BILL_KIND), l));
    expect(new Set(names).size).toBe(5);
    expect(names[0]).toBe("Purchase Booking — Transfer payment bill");
  });
  it("previews the real bill layout with sample figures, RTL in Urdu", () => {
    const doc = sampleDocument(PURCHASE_TRANSFER_BILL_KIND, "en", { name: "Example" } as never);
    expect(doc.kind).toBe(PURCHASE_TRANSFER_BILL_KIND);
    expect(doc.parties).toHaveLength(2);
    expect(doc.sections?.length).toBe(4);
    const html = renderPrintDocument(sampleDocument(PURCHASE_TRANSFER_BILL_KIND, "ur", { name: "Example" } as never), defaultOptions(PURCHASE_TRANSFER_BILL_KIND, "ur"));
    expect(html).toContain('dir="rtl"');
  });
});
