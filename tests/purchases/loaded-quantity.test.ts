import { describe, expect, it } from "vitest";
import { editedLoadedColumn, originalLoadedQuantity } from "@/lib/purchases/loaded-quantity";

describe("what a loading really carried", () => {
  it("reads the written quantity when the numeric column arrives as the text 0.0000", () => {
    expect(originalLoadedQuantity({ loaded_quantity: "0.0000", report_payload: { loadedQuantity: 2500 } })).toBe(2500);
    expect(originalLoadedQuantity({ loaded_quantity: "0.0000", report_payload: JSON.stringify({ loadingQuantity: "40" }) })).toBe(40);
    expect(originalLoadedQuantity({ loaded_quantity: "0.0000", report_payload: {} })).toBe(0);
  });
  it("keeps what was loaded after part of it is sold", () => {
    expect(originalLoadedQuantity({ loaded_quantity: "500.0000", report_payload: { loadedQuantity: 2500 } })).toBe(2500);
  });
  it("saves a new quantity without giving back what was sold", () => {
    expect(editedLoadedColumn({ loaded_quantity: "0.0000", total_quantity: "0.0000", report_payload: {} }, 2500)).toBe(2500);
    expect(editedLoadedColumn({ loaded_quantity: "0.0000", total_quantity: "0.0000", report_payload: { loadedQuantity: 2500 } }, 2500)).toBe(2500);
    expect(editedLoadedColumn({ loaded_quantity: "500", total_quantity: "2500", report_payload: { loadedQuantity: 2500 } }, 2400)).toBe(400);
    expect(editedLoadedColumn({ loaded_quantity: "500", total_quantity: "2500", report_payload: { loadedQuantity: 2500 } }, 1999)).toBeNull();
  });
});
