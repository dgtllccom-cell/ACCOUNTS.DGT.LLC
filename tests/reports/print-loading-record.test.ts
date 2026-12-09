// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { printLoadingRecord } from "@/lib/reports/print-loading-record";

/** Owner 09-Dec-2026: Loading Record Details print = the screen's own content on one A4 sheet. */
describe("printLoadingRecord", () => {
  it("writes the screen content, the 3 + 2 card layout and three signatures into the print window", () => {
    let html = "";
    const fake = { document: { open: vi.fn(), write: (h: string) => { html += h; }, close: vi.fn() }, focus: vi.fn(), print: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(fake as any);
    const body = document.createElement("div");
    body.innerHTML = `<div data-loading-record-cards><div>Contract Details AE-001-0006</div><div>b</div><div>c</div><div>d</div><div>e</div></div><div>Summary</div>`;
    const ok = printLoadingRecord({ body, title: "Loading Record Details — AE-001-0006", subtitle: "Loading Ref: PLR-1", status: "Fully Loaded", brand: "UAE Main Branch",
      lang: "ur", dir: "rtl", labels: { preparedBy: "Prepared By", checkedBy: "Checked By", approvedBy: "Approved By", printedOn: "Printed", page: "Page" } });
    expect(ok).toBe(true);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("Contract Details AE-001-0006");
    expect(html).toContain("lr-cards");
    expect(html).toContain("@page { size: A4 portrait");
    for (const s of ["Prepared By", "Checked By", "Approved By"]) expect(html).toContain(s);
  });

  it("reports failure when the browser blocks the window, so the screen can fall back", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    expect(printLoadingRecord({ body: document.createElement("div"), title: "t", subtitle: "", status: "", brand: "",
      labels: { preparedBy: "", checkedBy: "", approvedBy: "", printedOn: "", page: "" } })).toBe(false);
  });
});
