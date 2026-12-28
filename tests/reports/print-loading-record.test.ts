// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { printStore } from "@/lib/store/print-store";
import { printLoadingRecord } from "@/lib/reports/print-loading-record";

/** Owner 09-Dec-2026: Loading Record Details print = the screen's own content on one A4 sheet. */
describe("printLoadingRecord", () => {
  it("writes the screen content, the 3 + 2 card layout and three signatures into the print window", () => {
    const open = vi.spyOn(window, "open");
    const body = document.createElement("div");
    body.innerHTML = `<div data-loading-record-cards><div>Contract Details AE-001-0006</div><div>b</div><div>c</div><div>d</div><div>e</div></div><div>Summary</div>`;
    const ok = printLoadingRecord({ body, title: "Loading Record Details — AE-001-0006", subtitle: "Loading Ref: PLR-1", status: "Fully Loaded", brand: "UAE Main Branch",
      lang: "ur", dir: "rtl", labels: { preparedBy: "Prepared By", checkedBy: "Checked By", approvedBy: "Approved By", printedOn: "Printed", page: "Page" } });
    expect(ok).toBe(true);
    // the shared window: print, PDF, Excel and Word; never a window of its own
    expect(open).not.toHaveBeenCalled(); expect(printStore.getState().isOpen).toBe(true);
    const html = printStore.getState().htmlContent; expect(html).not.toContain("window.print");
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("Contract Details AE-001-0006");
    expect(html).toContain("lr-cards");
    expect(html).toContain("@page { size: A4 portrait");
    for (const s of ["Prepared By", "Checked By", "Approved By"]) expect(html).toContain(s);
  });
});
