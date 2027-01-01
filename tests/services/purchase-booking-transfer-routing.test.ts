import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildPurchaseBookingPaymentEntryUrl,
  buildPurchaseBookingTransferUrl,
  canEditTransferredPurchaseBooking,
  isPurchaseBookingTransferLocked,
  resolvePurchaseBookingPaymentEntryDestination,
  resolvePurchaseBookingTransferDestination
} from "@/lib/services/purchase-booking-transfer-routing";

describe("purchase booking transfer routing", () => {
  it.each([
    ["Advance Payment", "advance", "/dashboard/journal/purchase-order-payment/advance"],
    ["advance", "advance", "/dashboard/journal/purchase-order-payment/advance"],
    ["Credit", "credit", "/dashboard/journal/purchase-order-payment/credit"],
    ["Invoice", "remaining", "/dashboard/journal/purchase-order-payment/remaining"],
    ["Final Payment", "remaining", "/dashboard/journal/purchase-order-payment/remaining"],
    [undefined, "remaining", "/dashboard/journal/purchase-order-payment/remaining"]
  ])("routes %s through the existing %s journal", (paymentType, flow, path) => {
    expect(resolvePurchaseBookingTransferDestination(paymentType)).toMatchObject({ flow, path });
  });

  it("adds the selected purchase order without changing the destination", () => {
    expect(buildPurchaseBookingTransferUrl("Credit", "PBO / 42")).toBe(
      "/dashboard/journal/purchase-order-payment/credit?purchaseOrderNo=PBO+%2F+42&source=booking"
    );
  });

  it("routes Payment Entry dynamically to Credit, Advance, Endorsement, Remaining, or History based on live bill state", () => {
    // 1. Credit bill -> /credit (even when ledger_posting_status is posted and paid is 0)
    expect(
      buildPurchaseBookingPaymentEntryUrl(
        {
          purchaseBookingOrderNumber: "PK-001-0008",
          purchaseAmount: 756250,
          advance_paid: 0,
          remaining_paid: 0,
          ledger_posting_status: "posted",
          status: "posted",
          form_data: { form: { paymentType: "Credit" } }
        },
        "PK-001-0008"
      )
    ).toBe("/dashboard/journal/purchase-order-payment/credit?purchaseOrderNo=PK-001-0008&source=booking");

    // 2. Advance bill before advance is cleared (even if form.paymentMode is "Cash") -> /advance
    expect(
      buildPurchaseBookingPaymentEntryUrl(
        {
          purchaseBookingOrderNumber: "PK-001-0007",
          purchaseAmount: 717750,
          advance_paid: 0,
          remaining_paid: 0,
          form_data: { form: { paymentType: "Advance Payment", paymentMode: "Cash", advancePercent: 10 } }
        },
        "PK-001-0007"
      )
    ).toBe("/dashboard/journal/purchase-order-payment/advance?purchaseOrderNo=PK-001-0007&source=booking");

    // 3. Advance bill AFTER required advance is paid (remaining 50% still open) -> /remaining
    expect(
      buildPurchaseBookingPaymentEntryUrl(
        {
          purchaseBookingOrderNumber: "PK-001-0005",
          purchaseAmount: 100000,
          advance_paid: 50000,
          remaining_paid: 0,
          remaining_due: 50000,
          form_data: { form: { paymentType: "Advance Payment", advancePercent: 50 } }
        },
        "PK-001-0005"
      )
    ).toBe("/dashboard/journal/purchase-order-payment/remaining?purchaseOrderNo=PK-001-0005&source=booking");

    // 4. Endorsement bill before endorsement paid -> /endorsement; after endorsement paid -> /remaining
    expect(
      resolvePurchaseBookingPaymentEntryDestination({
        purchaseAmount: 80000,
        advance_paid: 0,
        form_data: { form: { paymentType: "Endorsement", endorsementPercent: 25 } }
      }).path
    ).toBe("/dashboard/journal/purchase-order-payment/endorsement");

    expect(
      resolvePurchaseBookingPaymentEntryDestination({
        purchaseAmount: 80000,
        advance_paid: 20000,
        remaining_due: 60000,
        form_data: { form: { paymentType: "Endorsement", endorsementPercent: 25 } }
      }).path
    ).toBe("/dashboard/journal/purchase-order-payment/remaining");

    // 5. Pure Cash / Invoice / Final -> /remaining
    expect(
      resolvePurchaseBookingPaymentEntryDestination({
        purchaseAmount: 50000,
        advance_paid: 0,
        form_data: { form: { paymentType: "Cash", advancePercent: 0 } }
      }).path
    ).toBe("/dashboard/journal/purchase-order-payment/remaining");

    // 6. Fully paid bill -> /history
    expect(
      resolvePurchaseBookingPaymentEntryDestination({
        purchaseAmount: 100000,
        advance_paid: 50000,
        remaining_paid: 50000,
        remaining_due: 0,
        payment_status: "paid",
        form_data: { form: { paymentType: "Advance Payment", advancePercent: 50 } }
      }).path
    ).toBe("/dashboard/journal/purchase-order-payment/history");
  });

  it("does not redirect /dashboard/journal/purchase-order-payment/credit away to /remaining in next.config.ts", () => {
    const cfg = fs.readFileSync(path.join(process.cwd(), "next.config.ts"), "utf8");
    expect(cfg).not.toContain('source: "/dashboard/journal/purchase-order-payment/credit"');
  });

  it.each([
    [{ isSuperAdmin: true }, true],
    [{ roles: ["super_admin"] }, true],
    [{ roles: ["admin"] }, true],
    [{ roles: ["country_admin"] }, true],
    [{ roles: ["branch_admin"] }, false],
    [{ roles: ["user"] }, false]
  ])("enforces transferred-booking edit authorization", (session, allowed) => {
    expect(canEditTransferredPurchaseBooking(session)).toBe(allowed);
  });

  it("blocks a completed transfer but permits interrupted reconciliation or an approved edit", () => {
    expect(isPurchaseBookingTransferLocked({ ledger_posting_status: "posted", is_edited_since_transfer: false })).toBe(true);
    expect(isPurchaseBookingTransferLocked({ ledger_posting_status: "draft", is_edited_since_transfer: false })).toBe(false);
    expect(isPurchaseBookingTransferLocked({ ledger_posting_status: "posted", is_edited_since_transfer: true })).toBe(false);
  });
});
