import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openPurchaseA4ReportWindow, type PurchaseReportData } from "@/lib/reports/open-purchase-a4-report-window";

const { openPrint } = vi.hoisted(() => ({ openPrint: vi.fn() }));
vi.mock("@/lib/store/print-store", () => ({ printStore: { openPrint } }));

const fixture = (formPatch: Record<string, unknown> = {}, dataPatch: Partial<PurchaseReportData> = {}) => ({
  purchaseBookingOrderNumber: "PB-SYNTHETIC-1",
  purchaseDate: "2026-12-01",
  bookingDate: "2026-12-01",
  quantity: 100,
  totalPurchaseAmount: 77200,
  unit: "BOX",
  currency: "PKR",
  status: "Draft",
  paymentStatus: "Pending",
  form_data: {
    form: { currencyType: "PKR", secondaryCurrency: "AED", operator: "/", paymentType: "Credit", exchangeRate: 77.2, ...formPatch },
    goodsEntries: [{ goodsName: "Synthetic Test Product", qtyNo: 100, qtyName: "BOX", coursePrice: 772, totalAmount: 77200, exchangeRate: 77.2, op: "/" }],
  },
  ...dataPatch,
}) as PurchaseReportData;

function render(data: PurchaseReportData, paginateInPreview?: boolean, sourceBased = true) {
  openPurchaseA4ReportWindow({
    title: "Purchase Booking Order",
    purchaseData: data,
    paginateInPreview,
    presentation: sourceBased ? "purchase-booking-wizard" : undefined,
  });
  return openPrint.mock.lastCall?.[0] as string;
}

const value = (html: string, label: string) => {
  const start = html.indexOf(`<span>${label}:</span>`);
  return start < 0 ? undefined : html.slice(start).match(/<strong[^>]*>([^<]*)<\/strong>/)?.[1];
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-03T05:15:00Z"));
  vi.stubGlobal("window", {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  openPrint.mockReset();
});

describe("wizard Open A4 / PDF Template", () => {
  it("paginates only the requested layout and preserves the corrected report body", () => {
    const data = fixture({ advancePercent: 0 });
    const unpaginated = render(data);
    const paginated = render(data, true);
    const otherCaller = render(data, false, false);
    expect(unpaginated).not.toContain('data-erp-paginate="true"');
    expect(otherCaller).not.toContain("html[data-erp-paginate]");
    expect(otherCaller).not.toContain("Scheduled Advance Amount");
    expect(paginated).toContain('<html lang="en" dir="ltr" data-erp-paginate="true">');
    expect(paginated).toMatch(/html\[data-erp-paginate\] \.sheet\s*\{\s*min-height: 0 !important;\s*height: auto !important;\s*overflow: visible !important;/);
    expect(paginated.slice(paginated.indexOf("<body>"))).toBe(unpaginated.slice(unpaginated.indexOf("<body>")));
    expect(paginated).toContain("Synthetic Test Product");
    expect(paginated).toContain("AUTHORIZED BY");
  });

  it("preserves explicit zero advance and the full Credit balance across the saved currencies", () => {
    const html = render(fixture({ advancePercent: 0 }));
    expect(value(html, "Payment Condition / Type")).toBe("Credit");
    expect(value(html, "Exchange Rate")).toBe("77.2");
    expect(value(html, "Total Invoice Amount (PKR)")).toBe("77,200.00");
    expect(value(html, "Total Invoice Amount (AED)")).toBe("1,000.00");
    expect(value(html, "Scheduled Advance % / Ratio")).toBe("0%");
    expect(value(html, "Scheduled Advance Amount")).toBe("0.00 PKR / 0.00 AED");
    expect(value(html, "Scheduled Remaining Balance")).toBe("77,200.00 PKR / 1,000.00 AED");
    expect(html).not.toContain("900.00 AED");
  });

  it.each([undefined, null, "", "  ", "-1", "101", "not a number"])("does not infer advance, remainder, or payment condition for %s", (advancePercent) => {
    const html = render(fixture({ advancePercent, paymentType: undefined }));
    expect(value(html, "Payment Condition / Type")).toBe("—");
    expect(value(html, "Scheduled Advance % / Ratio")).toBe("—");
    expect(value(html, "Scheduled Advance Amount")).toBe("—");
    expect(value(html, "Scheduled Remaining Balance")).toBe("—");
  });

  it("shows the saved nonzero advance as scheduled, not as a paid or posted receipt", () => {
    const html = render(fixture({ advancePercent: "25", advancePaymentDate: "2026-12-15", paymentDate: "2026-12-30" }));
    expect(value(html, "Scheduled Advance % / Ratio")).toBe("25%");
    expect(value(html, "Scheduled Advance Amount")).toBe("19,300.00 PKR / 250.00 AED");
    expect(value(html, "Scheduled Remaining Balance")).toBe("57,900.00 PKR / 750.00 AED");
    expect(value(html, "Scheduled Advance Payment Date")).toBe("15 Dec 2026");
    expect(html).not.toContain("Traceable Payment History");
    expect(html).not.toContain("Paid (Local)");
  });

  it.each(["Draft", "Posted"])("uses real source metadata or a dash and does not claim posting verification even when status is %s", (status) => {
    const details = { status, audit: { userName: "Synthetic Clerk", userId: "SYN-U1", branchCode: "SYN-B1" }, purchaseAccountNumber: "ACT-DR", salesAccountNumber: "ACT-CR" };
    const html = render(fixture({ advancePercent: 0 }, details));
    for (const stored of [`Booking Status: ${status}`, "Synthetic Clerk", "SYN-U1", "SYN-B1", "ACT-DR", "ACT-CR"]) expect(html).toContain(stored);
    const blank = render(fixture({ paymentType: undefined }, { status: "", audit: { userName: "", userId: "", branchCode: "" } }));
    for (const pdf of [html, blank]) {
      for (const claim of ["postings have been validated", "VERIFIED", "USR-1001", "QTA-01", "SUPER ADMIN", "Admin User", "ERP Registrar", "AE-AC-0001", "SA-2001", "General Ledger Double-Entry Posting"]) {
        expect(pdf).not.toContain(claim);
      }
      expect(pdf).toContain('<div class="sign-line">—</div>');
    }
    expect(blank).toContain("Booking Status: —");
    expect(blank).toContain("User ID:</span><span>—</span>");
    expect(blank).toContain("Branch Code:</span><span>—</span>");
  });
});
