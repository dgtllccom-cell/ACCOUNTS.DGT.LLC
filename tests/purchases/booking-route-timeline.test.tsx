import React from "react";
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { buildPurchaseBookingReport } from "@/lib/purchases/booking-report";
import { BookingRouteTimeline } from "@/features/purchases/components/purchase-booking-route-timeline";

(globalThis as any).React = React;

const report = (extra: Record<string, unknown>) => buildPurchaseBookingReport({
  id: "o1", purchase_order_no: "AE-001-0007", form_data: { form: {
    loadingCountry: "Afghanistan", loadingPort: "Nimroz Border", loadingDate: "2026-12-16",
    receivedCountry: "United Arab Emirates", receivedPort: "Jebel Ali", receivedDate: "2026-12-31",
    transitCountry: "Iran", transitPort: "Milak Border", transitDate: "2026-12-20", ...extra,
  }, goodsEntries: [] },
} as any);

describe("booking route: loading, transit, receiving", () => {
  it("shows the three stages in travel order with country, border and date", () => {
    const view = render(<BookingRouteTimeline data={report({ hasTransit: "yes" })} lang="en" />);
    const stages = [...view.container.querySelectorAll('[data-testid^="route-"]')].map((n) => n.getAttribute("data-testid"));
    expect(stages).toEqual(["route-loading", "route-transit", "route-receiving"]);
    expect(view.getByTestId("route-transit").textContent).toContain("Iran");
    expect(view.getByTestId("route-transit").textContent).toContain("Milak Border");
    expect(view.getByTestId("route-transit").textContent).toContain("2026-12-20");
  });

  it("leaves transit out when the bill has none", () => {
    const view = render(<BookingRouteTimeline data={report({ hasTransit: "no" })} lang="en" />);
    expect(view.queryByTestId("route-transit")).toBeNull();
  });
});
