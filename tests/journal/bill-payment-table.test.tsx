// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BillPaymentTable, billPaymentRow } from "@/features/journal/components/bill-payment-table";
import { postedBillIndex, reconcilePostedBill, type PostedBillInput } from "@/lib/journal/posted-payment-summary";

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

it("shows the recovered bill-date USD in the dedicated column only when the server authorizes USD", () => {
  const input: PostedBillInput = {id:booking.id,source:"booking",area:"purchase",billNo:"TEST-BILL",countryId:"ae",country:"UAE",branch:"Dubai",currency:"AED",originalCurrency:"PKR",originalTotal:10000,posted:true,endorsement:false,
    vouchers:[{id:"v1",journalId:"j1",role:"bill",kind:"booking",date:"2026-12-23",postedAt:"2026-12-23T08:00:00Z",currency:"AED",debit:735,credit:735,rate:null,rateId:null,rateEffectiveFrom:null,savedRate:3.675,savedUsd:200,savedSnapshotVerified:true,debitRate:null,creditRate:null,voucherNo:"J1",appliedOriginal:null,paymentAmount:null,paymentCurrency:null,verified:true}]};
  const postedByKey=postedBillIndex([reconcilePostedBill(input,true)]);
  const props={rows:[booking],lang:"en",finalCurrencyOf:()=>"AED",postedByKey,onPay:vi.fn(),onView:vi.fn()};
  const view=render(<BillPaymentTable {...props} showUsd />);
  const row=screen.getByTestId("bill-payment-row");
  expect(row.textContent).toContain("735.00");
  const cell=screen.getByTestId("bill-usd-cell");
  expect(cell.textContent).toContain("200.00");
  expect(cell.textContent).toContain("0.00");
  view.rerender(<BillPaymentTable {...props} showUsd={false} />);
  expect(screen.queryByTestId("bill-usd-cell")).toBeNull();
});

it("does not invent zero when payment or remaining USD is unverified", () => {
  const rows=posted(100);
  const bill=rows.get("booking:1")!;
  bill.paidUsd=null; bill.dueUsd=null;
  render(<BillPaymentTable rows={[booking]} lang="en" finalCurrencyOf={()=>"AED"} postedByKey={rows} showUsd onPay={vi.fn()} onView={vi.fn()} />);
  const cell=screen.getByTestId("bill-usd-cell");
  expect(cell.textContent).toContain("Paid —");
  expect(cell.textContent).toContain("Balance —");
});
