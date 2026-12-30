import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { buildPurchaseBookingReport } from "@/lib/purchases/booking-report";
import { PurchaseBookingStep4View } from "@/features/purchases/components/purchase-booking-step4-view";
import { PurchaseBookingStep5View } from "@/features/purchases/components/purchase-booking-step5-view";

const SAMPLE_ORDER = {
  id: "6418a817-a0fd-4a51-99d4-49b276d634d8",
  purchase_order_no: "AE-001-0005",
  purchase_contract_no: "DS-2026-0079",
  ledger_posting_status: "draft",
  payment_status: "pending",
  currency_code: "PKR",
  payment_currency: "AED",
  exchange_rate: "77.00000000",
  form_data: {
    form: {
      operator: "/",
      billNo: "DUBAI-0005",
      purchaseDate: "2026-12-01",
      shipmentType: "By Road",
      paymentType: "Credit",
      branchName: "Dubai City Branch",
      branchCode: "ARE-AEDU-001",
      purchaseAccountNo: "AE-AEDU-PS-001",
      purchaseAccountName: "Al Ras Purchase & Sales",
      purchaseCompanyName: "Damaan General Trading L.L.C",
      salesAccountNo: "AE-AEDU-C-008",
      salesAccountName: "Haji Asmatullah",
      loadingCountry: "Afghanistan",
      loadingPort: "Nimroz Border",
      loadingDate: "2026-12-10",
      receivedCountry: "United Arab Emirates",
      receivedPort: "Hamriyah Port",
      loadingReport: "4 containers loading via Nimroz Border.",
      paymentReport: "Credit terms at ÷ 77 PKR/AED.",
      quantityReport: "2,160 BAGS Black Matpe, net 108 MT.",
      remarks: "Purchase contract confirmed.",
    },
    goodsEntries: [
      {
        goodsName: "Black Matpe",
        size: "250g",
        brand: "DGT",
        hsCode: "071331",
        origin: "Afghanistan",
        qtyNo: 2160,
        qtyName: "BAGS",
        coursePrice: 187.5,
        totalAmount: 20250000,
        grossWeight: 108000,
        netWeight: 108000,
        exchangeRate: 77,
        op: "/",
      },
    ],
    totals: {
      totalQty: 2160,
      totalGross: 108000,
      totalNet: 108000,
      grandPrimaryFinal: 20250000,
      grandFinal: 262987.01,
    },
  },
};

const BASE_META = {
  countryName: "UAE",
  countryIso2: "AE",
  mainBranchName: "Dubai Main Branch",
  cityBranchName: "Dubai City Branch",
  branchCode: "ARE-AEDU-001",
  userName: "Super Admin",
  userRole: "super_admin",
  department: "Purchase & Sales",
  purchaseCurrency: "PKR",
  salesCurrency: "PKR",
};

