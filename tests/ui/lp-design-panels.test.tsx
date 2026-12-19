import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { GoodsTable, PostedNextPanel } from "@/features/purchases/components/local-purchase-wizard-panels";

vi.stubGlobal("React", React);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.stubGlobal("React", React); });

const HISTORY = {
  stage: "posted", status: "posted", transferredForReviewAt: "2026-12-14T11:25:00Z", transferredBy: "Super Admin", postedAt: "2026-12-14T11:26:00Z", postedBy: "Super Admin",
  bookingSerials: { journal: "LP-JRN-00000040", country: "LP-CTY-00000040", branch: "LP-BR-00000022", debit: null, credit: null },
  roznamcha: { id: "r", voucherNo: "LP-ROZ-40", journalNo: null, path: "/dashboard/roznamcha/r", debitSerial: "ROZ-00000032", creditSerial: "ROZ-00000033", superAdminSerial: "SA-00000041", amount: 357210, currency: "AED" },
  generalLedger: null, payments: [], loading: { shippingMode: "Loading", loadingStatus: "completed", warehouseTransferStatus: null, exportStatus: null }, voucherLines: [], corrections: [],
};

describe("Local Purchase design (approved 18 Dec 2026) — display only", () => {
  it("Step 5 shows the side panel (when / where / by, DR / CR, history) and Edit this bill; the bill goes in the main column", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ ok: true, data: HISTORY }) })));
    const onEdit = vi.fn();
    render(
      <PostedNextPanel lang="en" purchaseId="p1" refreshKey={0} billNo="LP-JRN-00000040" amount={357210} currency="AED" conditionLabel="Credit" payable={357210}
        paymentHref="/pay" loadingHref="/load" loadingLabel="Loading by Truck" onPrint={() => undefined} onViewVoucher={null} onBackToRegister={() => undefined}
        branchName="UAE Main Branch" branchCode="ARE-MAIN-001" onEditBill={onEdit}>
        <div data-testid="bill-cards">cards</div>
      </PostedNextPanel>,
    );
    const status = within(await screen.findByTestId("lpw-step5-status"));
    expect(status.getByText("UAE Main Branch")).toBeTruthy();
    expect(status.getByText("ARE-MAIN-001")).toBeTruthy();
    const roz = within(screen.getByTestId("lpw-step5-roz-side"));
    expect(roz.getByText("ROZ-00000032")).toBeTruthy();
    expect(roz.getByText("ROZ-00000033")).toBeTruthy();
    expect(screen.getByTestId("lpw-edit-count").textContent).toContain("Edited 0 times");
    expect(screen.getByTestId("bill-cards")).toBeTruthy();
    fireEvent.click(screen.getByTestId("lpw-edit-posted-step5"));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("Step 5 has no Edit button when the user may not correct a posted bill", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ ok: true, data: HISTORY }) })));
    render(
      <PostedNextPanel lang="en" purchaseId="p1" refreshKey={0} billNo="LP-JRN-00000040" amount={1} currency="AED" conditionLabel="Credit" payable={1}
        paymentHref={null} loadingHref={null} loadingLabel="" onPrint={() => undefined} onViewVoucher={null} onBackToRegister={() => undefined} onEditBill={null} />,
    );
    await screen.findByTestId("lpw-step5-status");
    expect(screen.queryByTestId("lpw-edit-posted-step5")).toBeNull();
  });

  it("goods rows open Edit / Delete from the ⋮ menu", async () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(<GoodsTable lang="en" currency="AED" onEdit={onEdit} onDelete={onDelete}
      items={[{ id: "a", goodsName: "Pistachio Kernel", quantityCount: 324, quantityName: "Cartons", totalGrossWeight: 3304.8, netWeight: 3240, purchaseRate: 105, purchaseCost: 340200, finalCost: 357210 }]} />);
    expect(screen.queryByTestId("lpw-goods-edit")).toBeNull();
    fireEvent.click(screen.getByTestId("lpw-goods-menu-0"));
    fireEvent.click(await screen.findByTestId("lpw-goods-edit"));
    expect(onEdit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("lpw-goods-menu-0"));
    fireEvent.click(await screen.findByTestId("lpw-goods-delete"));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});
