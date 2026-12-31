import { describe, expect, it } from "vitest";
import { writeFileSync } from "node:fs";
import { purchaseOrderToTradeInput, type MapOptions } from "@/lib/reports/trade-documents/from-transaction";
import { formatReportText, withReportsAnnex, REPORT_LAYOUTS } from "@/lib/reports/invoice-templates/booking-reports-block";
import { renderInvoiceHtml } from "@/lib/reports/invoice-templates/render-invoice-html";
import { DGT_TEMPLATE_ID } from "@/lib/reports/invoice-templates/dgt-layout";

const LOADING = "Loading and route report\n1. Goods are loaded at Kashgar on an open truck trailer.\n2. The driver keeps the tarpaulin tied until Sher Khan Bandar.\n3. Transit via Hairatan to Tashkent.";
const rec = {
  id: "po-brx-1",
  currency_code: "USD",
  created_at: "2026-12-31T00:00:00Z",
  form_data: { form: { loadingReport: LOADING, quantityReport: "2,500 cartons, net 10 kg, gross 10.250 kg.", paymentReport: "Payment report\n1. 20% advance within 3 days.\n2. Balance before arrival.", remarks: "Final contract report\nAll terms as per the signed contract." }, goodsEntries: [{ goodsName: "Garlic", quantity: 2500, coursePrice: 4650 }] },
};
const opts = (docType: MapOptions["docType"], lang: "en" | "ur" = "en"): MapOptions => ({ docType, lang, orientation: "portrait", branding: { entityName: "DGT" } as any });

describe("booking reports on printed documents", () => {
  it("keeps the report's own lines and numbered points", () => {
    const html = formatReportText(LOADING);
    expect(html).toContain("<h5 dir=\"auto\">Loading and route report</h5>");
    expect(html.match(/<li /g)?.length).toBe(3);
    expect(html).toContain("<ol>");
  });
  it("escapes report text", () => {
    expect(formatReportText("<script>x</script>")).not.toContain("<script>");
  });
  for (const docType of ["purchase_invoice", "packing_list", "tax_invoice", "purchase_order", "commercial_invoice"] as const) {
    it(`${docType} carries the reports sheet`, () => {
      const input = purchaseOrderToTradeInput(rec, opts(docType));
      const html = renderInvoiceHtml(input, DGT_TEMPLATE_ID);
      expect(html).toContain('data-testid="booking-reports"');
      expect(html).toContain("Sher Khan Bandar");
    });
  }
  it("'none' leaves them out, and a bill without reports gets no sheet", () => {
    const input = purchaseOrderToTradeInput(rec, opts("packing_list"));
    expect(withReportsAnnex("<html><body></body></html>", { ...input, reportsLayout: "none" })).not.toContain("booking-reports");
    expect(withReportsAnnex("<html><body></body></html>", { ...input, bookingReports: null })).not.toContain("booking-reports");
  });
  it("the contract keeps them in its steps unless another layout is chosen", () => {
    const input = purchaseOrderToTradeInput(rec, opts("contract"));
    expect(renderInvoiceHtml(input, "tax_invoice")).not.toContain('data-testid="booking-reports"');
    const grid = renderInvoiceHtml({ ...input, reportsLayout: "grid" }, "tax_invoice");
    expect(grid).toContain('data-layout="grid"');
  });
  it("every layout renders (preview files)", () => {
    for (const layout of REPORT_LAYOUTS) {
      for (const lang of ["en", "ur"] as const) {
        const input = { ...purchaseOrderToTradeInput(rec, opts("packing_list", lang)), reportsLayout: layout, orientation: layout === "columns" ? "landscape" as const : "portrait" as const };
        const html = renderInvoiceHtml(input, DGT_TEMPLATE_ID);
        expect(html).toContain(`data-layout="${layout}"`);
        if (process.env.BRX_DUMP) writeFileSync(`/tmp/brx/${layout}-${lang}.html`, html);
      }
    }
    if (process.env.BRX_DUMP) writeFileSync("/tmp/brx/contract-en.html", renderInvoiceHtml(purchaseOrderToTradeInput(rec, opts("contract")), "tax_invoice"));
  });
});
