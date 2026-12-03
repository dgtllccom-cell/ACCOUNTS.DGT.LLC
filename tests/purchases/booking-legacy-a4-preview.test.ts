import { afterEach, describe, expect, it, vi } from "vitest";
import { openPurchaseA4ReportWindow, type PurchaseReportData } from "@/lib/reports/open-purchase-a4-report-window";

const { openPrint } = vi.hoisted(() => ({ openPrint: vi.fn() }));
vi.mock("@/lib/store/print-store", () => ({ printStore: { openPrint } }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  openPrint.mockReset();
});

describe("wizard Open A4 / PDF Template", () => {
  it("opts only the requested preview into complete pagination without changing the report body", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-03T05:15:00Z"));
    vi.stubGlobal("window", {});
    const purchaseData = {
      purchaseBookingOrderNumber: "PB-SYNTHETIC-1",
      purchaseDate: "2026-12-01",
      bookingDate: "2026-12-01",
      quantity: 100,
      unit: "BOX",
      currency: "PKR",
      form_data: {
        form: { currencyType: "PKR", secondaryCurrency: "AED", operator: "/", paymentType: "Credit" },
        goodsEntries: [{ goodsName: "Synthetic Test Product", qtyNo: 100, qtyName: "BOX", coursePrice: 772, totalAmount: 77200, exchangeRate: 77.2, op: "/" }],
      },
    } as PurchaseReportData;

    openPurchaseA4ReportWindow({ title: "Purchase Booking Order", purchaseData });
    openPurchaseA4ReportWindow({ title: "Purchase Booking Order", purchaseData, paginateInPreview: true });
    const [legacy, paginated] = openPrint.mock.calls.map(([html]) => html as string);

    expect(legacy).not.toContain('data-erp-paginate="true"');
    expect(legacy).not.toContain("html[data-erp-paginate]");
    expect(paginated).toContain('<html lang="en" dir="ltr" data-erp-paginate="true">');
    expect(paginated).toMatch(/html\[data-erp-paginate\] \.sheet\s*\{\s*min-height: 0 !important;\s*height: auto !important;\s*overflow: visible !important;/);
    expect(paginated.slice(paginated.indexOf("<body>"))).toBe(legacy.slice(legacy.indexOf("<body>")));
    expect(paginated).toContain("Synthetic Test Product");
    expect(paginated).toContain("Remaining Balance");
    expect(paginated).toContain("AUTHORIZED BY");
  });
});
