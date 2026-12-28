// @vitest-environment node
import { describe, expect, it } from "vitest";
import { normaliseMode, shipmentSortKey } from "@/lib/dashboard/shipping-line-data";
import { DASHBOARD_CATALOGUE } from "@/lib/dashboard/layout";
import fs from "node:fs";

describe("Shipping Line dashboard data", () => {
  it("normalises every stored transport mode spelling", () => {
    expect(normaliseMode("by_sea")).toBe("sea");
    expect(normaliseMode("By Road")).toBe("road");
    expect(normaliseMode("Loading by Truck")).toBe("road");
    expect(normaliseMode("by_rail")).toBe("rail");
    expect(normaliseMode("by_air")).toBe("air");
    expect(normaliseMode("Local Market")).toBe("other");
    expect(normaliseMode(null)).toBe("other");
  });
  it("lists delayed first, then the soonest ETA, then arrived", () => {
    const rows = [
      { state: "arrived" as const, late: false, eta: null },
      { state: "in_transit" as const, late: false, eta: "2026-12-31" },
      { state: "customs" as const, late: true, eta: "2026-12-01" },
      { state: "at_port" as const, late: false, eta: null }
    ];
    const sorted = [...rows].sort((a, b) => shipmentSortKey(a).localeCompare(shipmentSortKey(b)));
    expect(sorted.map((r) => r.state)).toEqual(["customs", "in_transit", "at_port", "arrived"]);
  });
  it("the view draws every block of the Shipping Line catalogue", () => {
    const src = fs.readFileSync("features/dashboard/components/shipping-line-dashboard-view.tsx", "utf8");
    for (const w of DASHBOARD_CATALOGUE.shipping_line) expect(src, w.id).toMatch(new RegExp(`\\n    ${w.id}: \\(size\\)`));
  });
});