describe("Step 4 & Step 5 Redesigned Purchase Views", () => {
  it("renders Step 4 Reports view with sidebar, 4 cards, goods table, 3 card editors, and Final Contract editor", () => {
    const data = buildPurchaseBookingReport(SAMPLE_ORDER, { userName: "Super Admin", userRole: "super_admin" });
    const onSaveRemark = vi.fn(async () => true);
    const onNext = vi.fn();

    render(
      <PurchaseBookingStep4View
        orderId={SAMPLE_ORDER.id}
        data={data}
        meta={BASE_META}
        lang="en"
        formValues={SAMPLE_ORDER.form_data.form}
        brandingScope={{}}
        onUpdateFormFields={vi.fn()}
        onSaveRemark={onSaveRemark}
        onSaveAllRemarks={vi.fn(async () => true)}
        onSaveBooking={vi.fn()}
        onConfirmVerify={vi.fn()}
        onNext={onNext}
        onBackToEdit={vi.fn()}
      />
    );

    expect(screen.getByTestId("step-card-bill")).toBeTruthy();
    expect(screen.getByTestId("step-card-dr")).toBeTruthy();
    expect(screen.getByTestId("step-card-cr")).toBeTruthy();
    expect(screen.getByTestId("step4-report-status")).toBeTruthy();
    expect(screen.getByText("Black Matpe")).toBeTruthy();
    expect(screen.getByText("Final Contract & Purchase Report (Full Report)")).toBeTruthy();

    fireEvent.click(screen.getByTestId("step4-top-next"));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("renders Step 5 Final Verification view with Business Roznamcha links, Action History, and disabled Transfer when posted", () => {
    const postedOrder = { ...SAMPLE_ORDER, ledger_posting_status: "posted" };
    const data = buildPurchaseBookingReport(postedOrder, { userName: "Super Admin", userRole: "super_admin" });

    render(
      <PurchaseBookingStep5View
        orderId={SAMPLE_ORDER.id}
        data={data}
        meta={BASE_META}
        lang="en"
        brandingScope={{}}
        isTransferred={true}
        roznamchaDetails={{
          drRoznamchaNo: "ROZ-00000008",
          crRoznamchaNo: "ROZ-00000009",
          transferAt: "2026-12-01T19:25:25.352Z",
          transferredBy: "Super Admin (Global Group)",
        }}
        actionHistory={[
          { action: "purchase_booking.edit", actorName: "Super Admin", createdAt: "2026-12-01T06:16:47.324Z" },
        ]}
        onBackToEdit={vi.fn()}
        onConfirmVerify={vi.fn()}
        onTransfer={vi.fn()}
      />
    );

    expect(screen.getByText("Step 5 – Final Verification")).toBeTruthy();
    expect(screen.getByText("Business Roznamcha")).toBeTruthy();
    expect(screen.getByText("ROZ-00000008").closest("a")?.getAttribute("href")).toContain("ROZ-00000008");
    expect(screen.getByText("ROZ-00000009").closest("a")?.getAttribute("href")).toContain("ROZ-00000009");
    expect(screen.getByRole("heading", { name: "Final Contract Report" })).toBeTruthy();
    expect(screen.getByText("Purchase contract confirmed.")).toBeTruthy();
    expect(screen.queryByText("Verified", { exact: true })).toBeNull();
    const status = within(screen.getByTestId("step5-status"));
    expect(status.getByText("Super Admin (Global Group)")).toBeTruthy();
    const transferSummary = within(screen.getByTestId("step5-transfer-summary"));
    expect(transferSummary.getByText("ROZ-00000008")).toBeTruthy();
    expect(transferSummary.getByText("ROZ-00000009")).toBeTruthy();
    const history = within(screen.getByTestId("step5-history"));
    expect(history.getByTestId("step5-edit-count").textContent).toMatch(/1/);

    const transferBtn = screen.getByTestId("step5-top-transfer") as HTMLButtonElement;
    expect(transferBtn.disabled).toBe(true);
  });

  it("renders RTL direction cleanly for Urdu/Arabic/Farsi/Pashto", () => {
    const data = buildPurchaseBookingReport(SAMPLE_ORDER, { userName: "Super Admin", userRole: "super_admin" });
    for (const lang of ["ur", "ar", "fa", "ps"] as const) {
      const { container, unmount } = render(
        <PurchaseBookingStep4View
          orderId={SAMPLE_ORDER.id}
          data={data}
          meta={BASE_META}
          lang={lang}
          formValues={SAMPLE_ORDER.form_data.form}
          brandingScope={{}}
          onUpdateFormFields={vi.fn()}
          onSaveRemark={vi.fn(async () => true)}
          onSaveAllRemarks={vi.fn(async () => true)}
          onSaveBooking={vi.fn()}
          onConfirmVerify={vi.fn()}
          onNext={vi.fn()}
          onBackToEdit={vi.fn()}
        />
      );
      expect((container.firstElementChild as HTMLElement).getAttribute("dir")).toBe("rtl");
      unmount();
    }
  });
});

it("a posted bill: an administrator opens a report, writes it and saves it; everyone else only reads it", async () => {
  const data = buildPurchaseBookingReport({ ...SAMPLE_ORDER, ledger_posting_status: "posted" }, { userName: "A", userRole: "super_admin" });
  expect(data.locked).toBe(true);
  const save = vi.fn(async () => true);
  const view = (admin: boolean) => (
    <PurchaseBookingStep4View orderId={SAMPLE_ORDER.id} data={data} meta={BASE_META} lang="en" formValues={SAMPLE_ORDER.form_data.form} brandingScope={{}} canEditPosted={admin}
      onUpdateFormFields={vi.fn()} onSaveRemark={save} onSaveAllRemarks={vi.fn(async () => true)} onSaveBooking={vi.fn()} onConfirmVerify={vi.fn()} onNext={vi.fn()} onBackToEdit={vi.fn()} />
  );
  const { rerender } = render(view(false));
  fireEvent.click(screen.getByTestId("remark-open-loading"));
  expect(screen.getByTestId("report-window-text")).toBeTruthy();
  expect(screen.queryByTestId("report-window-save")).toBeNull();
  rerender(view(true));
  // opens to read; the Edit button inside turns on the writing box
  fireEvent.click(screen.getByTestId("report-window-edit"));
  fireEvent.change(screen.getByTestId("report-window-input"), { target: { value: "Loaded at Chaman." } });
  fireEvent.click(screen.getByTestId("report-window-save"));
  expect(save).toHaveBeenCalledWith("loading", "Loaded at Chaman.");
  expect(await screen.findByTestId("report-posted-note")).toBeTruthy();
});

it("Step 5: a booking entered from a scanned contract opens Transfer & Post only after the original contract is downloaded", async () => {
  window.localStorage.clear();
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, data: { documents: [
    { jobId: "j1", jobNo: "DI-2026-00001", filename: "contract.pdf", downloadUrl: "/api/erp/document-intelligence/j1/file?download=1" },
  ] } }), { status: 200, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fetchMock);
  const onTransfer = vi.fn();
  const data = buildPurchaseBookingReport(SAMPLE_ORDER, { userName: "Super Admin", userRole: "super_admin" });
  render(
    <PurchaseBookingStep5View orderId={SAMPLE_ORDER.id} data={data} meta={BASE_META} lang="en" brandingScope={{}}
      isTransferred={false} roznamchaDetails={{}} actionHistory={[]}
      onBackToEdit={vi.fn()} onConfirmVerify={vi.fn()} onTransfer={onTransfer} />
  );
  const download = await screen.findByTestId("step5-download-contract");
  expect(screen.getByTestId("step5-download-required")).toBeTruthy();
  expect((screen.getByTestId("step5-top-transfer") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(download);
  expect((screen.getByTestId("step5-top-transfer") as HTMLButtonElement).disabled).toBe(false);
  expect(window.localStorage.getItem(`pbk_contract_downloaded_${SAMPLE_ORDER.id}`)).toBe("1");
  vi.unstubAllGlobals();
});
