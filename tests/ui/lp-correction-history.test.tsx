import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PostedNextPanel } from "@/features/purchases/components/local-purchase-wizard-panels";

vi.stubGlobal("React", React);
afterEach(() => cleanup());

describe("Local Purchase — edits of a posted bill are counted and listed", () => {
  it("shows \"Edited 2 times\" and each edit with the accounts that moved", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ ok: true, data: {
      stage: "posted", status: "posted", transferredForReviewAt: "2026-12-12T21:16:00Z", transferredBy: "Admin", postedAt: "2026-12-12T21:17:00Z", postedBy: "Admin",
      bookingSerials: { journal: "LP-JRN-00000004", country: null, branch: null, debit: null, credit: null },
      roznamcha: { id: "r", voucherNo: "V", journalNo: null, path: null, debitSerial: "ROZ-5", creditSerial: "ROZ-6", superAdminSerial: null, amount: 357000, currency: "AED" },
      generalLedger: null, payments: [], loading: { shippingMode: null, loadingStatus: null, warehouseTransferStatus: null, exportStatus: null }, voucherLines: [],
      corrections: [
        { no: 1, at: "2026-12-15T08:00:00Z", by: "Admin", reason: "wrong customer", before: { purchaseAccountNo: "AE-WH-1", salesAccountNo: "AE-PS-1", amount: 357000 }, after: { purchaseAccountNo: "AE-WH-1", salesAccountNo: "AE-C-6", amount: 357000 } },
        { no: 2, at: "2026-12-15T09:00:00Z", by: "Admin", reason: "warehouse", before: { purchaseAccountNo: "AE-WH-1", salesAccountNo: "AE-C-6", amount: 357000 }, after: { purchaseAccountNo: "AE-PS-1", salesAccountNo: "AE-C-6", amount: 357000 } },
      ],
    } }) })));
    render(<PostedNextPanel lang="en" purchaseId="p1" refreshKey={0} billNo="LP-JRN-00000004" amount={357000} currency="AED" conditionLabel="Credit" payable={357000}
      paymentHref={null} loadingHref={null} loadingLabel="" onPrint={() => undefined} onViewVoucher={null} onBackToRegister={() => undefined} />);
    expect((await screen.findByTestId("lpw-edit-count")).textContent).toContain("Edited 2 times");
    expect(screen.getByText("Bill edited 1")).toBeTruthy();
    expect(screen.getByText(/CR AE-PS-1 → AE-C-6/)).toBeTruthy();
    expect(screen.getByText(/DR AE-WH-1 → AE-PS-1/)).toBeTruthy();
  });
});
