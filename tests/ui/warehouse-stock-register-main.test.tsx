import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WarehouseStockRegisterPage from "@/app/dashboard/stock/warehouse-register/page";

const { language, fetchRegister, printReport } = vi.hoisted(() => ({
  language: { current: "en" },
  fetchRegister: vi.fn(),
  printReport: vi.fn(),
}));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => language.current }));
vi.mock("@/lib/reports/universal-print-engine", () => ({ openUniversalPrintReport: printReport }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const booking = {
  key: "booking:original-1",
  billType: "booking",
  billId: "original-1",
  purchaseNo: "PO-0001",
  manualNo: "",
  purchaseDate: "2026-12-09",
  countryName: "UAE",
  branch: "DAMAAN Dubai",
  mainBranchCode: "UAE",
  cityBranchCode: "DXB",
  serials: { superAdmin: "01", country: "02", branch: "03", entry: "04" },
  buyerAccount: { name: "Stock buyer", number: "" },
  supplierAccount: { name: "Stock supplier", number: "" },
  goodsNames: ["Walnut", "Pistachio"],
  unit: "",
  qty: 2503,
  gross: 26000,
  net: 25500,
  loadedQty: 7,
  loadedGross: 70,
  loadedNet: 65,
  loadingDate: "2026-12-09",
  remaining: 2503,
  remainingGross: 26000,
  remainingNet: 25500,
  entries: [{ id: "entry-carton", unit: "Carton", qty: 2500 }, { id: "entry-bag", unit: "Bag", qty: 3 }].map((item, i) => ({
    ...item, entryNo: `Entry ${i + 1}`, loadingDate: "", goodsName: "Walnut", brand: "—", size: "—",
    lot: "Lot", lotName: "Lot", lotNo: "Lot", gross: 0, net: 0, loadedQty: 0, loadedGross: 0,
    loadedNet: 0, destination: "DAMAAN", remaining: item.qty, remainingGross: 0, remainingNet: 0, status: "available",
  })),
  movements: [
    { id: "lane:record-1", kind: "loading", refNo: "LOAD-0001", qty: 7, unit: "Carton" },
    { id: "stock:move-1", kind: "transfer", refNo: "ST-0001", qty: 2, unit: "Carton" },
    { id: "goods:move-2", kind: "transfer", refNo: "GT-0002", qty: 2, unit: "Carton" },
  ].map((m) => ({ ...m, date: "", goodsName: "Walnut", brand: "—", size: "—", lot: "—", gross: 0, net: 0, category: "warehouse", destination: "DAMAAN", status: "completed", sourceId: null })),
  salesCount: 4,
};
const registerStockByUnit = [
  { unit: "Carton", onHand: 2500, reserved: 0, loading: 7, remaining: 0, available: 2500 },
  { unit: "Bag", onHand: 3, reserved: 0, loading: 0, remaining: 0, available: 3 },
];
const response = (data: Record<string, unknown>) => ({
  ok: true, json: async () => ({ ok: true, data }),
});
const baseData = {
  role: "super_admin",
  registerRoleOptions: ["super_admin", "country_admin"],
  registerContext: { userName: "Signed-in User", countryName: "UAE", mainBranchName: "UAE HQ", branchName: "Dubai Office" },
  registerGroups: [{ id: "UAE", label: "United Arab Emirates", bills: 1, available: [{ unit: "Carton", quantity: 2500 }, { unit: "Bag", quantity: 3 }] }],
  registerStockByUnit,
  purchases: [booking],
  destinations: [],
};

describe("Warehouse Stock Register (main page)", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("fetch", fetchRegister);
    fetchRegister.mockReset();
    printReport.mockReset();
    language.current = "en";
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("shows the authenticated context, country summary and separate units in the register and its print", async () => {
    fetchRegister.mockResolvedValue(response(baseData));
    render(<WarehouseStockRegisterPage />);
    // Owner-approved card design: purchase stock details · destination & re-export · role-based places list
    expect(await screen.findByText("Purchase Stock Details")).toBeTruthy();
    expect(screen.getByText("Destination & Re-export Stock")).toBeTruthy();
    const groupTable = screen.getByText("BILLS + AVAILABLE STOCK").closest("section")!;
    expect(within(groupTable).getByText("United Arab Emirates")).toBeTruthy();
    expect(within(groupTable).getAllByText(/2,500 Carton.*3 Bag|3 Bag.*2,500 Carton/i)).toHaveLength(1);
    expect(screen.queryByText(/2,503/)).toBeNull();
    fireEvent.click(screen.getByTestId("wsr-more"));
    fireEvent.click(await screen.findByRole("button", { name: "Print" }));
    expect(printReport.mock.calls[0]?.[0].totals.qty).toMatch(/3 Bag.*2,500 Carton/i);
  });

  it("switches only to server-granted scopes and does not show broad rows while the narrow request is in flight", async () => {
    let complete: (data: unknown) => void = () => undefined;
    fetchRegister.mockResolvedValueOnce(response(baseData)).mockImplementationOnce(() => new Promise((resolve) => { complete = resolve; }));
    render(<WarehouseStockRegisterPage />);
    const country = await screen.findByRole("button", { name: "COUNTRY ADMIN" });
    expect((screen.getByRole("button", { name: "BRANCH ADMIN" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "BRANCH ADMIN" }));
    expect(fetchRegister).toHaveBeenCalledTimes(1);
    fireEvent.click(country);
    expect(screen.queryByText("United Arab Emirates")).toBeNull();
    expect(screen.queryByText("PO-0001")).toBeNull();
    await waitFor(() => expect(fetchRegister).toHaveBeenCalledWith("/api/erp/stock/warehouse-register?lang=en&viewRole=country_admin", expect.anything()));
    complete(response({ ...baseData, role: "country_admin", purchases: [], registerGroups: [{ id: "branch-1", label: "Al Ras", bills: 0, available: [{ unit: "Carton", quantity: null }] }] }));
    expect(await screen.findByText("Al Ras")).toBeTruthy();
    expect(screen.getByRole("button", { name: "COUNTRY ADMIN" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("United Arab Emirates")).toBeNull();
  });

  it("opens accessible portal menus and points each real movement at its own View/Print URL", async () => {
    fetchRegister.mockResolvedValue(response(baseData));
    const { container } = render(<WarehouseStockRegisterPage />);
    const billMenu = await screen.findByRole("button", { name: "ACTIONS: PO-0001" });
    fireEvent.click(billMenu);
    const billDialog = await screen.findByRole("dialog", { name: "ACTIONS: PO-0001" });
    expect(container.contains(billDialog)).toBe(false);
    expect(within(billDialog).getByRole("link", { name: "VIEW BILL DETAIL" }).getAttribute("href")).toContain("kind=bill&type=booking&id=original-1#bill-details");
    expect(within(billDialog).getByRole("link", { name: "LOADING ENTRIES 1" }).getAttribute("href")).toMatch(/#loading$/);
    expect(within(billDialog).getByRole("link", { name: "TRANSFER HISTORY 2" }).getAttribute("href")).toMatch(/#transfers$/);
    expect(within(billDialog).getByRole("link", { name: "SALES ENTRIES 4" }).getAttribute("href")).toMatch(/#sales$/);
    expect(within(billDialog).getByRole("link", { name: "REMAINING BALANCE" }).getAttribute("href")).toMatch(/#remaining$/);
    fireEvent.keyDown(billDialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    for (const [ref, path] of [["LOAD-0001", "kind=loading&id=record-1"], ["ST-0001", "kind=transfer&id=move-1"], ["GT-0002", "kind=goods_transfer&id=move-2"]]) {
      fireEvent.click(screen.getByRole("button", { name: `ACTIONS: ${ref}` }));
      const dialog = await screen.findByRole("dialog", { name: `ACTIONS: ${ref}` });
      expect(within(dialog).getByRole("link", { name: "VIEW" }).getAttribute("href")).toContain(path);
      expect(within(dialog).getByRole("link", { name: "PRINT" }).getAttribute("href")).toContain(`${path}&print=1`);
      fireEvent.keyDown(dialog, { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
  });

  it.each([["en", "ltr", "Purchase Stock Details"], ["ur", "rtl", "خریداری اسٹاک کی تفصیل"], ["ar", "rtl", "تفاصيل مخزون الشراء"], ["fa", "rtl", "جزئیات موجودی خرید"], ["ps", "rtl", "د پېر زېرمې جزئیات"]])(
    "renders the register and role-based panels in %s", async (lang, direction, heading) => {
      language.current = lang;
      fetchRegister.mockResolvedValue(response({ ...baseData, role: "branch_admin", registerRoleOptions: ["branch_admin"], registerCoverage: { userAvailabilityIsManagedOnly: true }, registerGroups: [
        { id: "confirmed-owner", label: "Branch User", bills: 1, available: [{ unit: "Carton", quantity: null }] }
      ] }));
      const { container } = render(<WarehouseStockRegisterPage />);
      expect(await screen.findByText(heading)).toBeTruthy();
      expect(container.firstElementChild?.getAttribute("dir")).toBe(direction);
      const userRow = screen.getByText("Branch User").closest("li")!;
      expect(userRow.textContent).toContain("—");
      expect(userRow.textContent).not.toContain("2,500");
    }
  );
});
