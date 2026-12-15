import { describe, expect, it } from "vitest";
import { lotRowQuantities } from "@/lib/sales/available-lots";

describe("lot total / sold / balance", () => {
  const lot = { source: "lot" as const, availableQty: 1000, lotQtyPurchased: 1000, lotAvailableQty: 1000, lotHeldQty: 0 };
  it("a draft booking (not reserved yet) is subtracted from the balance", () => {
    expect(lotRowQuantities(lot, 100)).toEqual({ total: 1000, sold: 100, remaining: 900 });
  });
  it("a reserved booking is not subtracted twice", () => {
    expect(lotRowQuantities({ ...lot, availableQty: 900, lotAvailableQty: 900, lotHeldQty: 100 }, 100)).toEqual({ total: 1000, sold: 100, remaining: 900 });
  });
  it("a delivered sale plus a new draft", () => {
    expect(lotRowQuantities({ ...lot, availableQty: 900, lotAvailableQty: 900, lotHeldQty: 0 }, 50)).toEqual({ total: 1000, sold: 150, remaining: 850 });
  });
  it("local / warehouse stock keeps the old rule", () => {
    expect(lotRowQuantities({ source: "local", availableQty: 500 }, 100)).toEqual({ total: 500, sold: 100, remaining: 400 });
  });
});
