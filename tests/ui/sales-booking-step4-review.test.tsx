import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
// @ts-expect-error JSX view module
import { SalesBookingStep4 } from "@/features/sales/components/sales-booking-step4.jsx";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, data: { account: null, company: null } }) })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("reviews lot amounts in their currencies and saves the per-card reports through the booking draft", () => {
  const saveDraft = vi.fn();
  const onPrint = vi.fn();
  function Review() {
    const [form, setForm] = React.useState<any>({
      salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.673, operator: "*", advancePercent: 10,
      loadingPort: "Test loading port", receivedPort: "Test receiving port", salesOrderNo: "SB-TEST",
      customerAccountNo: "CUS-T", customerAccountName: "Test customer", salesAccountNo: "SAL-T", salesAccountName: "Test sales account",
    });
    return <SalesBookingStep4 lang="en" form={form} setForm={setForm} onSaveDraft={() => saveDraft(form)} onPrint={onPrint} onDownloadPdf={onPrint}
      savedSteps={[1, 2, 3]}
      goodsEntries={[{ goodsName: "Test item", lotNo: "TEST-LOT", origin: "UAE", totalAmount: 1250,
        finalAmount: 4591.25, salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.673 }]} />;
  }
  render(<Review />);

  expect(within(screen.getByTestId("sbk-card-bill")).getByText("SB-TEST")).toBeTruthy();
  expect(within(screen.getByTestId("sbk-card-customer")).getByText("Test customer")).toBeTruthy();
  expect(within(screen.getByTestId("sbk-card-sales")).getByText("Test sales account")).toBeTruthy();

  const table = within(screen.getByTestId("sbk-goods-table")).getByRole("table");
  expect(within(table).getByText("TEST-LOT")).toBeTruthy();
  expect(within(table).getAllByText("AED 4,591.25").length).toBeGreaterThan(0);
  expect(screen.getByText("Test receiving port")).toBeTruthy();
  expect(screen.getByText("10% / USD 125.00")).toBeTruthy();
  expect(document.getElementById("sales-booking-voucher-root")?.contains(table)).toBe(true);

  for (const title of ["Loading Report", "Payment Report", "Goods Report"]) {
    const field = screen.getByLabelText(title);
    fireEvent.change(field, { target: { value: title + " example" } });
    const box = field.parentElement!.parentElement!;
    fireEvent.click(within(box).getByRole("button", { name: "Open" }));
    const opened = screen.getByTestId("report-window-input") as HTMLTextAreaElement;
    expect(opened.value).toBe(title + " example");
    fireEvent.change(opened, { target: { value: title + " example" } });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
  }
  fireEvent.change(screen.getByLabelText("Notify Party Report"), { target: { value: "Notify Party Report example" } });
  fireEvent.click(screen.getAllByRole("button", { name: "Save Draft" })[0]);
  expect(saveDraft).toHaveBeenCalledWith(expect.objectContaining({
    loadingReport: "Loading Report example", paymentReport: "Payment Report example",
    orderReportRemarks: "Goods Report example", notifyPartyReport: "Notify Party Report example",
  }));

  const finalReport = screen.getByTestId("sbk-final-booking-report");
  fireEvent.click(within(finalReport).getByRole("button", { name: "Print" }));
  expect(onPrint).toHaveBeenCalled();
});
