import { describe, expect, it } from "vitest";
import {
  computeLoadingShare,
  isLoadingFirstBill,
  isLocalPurchaseLoadingFirstEnabled,
  loadedByLineOfEntries,
  loadingFirstEditBlocker,
  postedEntryEditBlocker,
  postedTotalOfEntries,
} from "@/lib/purchases/local-purchase-loading-first";
import { localPurchaseDeleteBlockers } from "@/lib/purchases/local-purchase-delete-guard";

describe("loading-first flag and bill gate", () => {
  it("is off by default and only on for exactly 'true'", () => {
    expect(isLocalPurchaseLoadingFirstEnabled({})).toBe(false);
    expect(isLocalPurchaseLoadingFirstEnabled({ NEXT_PUBLIC_LOCAL_PURCHASE_LOADING_FIRST: "1" })).toBe(false);
    expect(isLocalPurchaseLoadingFirstEnabled({ NEXT_PUBLIC_LOCAL_PURCHASE_LOADING_FIRST: "true" })).toBe(true);
  });
  it("never applies to posted bills or bills with a ledger entry, flag on or off", () => {
    expect(isLoadingFirstBill({ status: "accepted" }, true)).toBe(true);
    expect(isLoadingFirstBill({ status: "accepted" }, false)).toBe(false);
    expect(isLoadingFirstBill({ status: "posted", roznamcha_entry_id: "r1" }, true)).toBe(false);
    expect(isLoadingFirstBill({ status: "posted" }, true)).toBe(false);
    expect(isLoadingFirstBill({ status: "accepted", roznamcha_entry_id: "r1" }, true)).toBe(false);
    expect(isLoadingFirstBill({ status: "accepted", journal_entry_id: "j1" }, true)).toBe(false);
    expect(isLoadingFirstBill({ status: "draft" }, true)).toBe(false);
  });
});

describe("computeLoadingShare", () => {
  it("posts the quantity share of a partial loading", () => {
    const s = computeLoadingShare({ finalCost: 1000, bookedQty: 100, entryQty: 25, previouslyLoadedQty: 0, previouslyPostedAmount: 0 });
    expect(s).toEqual({ amount: 250, isFinal: false, basis: "quantity" });
  });
  it("the completing entry posts the exact remainder so the total equals the bill", () => {
    const first = computeLoadingShare({ finalCost: 1000, bookedQty: 3, entryQty: 1, previouslyLoadedQty: 0, previouslyPostedAmount: 0 });
    const second = computeLoadingShare({ finalCost: 1000, bookedQty: 3, entryQty: 1, previouslyLoadedQty: 1, previouslyPostedAmount: first.amount });
    const third = computeLoadingShare({ finalCost: 1000, bookedQty: 3, entryQty: 1, previouslyLoadedQty: 2, previouslyPostedAmount: first.amount + second.amount });
    expect(third.isFinal).toBe(true);
    expect(Math.round((first.amount + second.amount + third.amount) * 100) / 100).toBe(1000);
  });
  it("a single full loading posts the whole bill", () => {
    expect(computeLoadingShare({ finalCost: 777.77, bookedQty: 10, entryQty: 10, previouslyLoadedQty: 0, previouslyPostedAmount: 0 }).amount).toBe(777.77);
  });
  it("mixed bill: each line posts at its own price, scaled to the final cost", () => {
    const billLines = [
      { id: "a", numbers: 10, finalCost: 100 },
      { id: "b", numbers: 10, finalCost: 300 },
    ];
    // final cost 440 = lines 400 * 1.1 (tax / charges shared)
    const onlyB = computeLoadingShare({ finalCost: 440, bookedQty: 20, entryQty: 5, previouslyLoadedQty: 0, previouslyPostedAmount: 0, billLines, entryLines: [{ lineId: "b", quantity: 5 }] });
    expect(onlyB.amount).toBe(165); // 300*1.1*5/10
    expect(onlyB.basis).toBe("lines");
    const onlyA = computeLoadingShare({ finalCost: 440, bookedQty: 20, entryQty: 5, previouslyLoadedQty: 0, previouslyPostedAmount: 0, billLines, entryLines: [{ lineId: "a", quantity: 5 }] });
    expect(onlyA.amount).toBe(55);
  });
  it("refuses an unknown line and a per-line overload", () => {
    const billLines = [{ id: "a", numbers: 10, finalCost: 100 }, { id: "b", numbers: 10, finalCost: 100 }];
    expect(() => computeLoadingShare({ finalCost: 200, bookedQty: 20, entryQty: 1, previouslyLoadedQty: 0, previouslyPostedAmount: 0, billLines, entryLines: [{ lineId: "zz", quantity: 1 }] })).toThrow(/not a line/);
    expect(() => computeLoadingShare({ finalCost: 200, bookedQty: 20, entryQty: 6, previouslyLoadedQty: 5, previouslyPostedAmount: 50, billLines, entryLines: [{ lineId: "a", quantity: 6 }], previouslyLoadedByLine: { a: 5 } })).toThrow(/more than the booked/);
  });
  it("never lets a partial share swallow the remainder", () => {
    const s = computeLoadingShare({ finalCost: 100, bookedQty: 100, entryQty: 99.99, previouslyLoadedQty: 0, previouslyPostedAmount: 0 });
    expect(s.isFinal).toBe(false);
    expect(s.amount).toBeLessThan(100);
  });
  it("refuses a bill without cost / quantity and an already fully posted bill", () => {
    expect(() => computeLoadingShare({ finalCost: 0, bookedQty: 1, entryQty: 1, previouslyLoadedQty: 0, previouslyPostedAmount: 0 })).toThrow();
    expect(() => computeLoadingShare({ finalCost: 10, bookedQty: 0, entryQty: 1, previouslyLoadedQty: 0, previouslyPostedAmount: 0 })).toThrow();
    expect(() => computeLoadingShare({ finalCost: 10, bookedQty: 1, entryQty: 1, previouslyLoadedQty: 0, previouslyPostedAmount: 10 })).toThrow(/already posted/);
  });
});

