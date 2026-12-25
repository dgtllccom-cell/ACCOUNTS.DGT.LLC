import { describe, expect, it } from "vitest";
import { dmy, loadingRouteOf } from "@/lib/purchases/loading-route";
import { buildLoadingDashboardRow } from "@/lib/purchases/loading-dashboard-model";

describe("loadingRouteOf", () => {
  it("reads the latest loading entry first, then the booking form, and leaves missing values empty", () => {
    const form = { loadingCountry: "China", loadingPort: "Qingdao Port", destinationCountry: "United Arab Emirates", destinationPort: "Jebel Ali Port", arrivalDate: "2027-01-25" };
    expect(loadingRouteOf(form, [])).toEqual({ loadingCountry: "China", loadingPort: "Qingdao Port", loadingDate: "", receivedCountry: "United Arab Emirates", receivedPort: "Jebel Ali Port", receivedDate: "2027-01-25" });
    const recs = [
      { loaded_at: "2026-12-18T08:00:00Z", report_payload: { loadingPort: "Old Port" } },
      { loaded_at: "2026-12-21T08:00:00Z", loading_location: "Tianjin", report_payload: { loadingDate: "2026-12-21" } },
    ];
    const r = loadingRouteOf(form, recs);
    expect(r.loadingPort).toBe("Tianjin");
    expect(r.loadingDate).toBe("2026-12-21");
    expect(loadingRouteOf({}, []).receivedDate).toBe("");
  });

  it("formats ISO dates as dd/mm/yyyy and keeps anything else", () => {
    expect(dmy("2026-12-24")).toBe("24/12/2026");
    expect(dmy("2026-12-24T10:00:00Z")).toBe("24/12/2026");
    expect(dmy("")).toBe("");
    expect(dmy("next week")).toBe("next week");
  });
});

describe("buildLoadingDashboardRow display fields", () => {
  it("adds route, branch and whole-booking weights without changing the amounts", () => {
    const order = {
      id: "1", purchase_order_no: "AE-001-0013", total_goods_original: 1000, order_total: 3675, exchange_rate: 3.675, advance_paid: 200,
      countryName: "United Arab Emirates", branchName: "UAE Main Branch", country_branches: { code: "AE-MAIN" },
      form_data: { form: { loadingCountry: "China", destinationCountry: "United Arab Emirates" }, goodsEntries: [{ qtyNo: 100, grossWeight: 5000, netWeight: 4900, totalAmount: 1000, finalAmount: 3675 }] },
    };
    const recs = [{ id: "r1", purchase_order_no: "AE-001-0013", loading_status: "loaded", loaded_at: "2026-12-18", report_payload: { loadedQuantity: 40, loadingPort: "Qingdao Port" } }];
    const row = buildLoadingDashboardRow(order, recs, 1);
    expect(row.route.loadingCountry).toBe("China");
    expect(row.route.loadingPort).toBe("Qingdao Port");
    expect(row.branchCode).toBe("AE-MAIN");
    expect(row.countryName).toBe("United Arab Emirates");
    expect(row.totalGross).toBe(5000);
    expect(row.totalNet).toBe(4900);
    expect(row.amounts.purchase).toBeCloseTo(400);
    expect(row.amounts.advance).toBeCloseTo(80);
  });
});
