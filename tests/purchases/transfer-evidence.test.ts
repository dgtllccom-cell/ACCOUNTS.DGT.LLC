import { describe, expect, it } from "vitest";
import {
  buildTransferEvidenceMap,
  classifyOrderTransfer,
  claimsLegacyTransfer,
  isVerifiedBookingPosting,
  legacyClaimFromOrderRow,
  type BookingPaymentEvidenceRow,
} from "@/lib/purchases/transfer-evidence";

/** A fully valid, posted booking transfer. Each test breaks exactly one thing. */
const good = (patch: Partial<BookingPaymentEvidenceRow> = {}): BookingPaymentEvidenceRow => ({
  orderId: "o1",
  paymentStatus: "posted",
  entryId: "e1",
  entryStatus: "posted",
  entryDeleted: false,
  entryPostedAt: "2026-12-01T10:00:00Z",
  entrySourceType: "purchase_booking_transfer",
  entryCountryId: "c1",
  orderCountryId: "c1",
  superAdminSerial: "SA-1",
  countrySerial: "CN-1",
  branchSerial: "BR-1",
  debitTotal: 1000,
  creditTotal: 1000,
  ...patch,
});

describe("verified booking posting", () => {
  it("accepts a posted booking payment linked to a posted, balanced, fully serialled entry", () => {
    expect(isVerifiedBookingPosting(good())).toBe(true);
    expect(classifyOrderTransfer([good()])).toEqual({ state: "verified", postedAt: "2026-12-01T10:00:00Z" });
  });

  // The exact shapes found on the TESTING database for kind = 'booking':
  it("rejects a 'posted' payment whose Roznamcha entry was cancelled (2 real rows)", () => {
    expect(classifyOrderTransfer([good({ entryStatus: "cancelled" })]).state).toBe("unverified");
  });
  it("rejects an entry that is posted but is missing an authoritative serial (1 real row)", () => {
    for (const patch of [{ superAdminSerial: null }, { countrySerial: "" }, { branchSerial: "  " }]) {
      expect(classifyOrderTransfer([good(patch)]).state).toBe("unverified");
    }
  });

  it.each([
    ["payment not posted", { paymentStatus: "pending" }],
    ["payment cancelled", { paymentStatus: "cancelled" }],
    ["no linked entry", { entryId: null }],
    ["entry soft-deleted", { entryDeleted: true }],
    ["entry has no posted timestamp", { entryPostedAt: null }],
    ["entry is from another source (advance / remaining / credit voucher)", { entrySourceType: "purchase_advance_payment" }],
    ["entry has no source", { entrySourceType: null }],
    ["Dr/Cr do not balance", { creditTotal: 900 }],
    ["zero amounts", { debitTotal: 0, creditTotal: 0 }],
    ["no line totals", { debitTotal: null, creditTotal: null }],
    ["entry belongs to a different country than the order", { entryCountryId: "c2" }],
  ] as const)("is NOT verified when %s", (_name, patch) => {
    expect(isVerifiedBookingPosting(good(patch as Partial<BookingPaymentEvidenceRow>))).toBe(false);
    expect(classifyOrderTransfer([good(patch as Partial<BookingPaymentEvidenceRow>)]).state).toBe("unverified");
  });

  it("tolerates a one-cent rounding difference but nothing larger", () => {
    expect(isVerifiedBookingPosting(good({ debitTotal: 1000, creditTotal: 1000.01 }))).toBe(true);
    expect(isVerifiedBookingPosting(good({ debitTotal: 1000, creditTotal: 1000.5 }))).toBe(false);
  });

  it("does not compare countries when either side is unknown", () => {
    expect(isVerifiedBookingPosting(good({ entryCountryId: null }))).toBe(true);
    expect(isVerifiedBookingPosting(good({ orderCountryId: null, entryCountryId: "c2" }))).toBe(true);
  });

  it("treats duplicate live booking payments as unverified (the DB allows only one)", () => {
    expect(classifyOrderTransfer([good(), good({ entryId: "e2" })]).state).toBe("unverified");
  });
});

