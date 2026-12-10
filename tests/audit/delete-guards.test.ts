import { describe, expect, it } from "vitest";
import { salesDeleteBlockers } from "@/lib/sales/booking-delete-guard";
import { localPurchaseDeleteBlockers } from "@/lib/purchases/local-purchase-delete-guard";

const s = { postingStatus: "unposted", salesStatus: "draft", payments: 0, journals: 0, loadingRecords: 0, stockJournalLines: 0 };
describe("sales delete guard", () => {
  it("allows an untouched draft", () => expect(salesDeleteBlockers(s)).toEqual([]));
  it("blocks posted, paid, journaled and loaded bills", () => {
    expect(salesDeleteBlockers({ ...s, postingStatus: "posted", payments: 1, journals: 1 })).toEqual(["posted_to_ledger", "payments", "journals"]);
    expect(salesDeleteBlockers({ ...s, loadingRecords: 2 })).toEqual(["loading"]);
    expect(salesDeleteBlockers({ ...s, salesStatus: "Transferred" })).toEqual(["transferred"]);
  });
});
const l = { status: "draft", payments: 0, lots: 0, goodsTransfers: 0, stockTransfers: 0, loadingEntries: 0 };
describe("local purchase delete guard", () => {
  it("allows an untouched draft", () => expect(localPurchaseDeleteBlockers(l)).toEqual([]));
  it("blocks anything past draft or with linked records", () => {
    expect(localPurchaseDeleteBlockers({ ...l, status: "posted" })).toEqual(["not_draft"]);
    expect(localPurchaseDeleteBlockers({ ...l, payments: 1, lots: 1, loadingEntries: 1 })).toEqual(["payments", "lots", "loading"]);
  });
});
