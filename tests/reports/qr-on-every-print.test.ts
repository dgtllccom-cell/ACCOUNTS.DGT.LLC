import { describe, expect, it } from "vitest";
import { fillDocumentQr, hasAnyQr, hasDocumentQr, withDocumentQr, withoutDocumentQr } from "@/lib/reports/document-link";
import { renderFlowDocument, defaultOptions } from "@/lib/print-templates/render";
import { qrCodeSvgMarkup } from "@/lib/qr/qr-core";

// Owner 31-Dec-2026: every printed paper carries a code that opens that very paper on any phone (browser, no sign-in).
const page = `<!doctype html><html lang="ur"><head><title>x</title></head><body><div class="page">Contract</div></body></html>`;

describe("a code on every paper", () => {
  it("a paper without a code gets one slot, which the print window fills with its link", () => {
    const html = withDocumentQr(page, "دیکھنے کے لیے اسکین کریں");
    expect(hasDocumentQr(html)).toBe(true);
    expect(html).toContain("دیکھنے کے لیے اسکین کریں");
    expect(html.match(/data-erp-auto-qr=""/g)).toHaveLength(1);
    expect(fillDocumentQr(html, "https://api.dgt.llc/p/abc")).toContain('aria-label="QR code https://api.dgt.llc/p/abc"');
  });

  it("never twice: a paper with its own slot or its own QR is left as it is", () => {
    const own = page.replace("Contract", qrCodeSvgMarkup("https://x", { size: 60 }));
    expect(hasAnyQr(own)).toBe(true);
    expect(withDocumentQr(own, "Scan")).toBe(own);
    const once = withDocumentQr(page, "Scan");
    expect(withDocumentQr(once, "Scan")).toBe(once);
  });

  it("label sheets and private HR papers get no code", () => {
    const labels = page.replace("<body>", '<body data-no-document-qr="">');
    expect(withDocumentQr(labels, "Scan")).toBe(labels);
    const hr = withoutDocumentQr(page);
    expect(withDocumentQr(hr, "Scan")).toBe(hr);
  });

  it("the shared print engine leaves the slot on a full paper with no ready code", () => {
    const html = renderFlowDocument({ kind: "commercial-invoice", title: "Bill", number: "1", company: { name: "Co" }, columns: [], rows: [], totals: [{ label: "Total", value: "10" }] } as never, { ...defaultOptions("commercial-invoice", "en"), showQr: true });
    expect(hasDocumentQr(html)).toBe(true);
  });
});