describe("No Transfer vs Transfer not verified", () => {
  it("no live booking payment and no claim anywhere → No Transfer", () => {
    expect(classifyOrderTransfer([], {})).toEqual({ state: "none", postedAt: null });
    expect(classifyOrderTransfer([])).toEqual({ state: "none", postedAt: null });
  });

  it.each([
    ["ledger_posting_status posted", { ledgerPostingStatus: "posted" }],
    ["ledger_posting_status transferred", { ledgerPostingStatus: "Transferred" }],
    ["workflow transferStatus transferred", { workflowTransferStatus: "transferred" }],
    ["a stored roznamcha entry id", { roznamchaEntryId: "e9" }],
    ["a transfer audit block", { hasTransferAudit: true }],
  ] as const)("a legacy claim (%s) with NO booking posting is conflicting evidence → not verified, NOT No Transfer", (_n, legacy) => {
    expect(classifyOrderTransfer([], legacy).state).toBe("unverified");
  });

  it("a generic 'Completed' / raw status string is NOT a transfer claim", () => {
    expect(claimsLegacyTransfer({ ledgerPostingStatus: "completed" })).toBe(false);
    expect(claimsLegacyTransfer({ ledgerPostingStatus: "draft", workflowTransferStatus: "false" })).toBe(false);
    expect(classifyOrderTransfer([], { ledgerPostingStatus: "completed" }).state).toBe("none");
  });

  it("legacy flags NEVER make a bill Transferred without a verified posting", () => {
    const flagged = { ledgerPostingStatus: "posted", workflowTransferStatus: "transferred", roznamchaEntryId: "e9", hasTransferAudit: true };
    expect(classifyOrderTransfer([], flagged).state).not.toBe("verified");
    expect(classifyOrderTransfer([good({ entryStatus: "draft" })], flagged).state).not.toBe("verified");
  });
});

describe("evidence map for a page of orders", () => {
  const orders = [{ id: "o1" }, { id: "o2" }, { id: "o3", legacy: { ledgerPostingStatus: "posted" } }];

  it("maps each order from its own rows only", () => {
    const m = buildTransferEvidenceMap(orders, [good({ orderId: "o1" }), good({ orderId: "o9" })]);
    expect(m.get("o1")?.state).toBe("verified");
    expect(m.get("o2")?.state).toBe("none");
    expect(m.get("o3")?.state).toBe("unverified");
    expect(m.has("o9")).toBe(false); // evidence for an order that is not in scope is never returned
  });

  it("a failed or timed-out lookup (null) makes EVERY order unverified — never No Transfer, never Transferred", () => {
    const m = buildTransferEvidenceMap(orders, null);
    for (const o of orders) expect(m.get(o.id)).toEqual({ state: "unverified", postedAt: null });
  });

  it("an empty successful lookup is not the same as a failed one", () => {
    const m = buildTransferEvidenceMap([{ id: "o1" }], []);
    expect(m.get("o1")?.state).toBe("none");
  });
});

describe("legacyClaimFromOrderRow", () => {
  it("reads the strong markers from both PG (object) and string-encoded form_data", () => {
    const fd = { workflow: { transferStatus: "transferred" }, form: { roznamchaEntryId: "e1", transferAudit: { userId: "u" } } };
    const a = legacyClaimFromOrderRow({ ledger_posting_status: "posted", form_data: fd });
    expect(a).toEqual({ ledgerPostingStatus: "posted", workflowTransferStatus: "transferred", roznamchaEntryId: "e1", hasTransferAudit: true });
    expect(legacyClaimFromOrderRow({ form_data: JSON.stringify(fd) }).workflowTransferStatus).toBe("transferred");
  });
  it("is safe on empty / broken rows", () => {
    expect(claimsLegacyTransfer(legacyClaimFromOrderRow({}))).toBe(false);
    expect(claimsLegacyTransfer(legacyClaimFromOrderRow({ form_data: "{not json" }))).toBe(false);
    expect(claimsLegacyTransfer(legacyClaimFromOrderRow(null))).toBe(false);
  });
});
