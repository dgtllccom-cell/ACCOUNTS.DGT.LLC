import { describe, it, expect } from "vitest";
import { accountCorrectionBlockers, accountCorrectionLines, paymentMoveLines } from "@/lib/purchases/account-correction";
import { currentBookingLedgers } from "@/lib/services/purchase-booking-edit";

const cur = { debit: "purchase-A", credit: "payable-B" };
const net = (lines: ReturnType<typeof accountCorrectionLines>, id: string) =>
  lines.filter((l) => l.ledgerId === id).reduce((t, l) => t + (l.side === "debit" ? l.amount : -l.amount), 0);

describe("account correction journal", () => {
  it("moves the debit side: DR new, CR old, balanced", () => {
    const lines = accountCorrectionLines(cur, { debit: "purchase-C", credit: "payable-B" }, 1000);
    expect(lines).toHaveLength(2);
    expect(net(lines, "purchase-C")).toBe(1000);
    expect(net(lines, "purchase-A")).toBe(-1000);
    expect(net(lines, "payable-B")).toBe(0);
  });
  it("moves the credit side: DR old payable, CR new payable", () => {
    const lines = accountCorrectionLines(cur, { debit: "purchase-A", credit: "payable-D" }, 250.5);
    expect(net(lines, "payable-B")).toBe(250.5);
    expect(net(lines, "payable-D")).toBe(-250.5);
    expect(net(lines, "purchase-A")).toBe(0);
  });
  it("moves both sides in one balanced entry", () => {
    const lines = accountCorrectionLines(cur, { debit: "purchase-C", credit: "payable-D" }, 100);
    expect(lines).toHaveLength(4);
    expect(lines.reduce((t, l) => t + (l.side === "debit" ? l.amount : -l.amount), 0)).toBe(0);
  });
  it("posts nothing when nothing changes or the amount is zero", () => {
    expect(accountCorrectionLines(cur, cur, 100)).toEqual([]);
    expect(accountCorrectionLines(cur, { debit: "x", credit: "y" }, 0)).toEqual([]);
  });
});

describe("account correction guards", () => {
  const ok = { unverifiedPayments: 0, creditChanges: true, downstream: false, loadingRecords: 0, sameAccounts: false, sameLedgers: false };
  it("allows a clean posted booking", () => expect(accountCorrectionBlockers(ok)).toEqual([]));
  it("no longer refuses a booking only because it has posted payments", () => {
    expect(accountCorrectionBlockers({ ...ok, creditChanges: false })).toEqual([]);
  });
  it("refuses a payable change while a posted payment is not really in the ledger", () => {
    expect(accountCorrectionBlockers({ ...ok, unverifiedPayments: 1 })).toEqual(["PAYMENT_NOT_IN_LEDGER"]);
    expect(accountCorrectionBlockers({ ...ok, unverifiedPayments: 1, creditChanges: false })).toEqual([]);
  });
  it("refuses a booking that is loaded, stocked or sold", () => {
    expect(accountCorrectionBlockers({ ...ok, downstream: true })).toEqual(["DOWNSTREAM"]);
    expect(accountCorrectionBlockers({ ...ok, loadingRecords: 2 })).toEqual(["LOADING"]);
  });
  it("refuses an unchanged or identical DR/CR pair", () => {
    expect(accountCorrectionBlockers({ ...ok, sameAccounts: true })).toEqual(["NO_CHANGE"]);
    expect(accountCorrectionBlockers({ ...ok, sameLedgers: true })).toContain("SAME_LEDGER");
  });
});

describe("payment move lines", () => {
  it("moves a payment's debit leg from the old payable ledger to the new one in its own currency", () => {
    const lines = paymentMoveLines("Y0", "Y1", [
      { ledger_id: "Y0", debit: "36750.0000", credit: "0", currency: "aed", usd_rate: "0.2723" },
      { ledger_id: "CASH", debit: "0", credit: "36750.0000", currency: "AED", usd_rate: "0.2723" }]);
    expect(lines).toEqual([
      { ledgerId: "Y1", side: "debit", amount: 36750, currency: "AED", usdRate: 0.2723 },
      { ledgerId: "Y0", side: "credit", amount: 36750, currency: "AED", usdRate: 0.2723 }]);
  });
  it("cannot move a payment that does not debit the old payable ledger or also credits it", () => {
    expect(paymentMoveLines("Y0", "Y1", [{ ledger_id: "CASH", debit: 5, credit: 0, currency: "AED" }])).toBeNull();
    expect(paymentMoveLines("Y0", "Y1", [{ ledger_id: "Y0", debit: 5, credit: 5, currency: "AED" }])).toBeNull();
  });
});

describe("current booking ledgers", () => {
  const original = { debit_ledger_id: "A", credit_ledger_id: "B" };
  it("is the original posting before any correction", () => {
    const l = currentBookingLedgers(original, { workflow: {} });
    expect([l.debit, l.credit]).toEqual(["A", "B"]);
  });
  it("follows the last correction and remembers every ledger ever used", () => {
    const data = { workflow: { accountCorrections: [{ from: { debit: "A", credit: "B" }, to: { debit: "C", credit: "B" } }, { from: { debit: "C", credit: "B" }, to: { debit: "C", credit: "D" } }] } };
    const l = currentBookingLedgers({ debit_ledger_id: "C", credit_ledger_id: "D" }, JSON.stringify(data));
    expect([l.debit, l.credit]).toEqual(["C", "D"]);
    expect([...l.everUsed].sort()).toEqual(["A", "B", "C", "D"]);
  });
});
