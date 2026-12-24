// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BillPaymentTable, billPaymentRow } from "@/features/journal/components/bill-payment-table";

vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
beforeEach(() => { vi.stubGlobal("React", React); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

// order_total is in AED; the bill itself is in PKR and divides by its rate
const booking = { id: "1", purchase_order_no: "AE-001-0007", currency_code: "PKR", exchange_rate: 78.5, order_total: 135000, advance_paid: 0, remaining_paid: 0, credit_amount: 785000, remaining_due: 9812500, loading_quantities: [400, 300], received_loading_count: 0,
  form_data: { form: { paymentType: "Credit", operator: "/", salesAccountName: "Ajmomat" }, goodsEntries: [{ goodsName: "Black Matpe", brand: "DGT", size: "000", origin: "Afghanistan", qtyNo: 1080, qtyName: "Bags", grossWeight: 54270, netWeight: 54000, totalAmount: 10597500 }] } };
const local = { id: "2", order_type: "local_purchase", purchase_order_no: "LP-1", currency_code: "AED", order_total: 500, credit_amount: 500, remaining_due: 500, payment_mode: "credit", form_data: {} };

it("shows amount, paid and balance in both currencies, weights, loadings and where the bill is", () => {
  const onPay = vi.fn(), onFullBill = vi.fn();
  render(<BillPaymentTable rows={[booking]} lang="en" markedBill="AE-001-0007" finalCurrencyOf={() => "AED"} onPay={onPay} onView={vi.fn()} onFullBill={onFullBill} />);
  const row = screen.getByTestId("bill-payment-row");
  for (const x of ["10,597,500.00", "135,000.00", "785,000.00", "10,000.00", "9,812,500.00", "125,000.00", "54,270", "54,000", "1: 400", "2: 300", "700 / 1,080"]) expect(row.textContent).toContain(x);
  expect(screen.getByTestId("bill-place").getAttribute("data-place")).toBe("part_loaded");
  expect(row.hasAttribute("data-marked-bill")).toBe(true);
  fireEvent.click(screen.getByTestId("pay-now"));
  expect(onPay).toHaveBeenCalledWith(booking);
  fireEvent.click(screen.getByTestId("journal-row-menu"));
  fireEvent.click(screen.getByTestId("journal-menu-full-bill"));
  expect(onFullBill).toHaveBeenCalledWith(booking);
});

it("a credit local purchase is unpaid, not paid by its own credit", () => {
  const x = billPaymentRow(local, "AED");
  expect([x.money.paid, x.money.remaining, x.final(1), x.place]).toEqual([0, 500, null, null]);
});

const posted = (totalUsd: number | null) => new Map<string, any>([["booking:1", { id: "1", source: "booking", area: "purchase", billNo: "AE-001-0007", currency: "AED", originalCurrency: "PKR", originalTotal: 10597500, total: 135000, paid: 25000, due: 110000, totalUsd, paidUsd: totalUsd === null ? null : 6802.7211, dueUsd: totalUsd === null ? null : 29931.7006, vouchers: [], payments: [], issues: [], posted: true, endorsement: false, countryId: "ae", country: "UAE", branch: "Dubai", postingDate: null, postedAt: null, voucherNo: null, rate: 3.675 }]]);

it("adds a USD column (total, paid, balance) only when the register allows USD", () => {
  const { unmount } = render(<BillPaymentTable rows={[booking]} lang="en" finalCurrencyOf={() => "AED"} postedByKey={posted(36734.6939)} showUsd onPay={vi.fn()} onView={vi.fn()} />);
  const cell = screen.getByTestId("bill-usd-cell").textContent || "";
  for (const x of ["36,734.69", "6,802.72", "29,931.70"]) expect(cell).toContain(x);
  unmount();
  render(<BillPaymentTable rows={[booking]} lang="en" finalCurrencyOf={() => "AED"} postedByKey={posted(36734.6939)} onPay={vi.fn()} onView={vi.fn()} />);
  expect(screen.queryByTestId("bill-usd-cell")).toBeNull();
});

it("shows a dash, not an invented number, when the dated rate is missing", () => {
  render(<BillPaymentTable rows={[booking]} lang="en" finalCurrencyOf={() => "AED"} postedByKey={posted(null)} showUsd onPay={vi.fn()} onView={vi.fn()} />);
  expect(screen.getByTestId("bill-usd-cell").textContent).toBe("—");
});
