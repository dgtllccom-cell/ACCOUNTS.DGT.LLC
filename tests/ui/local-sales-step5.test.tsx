import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { LocalSalesStep5 } from "@/features/sales/components/local-sales-step5";

vi.stubGlobal("React", React);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.stubGlobal("React", React); });

describe("Local Sales Step 5 (owner-approved design) — read-only, from posting-history", () => {
  it("shows the Roznamcha DR / CR serials, the voucher lines balanced and the next actions", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ ok: true, data: {
      posted: true, salesOrderNo: "SO-00000012",
      roznamcha: { id: "r", voucherNo: "V-12", postedAt: "2026-12-18T11:40:00Z", userName: "asmatullah abdullah", debitSerial: "ROZ-91", creditSerial: "ROZ-92", superAdminSerial: "SA-63", countrySerial: "C-12", branchSerial: "B-9" },
      voucherLines: [
        { side: "debit", serial: "ROZ-91", accountCode: "AE-C-6", accountName: "Customer", narration: "DR", debit: 126000, credit: 0, currency: "AED" },
        { side: "credit", serial: "ROZ-92", accountCode: "AE-PS-1", accountName: "Sales", narration: "CR", debit: 0, credit: 126000, currency: "AED" },
      ],
    } }) })));
    render(<LocalSalesStep5 lang="en" orderId="o1" billNo="SO-00000012" total={126000} currency="AED" conditionLabel="Cash pay · Cash"
      branchName="Dubai City Branch" debitName="AE-C-6 · Customer" creditName="AE-PS-1 · Sales" payHref="/pay" deliveryHref="/deliver" deliveryLabel="Warehouse transfer"
      onPrint={() => undefined} onViewBill={() => undefined} registerHref="/reg"><div data-testid="bill">bill</div></LocalSalesStep5>);
    const roz = within(await screen.findByTestId("ls-step5-roz"));
    expect(await roz.findByText("ROZ-91")).toBeTruthy();
    expect(roz.getByText("ROZ-92")).toBeTruthy();
    expect(screen.getByText("Balanced")).toBeTruthy();
    expect(screen.getByTestId("bill")).toBeTruthy();
    expect(screen.getByTestId("ls-step5-pay").getAttribute("href")).toBe("/pay");
    expect(screen.getByTestId("ls-step5-status").textContent).toContain("Dubai City Branch");
  });
});
