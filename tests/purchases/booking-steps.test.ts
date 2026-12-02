import { describe, expect, it } from "vitest";
import {
  advanceSplit, bookingTotals, calculateGoodsLine, convertAmount, normalizeShipType, paymentConditionKind,
  priceGoodsLine, transportFieldsFor, transportQuantity,
} from "@/lib/purchases/booking-steps";
import { resolvePurchaseBookingTransferDestination } from "@/lib/services/purchase-booking-transfer-routing";
import { loadingReadinessNote } from "@/lib/purchases/loading-readiness";

describe("purchase booking 3-step model", () => {
  it("calculates weights from quantity, weight per qty and empty weight", () => {
    const line = calculateGoodsLine({ qtyNo: 2160, qtyKgs: 50, emptyKgs: 0.1, coursePrice: 137.5, priceType: "P/KGs", divideWeight: 1 });
    expect(line.grossWeight).toBe(108000);
    expect(line.emptyWeight).toBe(216);
    expect(line.netWeight).toBe(107784);
    expect(line.mt).toBe(107.784);
    expect(line.totalAmount).toBe(14820300);
  });

  it("prices per MT, per quantity unit and keeps the legacy divide formula for per KG", () => {
    const base = { qtyNo: 100, qtyKgs: 50, emptyKgs: 0.5, coursePrice: 200 };
    expect(calculateGoodsLine({ ...base, priceType: "P/MT" }).totalAmount).toBe(990); // 4,950 kg = 4.95 MT
    expect(calculateGoodsLine({ ...base, priceType: "P/Qty" }).totalAmount).toBe(20000);
    expect(calculateGoodsLine({ ...base, priceType: "P/KGs", divideWeight: 40 }).totalAmount).toBe(24750);
  });

  it("converts with multiply or divide and re-prices saved lines with the booking FX", () => {
    expect(convertAmount(20250000, 77, "/")).toBe(262987.01);
    expect(convertAmount(100, 3.673, "*")).toBe(367.3);
    const priced = priceGoodsLine({ qtyNo: 2160, grossWeight: 4000, netWeight: 2160, totalAmount: 20250000, op: "*", exchangeRate: 1 }, { exchangeRate: 77, operator: "/" });
    expect(priced.finalAmount).toBe(262987.01);
    expect(priced.emptyWeight).toBe(1840);
    expect(priced.perUnitAmount).toBe(121.75);
    const totals = bookingTotals([priced]);
    expect(totals).toMatchObject({ totalQty: 2160, totalGross: 4000, totalEmpty: 1840, totalNet: 2160, totalPurchase: 20250000, totalFinal: 262987.01 });
  });

  it("splits the advance in both currencies", () => {
    expect(advanceSplit({ totalPurchase: 1000, totalFinal: 3673 }, 30)).toEqual({
      percent: 30, advancePurchase: 300, advanceFinal: 1101.9, remainingPurchase: 700, remainingFinal: 2571.1,
    });
    expect(advanceSplit({ totalPurchase: 1000, totalFinal: 1000 }, 150).percent).toBe(100);
  });

  it("shows only the transport fields of the selected ship type", () => {
    expect(transportFieldsFor("By Sea")).toEqual(["containerSize", "containerName", "containerCount"]);
    expect(transportFieldsFor("By Road")).toEqual(["truckName", "truckCount"]);
    expect(transportFieldsFor("By Train")).toEqual(["trainName"]);
    expect(transportFieldsFor("By Air")).toEqual(["cargoPlaneName"]);
    expect(normalizeShipType("By Ship")).toBe("By Sea");
    expect(transportQuantity({ shippingMode: "By Road", truckCount: 3 })).toEqual({ kind: "truck", qty: 3 });
    expect(transportQuantity({ shippingMode: "By Air" })).toBeNull();
  });

  it("keeps the stored payment values the posting and loading rules already understand", () => {
    expect(paymentConditionKind("Advance Payment")).toBe("advance");
    expect(paymentConditionKind("Credit")).toBe("credit");
    expect(paymentConditionKind("Endorsement")).toBe("endorse");
    expect(paymentConditionKind("")).toBe("none");
    expect(resolvePurchaseBookingTransferDestination("Endorsement").currentStep).toBe("purchase_endorsement_payment");
    expect(resolvePurchaseBookingTransferDestination("Credit").flow).toBe("credit");
    expect(loadingReadinessNote({ saved: true, posted: false, paymentTerms: "Endorsement" })).toBe("transfer_then_advance");
  });
});
