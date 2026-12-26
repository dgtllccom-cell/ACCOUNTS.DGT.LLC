import { describe, expect, it } from "vitest";
import { payableRemainingLoadings, remainingLoadingEntry, splitAcrossMembers, splitLoadingIds } from "@/lib/journal/remaining-loading-entry";
import { buildPaymentEntryModel } from "@/lib/journal/purchase-payment-entry-model";

const due = {
  id: "bill-one", currency: "USD", exchangeRate: 3.67,
  loadings: [
    { id: "load-1", loadingNo: "LD-1", quantity: 2250, grossWeightKg: 22725, netWeightKg: 22500, value: 115875, advanceAllocated: 11587.5, paid: 0, outstanding: 104287.5 },
    { id: "load-2", loadingNo: "LD-2", quantity: 2250, netWeightKg: 22500, value: 115875, advanceAllocated: 11587.5, paid: 104287.5, outstanding: 0, complete: true },
  ]
};

describe("Journal Remaining Payment must open saved loading share", () => {
  it("offers only genuinely payable saved loading records", () => {
    expect(payableRemainingLoadings(due).map((entry) => entry.id)).toEqual(["load-1"]);
    expect(remainingLoadingEntry(due, "load-2")).toBeNull();
    expect(remainingLoadingEntry(due, "not-saved")).toBeNull();
    expect(remainingLoadingEntry(null, "load-1")).toBeNull();
  });

  it("shows batch value and batch remaining, never the full 22500-unit contract", () => {
    const entry = remainingLoadingEntry(due, "load-1");
    expect(entry).not.toBeNull();
    expect(entry).toMatchObject({
      quantity: 2250, netWeightKg: 22500, value: 115875, advanceAllocated: 11587.5,
      remainingPaid: 0, outstanding: 104287.5, currency: "USD"
    });
    const paid = entry!.advanceAllocated + entry!.remainingPaid;
    const model = buildPaymentEntryModel({
      mode: "remaining", contractTotal: entry!.value, contractTotalLocal: entry!.value * 3.67,
      rate: 3.67, percent: 10, endorsementOrder: false,
      goods: [{ name: "WALNUT KERNELS", hsCode: "123", qty: entry!.quantity, netKg: entry!.netWeightKg!, amount: entry!.value, finalAmount: entry!.value * 3.67 }],
      payments: [{ id: "__allocation__", kind: "advance", amountPurchase: entry!.advanceAllocated, amountLocal: entry!.advanceAllocated * 3.67, date: "0000-00-00" }],
      totalPaid: paid, balance: entry!.outstanding
    });
    expect(model.contractTotal).toBe(115875);
    expect(model.advancePaid).toBe(11587.5);
    expect(model.balance).toBe(104287.5);
    expect(model.goodsTotals.qty).toBe(2250);
    expect(model.goodsTotals.stageAmount).toBe(104287.5);
  });

  it("does not create payable amounts when API data is absent", () => {
    expect(payableRemainingLoadings({ id: "bill-empty", loadings: [] })).toHaveLength(0);
    expect(payableRemainingLoadings({ id: "bill-empty", loadings: [{ id: "L3", value: 1000, outstanding: 0, complete: true }] })).toHaveLength(0);
  });
});

describe("one loading entry = several containers", () => {
  const bill = {
    id: "b", currency: "USD", exchangeRate: 3.67,
    loadings: [
      { id: "c1", loadingNo: "PLR-00000025", quantity: 440, value: 195800, advanceAllocated: 58740, paid: 0, outstanding: 137060 },
      { id: "c2", loadingNo: "PLR-00000029", quantity: 440, value: 195800, advanceAllocated: 58740, paid: 0, outstanding: 137060 },
      { id: "c3", loadingNo: "PLR-00000030", quantity: 440, value: 195800, advanceAllocated: 58740, paid: 0, outstanding: 137060 },
    ],
  };
  it("sums the containers of the entry", () => {
    const e = remainingLoadingEntry(bill, "c1", true, ["c1", "c2"])!;
    expect(e.quantity).toBe(880);
    expect(e.value).toBe(391600);
    expect(e.advanceAllocated).toBe(117480);
    expect(e.outstanding).toBe(274120);
    expect(e.memberIds).toEqual(["c1", "c2"]);
  });
  it("stays single without a group", () => {
    const e = remainingLoadingEntry(bill, "c1", true)!;
    expect(e.quantity).toBe(440);
    expect(e.memberIds).toEqual(["c1"]);
  });
  it("splits a full payment into each container's own share", () => {
    const e = remainingLoadingEntry(bill, "c1", true, ["c1", "c2"])!;
    expect(splitAcrossMembers(e.members, 274120)).toEqual([{ id: "c1", amount: 137060 }, { id: "c2", amount: 137060 }]);
  });
  it("fills containers in order for a partial payment and never overpays one", () => {
    const e = remainingLoadingEntry(bill, "c1", true, ["c1", "c2"])!;
    const parts = splitAcrossMembers(e.members, 150000);
    expect(parts).toEqual([{ id: "c1", amount: 137060 }, { id: "c2", amount: 12940 }]);
    expect(parts.reduce((s, p) => s + p.amount, 0)).toBe(150000);
  });
  it("splitLoadingIds reads a comma list", () => {
    expect(splitLoadingIds("a, b,a,")).toEqual(["a", "b"]);
  });
});
