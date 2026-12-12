import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpenFullBillModal } from "@/components/invoices/open-full-bill-modal";
import { PurchaseBookingGlobalRegisterView } from "@/features/purchases/components/purchase-booking-global-register-view";
import { buildPurchaseBookingBillAmounts } from "@/lib/purchases/booking-report";

const query = new URLSearchParams();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => query }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/features/purchases/components/purchase-order-wizard.jsx", () => ({ PurchaseOrderWizard: () => null }));
const line = { goodsName: "Synthetic full bill goods", qtyNo: 10, coursePrice: 7720, totalAmount: 77200, exchangeRate: 77.2, op: "/" };
const form = { purchaseContractNo: "QA-ONLY", currencyType: "PKR", secondaryCurrency: "AED - UAE Dirham", exchangeRate: 77.2, operator: "/" };
const order = {
  id: "synthetic-fx-order", purchase_order_no: "PB-QA-FX", purchaseBookingOrderNumber: "PB-QA-FX",
  currency: "PKR", finalCurrency: "AED", countryName: "United Arab Emirates",
  exchange_rate: 77.2, purchaseAmount: 77200, totalPurchaseAmount: 77200,
  form_data: { form, goodsEntries: [line] },
};

const noPayments: unknown[] = [];
const textOf = (el: HTMLElement | null | undefined) => el?.textContent?.trim();
function goodsTable() {
  const row = screen.getAllByRole("cell", { name: line.goodsName }).at(-1)!.closest("tr")!;
  return row.closest("table")!;
}
const lastTwo = (table: HTMLTableElement, selector: string) => Array.from(table.querySelectorAll(selector)).slice(-2).map((el) => el.textContent?.trim());

describe("Purchase Booking register View Full Bill", () => {
  const read = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") throw new Error("This test denies writes");
    return new Response(JSON.stringify({ ok: true, data: String(url).includes("booking-journal-report")
      ? { reports: [order] } : String(url).includes("/payments") ? { payments: noPayments } : null }));
  });
  beforeEach(() => { vi.stubGlobal("fetch", read); vi.stubGlobal("React", React); read.mockClear(); });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("opens the actual register row action and shows the correct source and converted contract amounts", async () => {
    render(<PurchaseBookingGlobalRegisterView session={{ permissions: ["purchase:read"] }} lang="en" />);
    fireEvent.click(await screen.findByRole("button", { name: "Actions PB-QA-FX" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "View Full Bill" })); });
    const table = goodsTable();
    expect(lastTwo(table, "thead th").map((x) => x?.toUpperCase())).toEqual(["TOTAL (PKR)", "FINAL AMOUNT (AED)"]);
    expect(lastTwo(table, "tbody td")).toEqual(["77,200.00", "1,000.00"]);
    expect(lastTwo(table, "tfoot td")).toEqual(["77,200.00", "1,000.00"]);
    expect(textOf(screen.getByText(/Final Converted/).parentElement)).toContain("1,000.00 AED");
    expect(screen.getAllByText("÷ 77.2").length).toBeGreaterThan(0);
    // The separate Debit Entries table was a duplicate of the bill amount; the Bill Summary card shows it once.
    const billTotal = screen.getByText(/TOTAL PURCHASE \(BILL AMOUNT\)/i).parentElement;
    expect(textOf(billTotal)).toContain("77,200.00 PKR");
    expect(textOf(billTotal)).toContain("1,000.00 AED");
    expect(screen.getByRole("button", { name: "Print Full Bill Invoice (PDF)" })).toBeTruthy();
    expect(read.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
  });

  it("shows a dash for missing conversions, never the original number under the final currency", async () => {
    const missing = { ...order, exchange_rate: 1, finalAmount: 0,
      form_data: { form: { ...form, exchangeRate: undefined, operator: undefined },
        goodsEntries: [{ ...line, exchangeRate: undefined, op: undefined }] } };
    await act(async () => { render(<OpenFullBillModal isOpen onClose={vi.fn()} order={missing} payments={noPayments} purchaseBooking lang="en" />); });
    expect(lastTwo(goodsTable(), "tbody td")).toEqual(["77,200.00", "—"]);
    expect(lastTwo(goodsTable(), "tfoot td")).toEqual(["77,200.00", "—"]);
    expect(textOf(screen.getByText(/Final Converted/).parentElement)).toContain("—");
  });

  it("does not switch the default modal's other callers or change its settlement values", async () => {
    const payments = [{ amount: 400, currency_code: "PKR", reference_no: "QA-PAY-1" }];
    const { rerender } = render(<OpenFullBillModal isOpen onClose={vi.fn()} order={order} payments={payments} lang="en" />);
    expect(lastTwo(goodsTable(), "tbody td")).toEqual(["77,200.00", "77,200.00"]);
    expect(lastTwo(goodsTable(), "thead th").at(-1)?.toUpperCase()).toBe("FINAL AMOUNT (PKR)");
    await act(async () => {}); // Wait for the mocked payment read before comparing displays.
    const settlement = screen.getByText(/Local Balance/).parentElement;
    const before = textOf(settlement);
    await act(async () => { rerender(<OpenFullBillModal isOpen onClose={vi.fn()} order={order} payments={payments} purchaseBooking lang="en" />); });
    expect(textOf(screen.getByText(/Local Balance/).parentElement)).toBe(before);
    expect(lastTwo(goodsTable(), "tbody td")).toEqual(["77,200.00", "1,000.00"]);
  });
});

