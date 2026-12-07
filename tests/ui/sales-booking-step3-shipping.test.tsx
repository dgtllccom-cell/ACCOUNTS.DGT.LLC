import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
// @ts-expect-error JSX view module
import { SalesBookingStep3, salesBookingStep3Missing } from "@/features/sales/components/sales-booking-step3.jsx";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, data: {}, cityBranches: [] }) })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const goods = [{ goodsName: "Test goods", lotNo: "LOT-TEST", totalAmount: 1250,
  finalAmount: 4591.25, salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.673 }];

it("keeps existing shipping references, links advance % and amount, and blocks Next until the required fields are filled", () => {
  const onNext = vi.fn();
  let latest: any = {};
  function Step() {
    const [form, setForm] = React.useState<any>({ billOfLadingNo: "BL-OLD", vesselName: "Test Vessel",
      salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.673, operator: "*" });
    latest = form;
    return <SalesBookingStep3 lang="en" form={form} setForm={setForm} goodsEntries={goods} onNext={onNext} onBack={() => {}} />;
  }
  render(<Step />);

  // no fake defaults (no pre-picked country / port / advance)
  expect(latest.loadingCountry).toBeUndefined();
  expect(latest.advancePercent).toBeUndefined();

  fireEvent.change(screen.getByTestId("sbk-advance-pct"), { target: { value: "10" } });
  expect(latest.advancePercent).toBe(10);
  expect(latest.advanceAmount).toBe(125);
  fireEvent.change(screen.getByTestId("sbk-advance-amount"), { target: { value: "250" } });
  expect(latest.advancePercent).toBe(20);
  // untouched references survive the edits
  expect(latest).toMatchObject({ billOfLadingNo: "BL-OLD", vesselName: "Test Vessel" });

  fireEvent.click(screen.getByTestId("sbk-next"));
  expect(onNext).not.toHaveBeenCalled();
  expect(screen.getByTestId("sbk-step3-missing").textContent).toMatch(/Ship Type/);

  const table = within(screen.getByTestId("sbk-goods-table")).getByRole("table");
  expect(within(table).getByText("LOT-TEST")).toBeTruthy();
  expect(within(table).getAllByText("AED 4,591.25").length).toBeGreaterThan(0);
});

it("lists exactly what a booking still owes and lets a complete one through", () => {
  const complete = {
    shippingMode: "By Sea", loadingDate: "2026-12-01", receivedDate: "2026-12-20",
    loadingCountry: "United Arab Emirates", loadingPort: "Jebel Ali Port", receivedCountry: "Pakistan", receivedPort: "Karachi Port",
    destinationBranchName: "Karachi", paymentCondition: "Advance", paymentQtyType: "Full",
    salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.673, operator: "*",
  };
  expect(salesBookingStep3Missing(complete)).toEqual([]);
  expect(salesBookingStep3Missing({ ...complete, destinationBranchName: "" })).toEqual(["sbk.destination_branch"]);
  // Local Sales keep their simple form: no route / destination branch required
  expect(salesBookingStep3Missing({ ...complete, loadingCountry: "", destinationBranchName: "" }, true)).toEqual([]);
});
