import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { printStore } from "@/lib/store/print-store";
// @ts-expect-error JSX view module
import { SalesBookingStep5, salesBookingTransferReadiness } from "@/features/sales/components/sales-booking-step5.jsx";

const fetched: string[] = [];
const posting = {
  posted: true, salesOrderNo: "SB-42",
  roznamcha: { id: "rz-1", voucherNo: "VR-42", status: "posted", entryDate: "2026-12-02", userName: "QA User", debitSerial: "DR-42", creditSerial: "CR-42" },
  voucherLines: [
    { side: "debit", serial: "DR-42", accountCode: "CUS-1", accountName: "Customer DR", narration: "Sales SB-42", debit: 4591.25, credit: 0, currency: "AED" },
    { side: "credit", serial: "CR-42", accountCode: "SAL-1", accountName: "Sales CR", narration: "Sales SB-42", debit: 0, credit: 4591.25, currency: "AED" },
  ],
};

beforeEach(() => {
  fetched.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    fetched.push(String(url));
    const data = String(url).includes("/posting-history") ? posting : { account: null, company: null };
    return { ok: true, status: 200, json: async () => ({ ok: true, data }) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); printStore.closePrint(); });

const readyForm = {
  salesOrderNo: "SB-42", customerAccountNo: "CUS-1", customerAccountName: "Customer DR", salesAccountNo: "SAL-1", salesAccountName: "Sales CR",
  salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.673, operator: "*", paymentType: "Credit",
  shippingMode: "By Sea", loadingDate: "2026-12-01", receivedDate: "2026-12-20", loadingCountry: "United Arab Emirates", loadingPort: "Jebel Ali Port",
  receivedCountry: "Pakistan", receivedPort: "Karachi Port", destinationBranchName: "Karachi", paymentCondition: "Advance", paymentQtyType: "Full",
};
const goods = [{ goodsName: "Walnut", lotNo: "LOT-1", qtyNo: 100, totalAmount: 1250, finalAmount: 4591.25, salesCurrency: "USD", secondaryCurrency: "AED" }];

it("only lets items be confirmed when the saved data is ready", () => {
  const notReady = salesBookingTransferReadiness({ ...readyForm, customerAccountNo: "" }, [], [1, 2, 3]);
  expect(notReady).toEqual({ accounts: false, goods: false, currency: true, shipping: true, reports: false });
  expect(salesBookingTransferReadiness(readyForm, goods, [1, 2, 3, 4])).toEqual({ accounts: true, goods: true, currency: true, shipping: true, reports: true });

  render(<SalesBookingStep5 lang="en" form={{ ...readyForm, customerAccountNo: "" }} goodsEntries={[]} savedSteps={[1, 2, 3]} onConfirmTransfer={vi.fn()} />);
  expect((screen.getByTestId("sbk-check-accounts") as HTMLInputElement).disabled).toBe(true);
  expect((screen.getByTestId("sbk-check-goods") as HTMLInputElement).disabled).toBe(true);
  expect((screen.getByTestId("sbk-transfer") as HTMLButtonElement).disabled).toBe(true);
  expect((screen.getByTestId("sbk-confirm-transfer") as HTMLButtonElement).disabled).toBe(true);
});

it("transfers once after every check is confirmed, then shows the real DR/CR rows and blocks a second transfer", async () => {
  const transfer = vi.fn().mockResolvedValue(undefined);
  const props = { lang: "en", form: readyForm, goodsEntries: goods, savedSteps: [1, 2, 3, 4], savedOrderId: "order-42", onConfirmTransfer: transfer };
  const { rerender } = render(<SalesBookingStep5 {...props} />);

  // before transfer: nothing is invented — serials empty, no posting-history read
  expect((screen.getByTestId("sbk-dr-serial") as HTMLInputElement).value).toBe("");
  expect(fetched.some((u) => u.includes("posting-history"))).toBe(false);

  for (const key of ["accounts", "goods", "currency", "shipping"]) fireEvent.click(screen.getByTestId(`sbk-check-${key}`));
  expect((screen.getByTestId("sbk-confirm-transfer") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByTestId("sbk-check-reports"));
  expect((screen.getByTestId("sbk-confirm-transfer") as HTMLButtonElement).disabled).toBe(false);

  fireEvent.click(screen.getByTestId("sbk-confirm-transfer"));
  await waitFor(() => expect(transfer).toHaveBeenCalledTimes(1));

  rerender(<SalesBookingStep5 {...props} isTransferred />);
  for (const id of ["sbk-transfer", "sbk-confirm-transfer", "sbk-approve-transfer"]) {
    const button = screen.getByTestId(id) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
  }
  expect(transfer).toHaveBeenCalledTimes(1);

  await waitFor(() => expect((screen.getByTestId("sbk-dr-serial") as HTMLInputElement).value).toBe("DR-42"));
  expect((screen.getByTestId("sbk-cr-serial") as HTMLInputElement).value).toBe("CR-42");
  expect(fetched.some((u) => u.includes("/api/erp/sales/orders/order-42/posting-history"))).toBe(true);
  const rows = screen.getAllByTestId("sbk-roznamcha-row");
  expect(rows.map((r) => r.getAttribute("data-side"))).toEqual(["debit", "credit"]);
  expect(within(rows[0]).getByText("Customer DR")).toBeTruthy();
  expect(within(rows[1]).getByText("Sales CR")).toBeTruthy();
});

it("sends back or requests changes without posting", () => {
  const transfer = vi.fn();
  const sendBack = vi.fn();
  const changes = vi.fn();
  render(<SalesBookingStep5 lang="en" form={readyForm} goodsEntries={goods} savedSteps={[1, 2, 3, 4]}
    onConfirmTransfer={transfer} onSendBack={sendBack} onRequestChanges={changes} />);
  fireEvent.click(screen.getByTestId("sbk-send-back"));
  fireEvent.click(screen.getByTestId("sbk-request-changes"));
  expect(sendBack).toHaveBeenCalledTimes(1);
  expect(changes).toHaveBeenCalledTimes(1);
  expect(transfer).not.toHaveBeenCalled();
});

it("opens a read-only two-page Sales Booking preview with its document actions", () => {
  const post = vi.fn();
  render(<SalesBookingStep5 lang="en" form={{ salesOrderNo: "SB-42", branchCompanyName: "QA Trading" }}
    onConfirmTransfer={post} useTransferReport />);
  fireEvent.click(screen.getByTestId("sbk-view"));
  const view = within(screen.getByRole("dialog", { name: "Sales Booking – View / PDF Preview" }));
  expect(view.getByRole("heading", { name: "Sales Contract / Booking Report" })).toBeTruthy();
  expect(view.getByRole("heading", { name: "Contract Report & Annexure" })).toBeTruthy();
  for (const action of ["Print", "Download PDF"]) expect(view.getByRole("button", { name: action })).toBeTruthy();
  expect(post).not.toHaveBeenCalled();
});
