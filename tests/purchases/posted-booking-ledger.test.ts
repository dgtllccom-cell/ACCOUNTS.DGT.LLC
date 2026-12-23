import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { postedBookingLedgerSelection, resolvePostedBookingLedger, type BookingLedgerCandidate } from "@/lib/purchases/posted-booking-ledger";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const oldAccount = id(1), newAccount = id(2), oldLedger = id(3), newLedger = id(4), customer = id(5);
const creditAccount = id(6), creditLedger = id(7), secondLedger = id(8), legacyAccount = id(9);
const candidate = (ledger: string, account: string | null, active: boolean | null = true, legacy: string | null = null): BookingLedgerCandidate =>
  ({ id: ledger, enterprise_account_id: account, account_id: legacy, is_active: active });
const oldForm = { purchaseAccountId: oldAccount, purchaseAccountLedgerId: oldLedger,
  salesAccountId: creditAccount, salesAccountLedgerId: creditLedger };

describe("posted Purchase Booking Edit/Update ledger selection", () => {
  it("resolves a purchase DR selection whose legacy ledger field contains a customer UUID", () => {
    const selected = postedBookingLedgerSelection(oldForm, { ...oldForm, purchaseAccountId: newAccount, purchaseAccountLedgerId: customer }, "purchase");
    assert.deepEqual(selected, { accountId: newAccount, ledgerReference: customer });
    assert.deepEqual(resolvePostedBookingLedger(selected!, [candidate(oldLedger, oldAccount), candidate(newLedger, newAccount)]),
      { ok: true, ledgerId: newLedger });
  });
  it("resolves a payable CR change independently, leaving unchanged DR untouched", () => {
    const next = { ...oldForm, salesAccountId: newAccount, salesAccountLedgerId: customer, customerId: customer };
    assert.equal(postedBookingLedgerSelection(oldForm, next, "purchase"), null);
    assert.deepEqual(resolvePostedBookingLedger(postedBookingLedgerSelection(oldForm, next, "sales")!, [candidate(newLedger, newAccount)]),
      { ok: true, ledgerId: newLedger });
  });
  it("does not reuse an unchanged stale ledger field when the account changes", () => {
    const selected = postedBookingLedgerSelection(oldForm, { ...oldForm, purchaseAccountId: newAccount }, "purchase");
    assert.deepEqual(selected, { accountId: newAccount, ledgerReference: "" });
    assert.deepEqual(resolvePostedBookingLedger(selected!, [candidate(oldLedger, oldAccount), candidate(newLedger, newAccount)]),
      { ok: true, ledgerId: newLedger });
  });
  it("accepts an explicitly selected matching ledger even with more than one linked ledger", () => {
    assert.deepEqual(resolvePostedBookingLedger({ accountId: newAccount, ledgerReference: newLedger },
      [candidate(newLedger, newAccount), candidate(secondLedger, newAccount)]), { ok: true, ledgerId: newLedger });
  });
  it("rejects a real ledger explicitly linked to a different account", () => {
    assert.deepEqual(resolvePostedBookingLedger({ accountId: newAccount, ledgerReference: oldLedger },
      [candidate(newLedger, newAccount), candidate(oldLedger, oldAccount)]), { ok: false, reason: "MISMATCH" });
  });
  it("does not fall back to a different account if the selected account lacks a ledger", () => {
    assert.deepEqual(resolvePostedBookingLedger({ accountId: newAccount, ledgerReference: customer },
      [candidate(oldLedger, oldAccount), candidate(secondLedger, customer)]), { ok: false, reason: "MISSING" });
  });
  it("refuses ambiguous active ledger links instead of choosing the first ledger", () => {
    assert.deepEqual(resolvePostedBookingLedger({ accountId: newAccount, ledgerReference: customer },
      [candidate(newLedger, newAccount), candidate(secondLedger, newAccount)]), { ok: false, reason: "AMBIGUOUS" });
  });
  it("refuses an inactive exact or linked ledger", () => {
    const inactive = candidate(newLedger, newAccount, false);
    assert.deepEqual(resolvePostedBookingLedger({ accountId: newAccount, ledgerReference: newLedger },
      [inactive, candidate(secondLedger, newAccount)]), { ok: false, reason: "INACTIVE" });
    assert.deepEqual(resolvePostedBookingLedger({ accountId: newAccount, ledgerReference: customer }, [inactive]),
      { ok: false, reason: "INACTIVE" });
  });
  it("accepts the legacy accounts table link without matching duplicate display codes", () => {
    assert.deepEqual(resolvePostedBookingLedger({ accountId: legacyAccount, ledgerReference: customer },
      [candidate(newLedger, null, true, legacyAccount), candidate(oldLedger, oldAccount)]), { ok: true, ledgerId: newLedger });
  });
  it("canonicalizes a reselected current account to its existing ledger (no correction needed)", () => {
    const selected = postedBookingLedgerSelection(oldForm, { ...oldForm, purchaseAccountLedgerId: oldAccount }, "purchase");
    assert.deepEqual(resolvePostedBookingLedger(selected!, [candidate(oldLedger, oldAccount)]),
      { ok: true, ledgerId: oldLedger });
  });
  it("ignores an unchanged picker and rejects non-UUID display codes as identifiers", () => {
    assert.equal(postedBookingLedgerSelection(oldForm, oldForm, "purchase"), null);
    const selected = postedBookingLedgerSelection(oldForm, { ...oldForm, purchaseAccountId: "ACC-000003", purchaseAccountLedgerId: "ACC-000003" }, "purchase");
    assert.deepEqual(selected, { accountId: "", ledgerReference: "" });
    assert.deepEqual(resolvePostedBookingLedger(selected!, []), { ok: false, reason: "MISSING" });
  });
});
