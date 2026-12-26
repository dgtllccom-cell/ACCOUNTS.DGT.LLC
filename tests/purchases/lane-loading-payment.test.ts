import { describe, expect, it } from "vitest";
import { loadingTransferPayment } from "@/lib/services/lane-loading-payment";
const transferOutstanding = (total: number, paid: number) => Math.max(0, Math.round((total - paid) * 100) / 100);

// AE-001-0015 shape: 8,800 bags, 3,916,000 USD, 30 % advance paid (1,174,800); 2 x 440 bags loaded (2,640 in all across 6 loadings)
const po = {
  currency_code: "USD", purchase_currency: "USD", exchange_rate: 3.675, country_currency: "AED",
  order_total: 14391300, total_goods_original: 3916000, advance_paid: 1174800,
  form_data: { form: { paymentType: "Advance", advancePercent: 30 }, goodsEntries: [{ goodsName: "CASHEW KERNEL", qtyNo: 8800, quantity: 8800, totalAmount: 3916000, price: 445 }], totals: { totalQuantity: 8800 } },
};
const ledger = { posted_to_journal: true, roznamcha_entry_id: "r", debit_ledger_id: "d", credit_ledger_id: "c", status: "posted", currency_code: "USD", exchange_rate: 1 };
const loadings = [
  { id: "a", loaded_quantity: 440, created_at: "2026-12-22", report_payload: { loadedQuantity: 440 } },
  { id: "b", loaded_quantity: 440, created_at: "2026-12-23", report_payload: { loadedQuantity: 440 } },
];
const advance = { ...ledger, kind: "advance", amount: 1174800 };

describe("lane transfer: a loading is judged on its own share", () => {
  it("is not settled before its Remaining is paid, and shows only its own outstanding", () => {
    const p = loadingTransferPayment({ po: po as never, payments: [advance] as never, loadings: loadings as never, loadingId: "a", billNo: "AE-001-0015" })!;
    expect(p).not.toBeNull();
    expect(transferOutstanding(p.total, p.paid)).toBeCloseTo(137060, 0);
  });
  it("is settled once its own Remaining is posted, although the rest of the bill is unpaid", () => {
    const pay = { ...ledger, kind: "remaining", amount: 137060, loading_record_id: "a" };
    const p = loadingTransferPayment({ po: po as never, payments: [advance, pay] as never, loadings: loadings as never, loadingId: "a", billNo: "x" })!;
    expect(transferOutstanding(p.total, p.paid)).toBe(0);
    const other = loadingTransferPayment({ po: po as never, payments: [advance, pay] as never, loadings: loadings as never, loadingId: "b", billNo: "x" })!;
    expect(transferOutstanding(other.total, other.paid)).toBeCloseTo(137060, 0);
  });
  it("does not count a payment that is not in the ledger", () => {
    const pay = { ...ledger, kind: "remaining", amount: 137060, loading_record_id: "a", roznamcha_entry_id: null };
    const p = loadingTransferPayment({ po: po as never, payments: [advance, pay] as never, loadings: loadings as never, loadingId: "a", billNo: "x" })!;
    expect(transferOutstanding(p.total, p.paid)).toBeCloseTo(137060, 0);
  });
  it("keeps the whole-bill rule for a loading with no quantity", () => {
    expect(loadingTransferPayment({ po: po as never, payments: [advance] as never, loadings: [{ id: "z", loaded_quantity: 0 }] as never, loadingId: "z", billNo: "x" })).toBeNull();
  });
});

import { isLoadedStatus } from "@/lib/purchases/loading-dashboard-model";
describe("loading dashboard keeps a partly loaded bill", () => {
  it("counts loaded and received containers, not placeholders or cancelled", () => {
    expect(isLoadedStatus("loaded")).toBe(true);
    expect(isLoadedStatus("received")).toBe(true);
    expect(isLoadedStatus("pending")).toBe(false);
    expect(isLoadedStatus("cancelled")).toBe(false);
  });
});
