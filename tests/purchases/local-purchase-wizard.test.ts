import { describe, it, expect } from "vitest";
import {
  conditionFromStored, parseStoredPaymentMode, buildStoredPaymentMode, resolveStoredPaymentMode, validatePaymentForm,
  paymentSplit, loadingFieldsFor, canonicalSerials, bookingNumberOf, postingStage, isEditableStage, readReports, withReport,
  type LpPaymentForm,
} from "@/lib/purchases/local-purchase-wizard";
import { classifyLocalPurchaseCondition, allowedPaymentKindsForCondition } from "@/lib/purchases/local-purchase-payment-routing";
import { classifyLocalPurchasePaymentMode } from "@/lib/purchases/local-purchase-loading-rules";

const base: LpPaymentForm = {
  condition: "Credit", creditDueDate: "2026-12-31", advancePercent: "20", advanceAmount: "", advanceDate: "2026-12-02",
  remainingDate: "2027-01-02", finalInstrument: "Bank Transfer", finalDate: "2026-12-02", endorsementRef: "CHQ-77", endorsedBy: "",
};

describe("stored payment condition round trip", () => {
  it.each([
    ["Credit", "credit", ["credit"]],
    ["Advance", "advance", ["advance", "remaining"]],
    ["Final", "final", ["remaining"]],
    ["Endorsed", "endorsement", ["advance", "remaining"]],
  ] as const)("%s routes to %s", (condition, category, kinds) => {
    const stored = buildStoredPaymentMode({ ...base, condition });
    expect(classifyLocalPurchaseCondition(stored)).toBe(category);
    expect(allowedPaymentKindsForCondition(stored)).toEqual(kinds);
    expect(conditionFromStored(stored)).toEqual({ condition, legacy: false });
    expect(parseStoredPaymentMode(stored).condition).toBe(condition);
  });
  it("keeps the credit due date, advance dates, endorsement ref and final instrument when reopened", () => {
    expect(parseStoredPaymentMode("Credit (Due: 2026-12-31)").creditDueDate).toBe("2026-12-31");
    const adv = parseStoredPaymentMode("Advance (30% Paid: 2026-12-05, Bal Due: 2027-02-01)");
    expect(adv).toMatchObject({ advancePercent: "30", advanceDate: "2026-12-05", remainingDate: "2027-02-01" });
    const end = parseStoredPaymentMode(buildStoredPaymentMode({ ...base, condition: "Endorsed", endorsedBy: "Ali Traders" }));
    expect(end).toMatchObject({ endorsementRef: "CHQ-77", endorsedBy: "Ali Traders", advancePercent: "20" });
    expect(parseStoredPaymentMode("Final Payment (Bank Transfer on 2026-12-02)")).toMatchObject({ finalInstrument: "Bank Transfer", finalDate: "2026-12-02" });
  });
  it("loading gate treats an endorsed bill like an advance bill (waits for the endorsed part)", () => {
    expect(classifyLocalPurchasePaymentMode(buildStoredPaymentMode({ ...base, condition: "Endorsed" }))).toBe("advance");
  });
  it("an untouched older Cash/Bank condition keeps its original text; a changed one is rebuilt", () => {
    const original = { text: "Cash (Cash on 2026-11-21)", ...conditionFromStored("Cash (Cash on 2026-11-21)") };
    expect(original.legacy).toBe(true);
    expect(resolveStoredPaymentMode({ ...base, condition: "Final" }, original)).toBe("Cash (Cash on 2026-11-21)");
    expect(resolveStoredPaymentMode({ ...base, condition: "Credit" }, original)).toBe("Credit (Due: 2026-12-31)");
  });
});

describe("validation and split", () => {
  it("requires the condition's own fields", () => {
    expect(validatePaymentForm({ ...base, creditDueDate: "" }, 100)?.key).toBe("lpw.err_credit_due");
    expect(validatePaymentForm({ ...base, condition: "Advance", advancePercent: "0" }, 100)?.key).toBe("lpw.err_advance_pct");
    expect(validatePaymentForm({ ...base, condition: "Advance", advanceAmount: "150" }, 100)?.key).toBe("lpw.err_advance_amt");
    expect(validatePaymentForm({ ...base, condition: "Endorsed", endorsementRef: " " }, 100)?.key).toBe("lpw.err_endorse_ref");
    expect(validatePaymentForm({ ...base, condition: "Final", finalDate: "" }, 100)?.key).toBe("lpw.err_final_date");
    expect(validatePaymentForm(base, 100)).toBeNull();
  });
  it("splits the bill by condition without inventing paid amounts", () => {
    expect(paymentSplit(base, 940000)).toEqual({ upfront: 0, remaining: 940000, remainingPercent: 100 });
    expect(paymentSplit({ ...base, condition: "Advance" }, 940000)).toEqual({ upfront: 188000, remaining: 752000, remainingPercent: 80 });
    expect(paymentSplit({ ...base, condition: "Final" }, 940000)).toEqual({ upfront: 940000, remaining: 0, remainingPercent: 0 });
  });
  it("opens loading fields by type", () => {
    expect(loadingFieldsFor("Loading by Truck")).toContain("truckNo");
    expect(loadingFieldsFor("Warehouse Transfer")).toContain("warehouse");
    expect(loadingFieldsFor("Export Shipment")).not.toContain("truckNo");
  });
});

describe("serials, stage and reports", () => {
  it("never invents serials", () => {
    expect(canonicalSerials({})).toEqual({ global: null, country: null, branch: null, bill: null });
    expect(canonicalSerials({ journal_serial_no: "LP-JRN-1", country_serial_no: "LP-CTY-1", branch_serial_no: "LP-BR-1" }))
      .toEqual({ global: null, country: "LP-CTY-1", branch: "LP-BR-1", bill: "LP-JRN-1" });
    expect(canonicalSerials({ super_admin_serial: "SA-9", country_serial: "AE-9", branch_serial: "B-9", journal_serial_no: "LP-JRN-9" }).global).toBe("SA-9");
    expect(bookingNumberOf({ id: "abcdef12-0000", journal_serial_no: null })).toBe("LP-ABCDEF");
  });
  it("derives the stage from status and the posted Roznamcha link", () => {
    expect(postingStage({ status: "draft" })).toBe("pending");
    expect(postingStage({ status: "accepted" })).toBe("awaiting_posting");
    expect(postingStage({ status: "posted", roznamcha_entry_id: "x" })).toBe("posted");
    expect(postingStage({ status: "posted" })).toBe("pending");
    expect(isEditableStage({ status: "accepted" })).toBe(false);
  });
  it("stores reports inside loading_details without touching other keys", () => {
    const r = readReports({ truckNo: "T1" });
    expect(r.final.text).toBe("");
    const next = withReport(r, "payment", "Paid by cheque", "Super Admin", new Date("2026-12-02T10:00:00Z"));
    expect(next.payment).toEqual({ text: "Paid by cheque", savedAt: "2026-12-02T10:00:00.000Z", savedBy: "Super Admin" });
    expect(readReports({ reports: next }).payment.text).toBe("Paid by cheque");
  });
});