describe("stored entries", () => {
  const entries = [
    { id: "e1", loadedQuantity: 5, lines: [{ lineId: "a", quantity: 5 }], posting: { amount: 50, roznamchaEntryId: "r1" } },
    { id: "e2", loadedQuantity: 2, posting: { amount: 20.5, roznamchaEntryId: "r2" } },
  ];
  it("sums postings and per-line loads, optionally skipping one entry", () => {
    expect(postedTotalOfEntries(entries)).toBe(70.5);
    expect(postedTotalOfEntries(entries, "e2")).toBe(50);
    expect(loadedByLineOfEntries(entries)).toEqual({ a: 5 });
    expect(loadedByLineOfEntries(entries, "e1")).toEqual({});
  });
  it("a posted entry cannot change quantity or lines, but other fields stay editable", () => {
    expect(postedEntryEditBlocker(entries[0] as any, { loadedQuantity: 6 })).toMatch(/already posted/);
    expect(postedEntryEditBlocker(entries[0] as any, { loadedQuantity: 5, lines: [{ lineId: "a", quantity: 4 }] })).toMatch(/lines/);
    expect(postedEntryEditBlocker(entries[0] as any, { loadedQuantity: 5, lines: [{ lineId: "a", quantity: 5 }] })).toBeNull();
    expect(postedEntryEditBlocker({ id: "x", loadedQuantity: 1 }, { loadedQuantity: 9 })).toBeNull();
  });
  it("locks a bill's edit once loading started (also when loading_details is a JSON string)", () => {
    expect(loadingFirstEditBlocker({ loading_details: {} })).toBeNull();
    expect(loadingFirstEditBlocker({ loading_details: { entries: [] } })).toBeNull();
    expect(loadingFirstEditBlocker({ loading_details: JSON.stringify({ entries: [{ id: "e" }] }) })).toMatch(/Loading has started/);
  });
});

describe("delete guard", () => {
  const base = { status: "accepted", payments: 0, lots: 0, goodsTransfers: 0, stockTransfers: 0, loadingEntries: 0, hasLedgerEntry: false };
  it("keeps the old rule when the flag is off", () => {
    expect(localPurchaseDeleteBlockers(base)).toContain("not_draft");
  });
  it("lets an unloaded, unposted accepted bill be removed when loading-first is on", () => {
    expect(localPurchaseDeleteBlockers(base, { loadingFirst: true })).toEqual([]);
  });
  it("still blocks once loaded, paid or posted", () => {
    expect(localPurchaseDeleteBlockers({ ...base, loadingEntries: 1 }, { loadingFirst: true })).toEqual(["loading"]);
    expect(localPurchaseDeleteBlockers({ ...base, hasLedgerEntry: true }, { loadingFirst: true })).toContain("not_draft");
    expect(localPurchaseDeleteBlockers({ ...base, status: "posted" }, { loadingFirst: true })).toContain("not_draft");
  });
});
