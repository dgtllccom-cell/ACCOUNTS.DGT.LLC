import { describe, expect, it } from "vitest";
import { duePart, routeOf, totalsByCurrency } from "@/lib/crm/crm-board-model";

describe("CRM board model", () => {
  it("names the payment a bill is waiting for", () => {
    expect([duePart({ category: "advance" }), duePart({ category: "endorsement" }), duePart({ category: "final" }), duePart({ category: "remaining" }), duePart({ category: "credit" })]).toEqual(["advance", "advance", "remaining", "remaining", "credit"]);
  });
  it("follows advance, then remaining; credit stands alone", () => {
    expect(routeOf({ category: "advance", isFullyPaid: false, amountPaid: 0 }).map((x) => x.state)).toEqual(["now", "next"]);
    expect(routeOf({ category: "remaining", isFullyPaid: false, amountPaid: 50 }).map((x) => x.state)).toEqual(["done", "now"]);
    expect(routeOf({ category: "remaining", isFullyPaid: false, amountPaid: 0 }).map((x) => x.key)).toEqual(["remaining"]);
    expect(routeOf({ category: "credit", isFullyPaid: false, amountPaid: 0 })).toEqual([{ key: "credit", state: "now" }]);
  });
  it("never adds two currencies together", () => {
    expect(totalsByCurrency([{ currency: "AED", outstandingBalance: 10.1 }, { currency: "USD", outstandingBalance: 5 }, { currency: "AED", outstandingBalance: 0.2 }])).toEqual([{ currency: "AED", amount: 10.3 }, { currency: "USD", amount: 5 }]);
  });
});
