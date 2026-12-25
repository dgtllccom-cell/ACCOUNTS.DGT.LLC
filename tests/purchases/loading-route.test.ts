import { describe, expect, it } from "vitest";
import { dmy, loadingRouteOf } from "@/lib/purchases/loading-route";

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

