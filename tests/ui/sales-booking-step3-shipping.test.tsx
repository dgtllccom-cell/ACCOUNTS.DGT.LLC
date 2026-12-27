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
  expect(within(screen.getByTestId("sbk-lot-report")).getByText("LOT-TEST")).toBeTruthy();
  expect(within(table).getAllByText("AED 4,591.25").length).toBeGreaterThan(0);
});

it("lists exactly what a booking still owes and lets a complete one through", () => {
  const complete = {
    shippingMode: "By Sea", loadingDate: "2026-12-01", receivedDate: "2026-12-20",
    loadingCountry: "United Arab Emirates", loadingPort: "Jebel Ali Port", receivedCountry: "Pakistan", receivedPort: "Karachi Port",
    destinationBranchName: "Karachi", paymentCondition: "Advance",
    salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.673, operator: "*",
  };
  expect(salesBookingStep3Missing(complete)).toEqual([]);
  // Destination Branch was removed from Step 3; currencies / rate belong to Step 1 only
  expect(salesBookingStep3Missing({ ...complete, destinationBranchName: "", salesCurrency: "", secondaryCurrency: "", exchangeRate: "" })).toEqual([]);
  expect(salesBookingStep3Missing({ ...complete, receivedPort: "" })).toEqual(["sbk.receiving_port"]);
  // loaded by sea, received by road (landlocked): the transit country/port in between is required
  const viaRoad = { ...complete, loadingMode: "By Sea", receivingMode: "By Road", receivedCountry: "Afghanistan", receivedPort: "Torkham" };
  expect(salesBookingStep3Missing(viaRoad)).toEqual(["sbk.transit_stage"]);
  expect(salesBookingStep3Missing({ ...viaRoad, transitStops: [{ mode: "By Sea", countryName: "Pakistan" }] })).toEqual(["sbk.transit_stage"]);
  expect(salesBookingStep3Missing({ ...viaRoad, transitStops: [{ mode: "By Sea", exitMode: "By Road", countryName: "Pakistan" }] })).toEqual([]);
  // Local Sales keep their simple form: no route required
  expect(salesBookingStep3Missing({ ...complete, loadingCountry: "" }, true)).toEqual([]);
});

it("puts Shipping Line first, drops Destination Branch / currency fields, and asks Credit sales only for the date", () => {
  let latest: any = {};
  function Step() {
    const [form, setForm] = React.useState<any>({ paymentCondition: "Advance Payment", advancePercent: 10 });
    latest = form;
    return <SalesBookingStep3 lang="en" form={form} setForm={setForm} goodsEntries={goods} onNext={() => {}} onBack={() => {}} />;
  }
  const { container } = render(<Step />);
  const ids = Array.from(container.querySelectorAll("select, input")).map((el) => el.id).filter(Boolean);
  expect(ids.indexOf("sbk-shipping-line")).toBeLessThan(ids.indexOf("sbk-loading-date"));
  expect(ids.indexOf("sbk-loading-date")).toBeLessThan(ids.indexOf("sbk-receiving-date"));
  expect(screen.queryByTestId("sbk-destination-branch")).toBeNull();
  expect(screen.queryByTestId("sbk-s3-sales-currency")).toBeNull();
  expect(container.querySelector("#sbk-s3-rate")).toBeNull();
  expect(screen.getByTestId("sbk-advance-pct")).toBeTruthy();

  expect(screen.queryByText("Quantity Type")).toBeNull();
  fireEvent.click(screen.getByTestId("sbk-payment-condition"));
  fireEvent.click(screen.getByRole("option", { name: "Credit Terms" }));
  expect(latest.paymentCondition).toBe("Credit Terms");
  expect(latest.advancePercent).toBe("");
  expect(screen.queryByTestId("sbk-advance-pct")).toBeNull();
  expect(screen.getByTestId("sbk-final-date")).toBeTruthy();
  expect(screen.getByText("Credit Payment Date")).toBeTruthy();
});

it("adds a transit leg (e.g. By Road to the port, then By Sea) between loading and receiving", () => {
  let latest: any = {};
  function Step() {
    const [form, setForm] = React.useState<any>({ shippingMode: "By Road", salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.673, operator: "*" });
    latest = form;
    return <SalesBookingStep3 lang="en" form={form} setForm={setForm} goodsEntries={goods} onNext={() => {}} onBack={() => {}} />;
  }
  render(<Step />);
  fireEvent.click(screen.getByTestId("sbk-transit-add"));
  expect(latest.transitStops).toHaveLength(1);
  expect(latest.transitStops[0].mode).toBe("By Sea");
  // one country, then entry and exit port side by side from the start
  expect(screen.getByTestId("sbk-transit-route-0-country")).toBeTruthy();
  expect(screen.getByTestId("sbk-transit-exit-route-0")).toBeTruthy();
  expect(screen.queryByTestId("sbk-transit-exit-route-0-country")).toBeNull();
  expect(latest.hasTransit).toBe(true);
  // a transit leg without its country is reported as missing
  const complete = { shippingMode: "By Road", loadingDate: "2026-12-01", receivedDate: "2026-12-20", loadingCountry: "Afghanistan", loadingBorder: "Torkham",
    receivedCountry: "United Arab Emirates", receivedPort: "Jebel Ali Port", paymentCondition: "Credit Terms" };
  expect(salesBookingStep3Missing({ ...complete, transitStops: [{ mode: "By Sea", countryName: "" }] })).toEqual(["sbk.transit_stage"]);
  expect(salesBookingStep3Missing({ ...complete, transitStops: [{ mode: "By Sea", countryName: "Pakistan" }] })).toEqual(["sbk.transit_stage"]);
  expect(salesBookingStep3Missing({ ...complete, transitStops: [{ mode: "By Sea", exitMode: "By Road", countryName: "Pakistan" }] })).toEqual([]);
  fireEvent.click(screen.getByTestId("sbk-transit-remove-0"));
  expect(latest.transitStops).toHaveLength(0);
  expect(latest.hasTransit).toBe(false);
});