describe("saved Purchase Booking amounts", () => {
  it("respects a saved line final including zero and does not treat it as original", () => {
    const result = buildPurchaseBookingBillAmounts({ ...order, form_data: { form, goodsEntries: [
      { ...line, finalAmount: "0" }, { ...line, finalAmount: 1001 },
    ] } });
    expect(result.lines.map((row) => [row.amount, row.finalAmount])).toEqual([[77200, 0], [77200, 1001]]);
    expect(result.finalAmount).toBe(1001);
  });

  it("does not total only the resolvable lines or relabel a missing rate as × 1", () => {
    const result = buildPurchaseBookingBillAmounts({ ...order, finalAmount: 1000, form_data: { form,
      goodsEntries: [line, { ...line, exchangeRate: 0, op: "unknown" }] } });
    expect(result.lines.map((row) => row.finalAmount)).toEqual([1000, null]);
    expect(result.finalAmount).toBeNull();
    expect(result.rateLabel).toBe("");
  });

  it("does not guess a weight-priced original amount or invent a missing target currency", () => {
    const result = buildPurchaseBookingBillAmounts({ currency: "PKR", form_data: {
      goodsEntries: [{ qtyNo: 3, priceType: "P/KGs", coursePrice: 100, exchangeRate: 77, op: "/", finalAmount: 10 }],
    } });
    expect([result.lines[0].amount, result.lines[0].finalAmount, result.finalAmount]).toEqual([null, null, null]);
  });

  it("multiplies an explicit positive rate and keeps unconverted same-currency totals", () => {
    const result = buildPurchaseBookingBillAmounts({ ...order, currency: "USD", form_data: {
      form: { ...form, currencyType: "USD", exchangeRate: 3.67, operator: "*" },
      goodsEntries: [{ ...line, totalAmount: 100, op: undefined, exchangeRate: undefined }],
    } });
    expect([result.currency, result.baseCurrency, result.finalAmount, result.rateLabel]).toEqual(["USD", "AED", 367, "× 3.67"]);
    const same = buildPurchaseBookingBillAmounts({ currency: "AED", finalCurrency: "AED", form_data: {
      goodsEntries: [{ totalAmount: 110 }],
    } });
    expect(same.finalAmount).toBe(110);
    expect(same.rateLabel).toBe("");
  });
});
