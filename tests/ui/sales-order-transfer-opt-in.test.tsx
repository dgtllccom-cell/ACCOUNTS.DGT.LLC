// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SalesOrderManagementDashboard } from "@/features/sales/components/sales-order-management-dashboard";

const { apiGet, apiPatch, push, exportRows, printOrder, invoiceView, tradeDocs } = vi.hoisted(() => ({ apiGet: vi.fn(), apiPatch: vi.fn(), push: vi.fn(), exportRows: vi.fn(), printOrder: vi.fn(), invoiceView: vi.fn(), tradeDocs: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/api/client", () => ({ apiGet, apiPatch }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/lib/hooks/use-erp-scope", () => ({ useErpScope: () => ({ isSuperAdmin: true }) }));
vi.mock("@/lib/purchase-ui/use-usd-rates", () => ({ useUsdRates: () => ({}) }));
vi.mock("@/lib/reports/open-sales-a4-report-window", () => ({ openSalesA4ReportWindow: printOrder }));
vi.mock("@/components/invoices/invoice-document-view", () => ({
  InvoiceDocumentView: (props: { title: string; onClose: () => void }) => {
    invoiceView(props);
    return <div role="dialog" aria-label={props.title}><button onClick={props.onClose}>Close invoice</button></div>;
  },
}));
vi.mock("@/features/reports/components/trade-document-center", () => ({ TradeDocumentCenter: (props: { onClose: () => void }) => { tradeDocs(props); return <button onClick={props.onClose}>Close documents</button>; } }));
vi.mock("@/components/reports/journal-print-button", () => ({
  JournalPrintButton: ({ fetchFullData }: { fetchFullData: () => Promise<unknown> }) =>
    <button onClick={() => { void fetchFullData().then(exportRows); }}>Export all</button>,
}));
vi.mock("@/features/expenses/components/add-expense-bill-button", () => ({ AddExpenseBillButton: () => <button>Add Expense Bill</button> }));
vi.mock("@/components/purchase-ui/purchase-page-top", () => ({
  PurchasePageTop: ({ title, onOpenFilters, menu }: { title: string; onOpenFilters: () => void; menu: React.ReactNode }) => <header>
    <h1>{title}</h1><button onClick={onOpenFilters}>Open filters</button>{menu}
  </header>,
}));
vi.mock("@/components/purchase-ui/advanced-register-search", () => ({
  AdvancedRegisterSearch: ({ open, onApply }: { open: boolean; onApply: (v: Record<string, string>) => void }) =>
    open ? <button onClick={() => onApply({ bookingNo: "SB-0042", bookingDate: "2026-11-25", originPort: "Jebel Ali", goods: "Walnuts", lot: "Lot-14", account: "A-14", currency: "AED", paymentType: "Credit", paymentStatus: "pending" })}>Apply advanced</button> : null,
}));

const posted = {
  id: "order-1", sales_order_no: "SB-0042", sales_status: "pending", ledger_posting_status: "posted",
  order_total: 367.25, currency_code: "AED", original_currency_code: "USD", total_goods_original: 100, quantity: 1,
  paid_amount: 0, total_weight: 20, exchange_rate: 3.6725, order_date: "2026-11-25",
  form_data: { form: { salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.6725, loadingPort: "Jebel Ali" } },
};

describe("Sales Transfer is an opt-in lane on the existing register", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    apiGet.mockReset();
    apiPatch.mockReset();
    invoiceView.mockClear();
    tradeDocs.mockClear();
    printOrder.mockClear();
    push.mockReset();
    exportRows.mockReset();
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("leaves the default management UI and list query in place", async () => {
    apiGet.mockResolvedValue({ salesOrders: [posted] });
    render(<SalesOrderManagementDashboard />);
    expect(screen.getByRole("heading", { name: "Sales Order Management" })).toBeTruthy();
    expect(await screen.findByText("SB-0042")).toBeTruthy();
    expect(apiGet).toHaveBeenCalledWith("/api/erp/sales/orders?");
    expect(screen.queryByRole("button", { name: "View" })).toBeNull();
  });

  it("uses the existing scoped sales list and shows only the requested invoice source", async () => {
    apiGet.mockResolvedValue({ salesOrders: [posted, {
      ...posted, id: "order-local", sales_order_no: "LS-0043",
      form_data: { form: { saleSource: "local" } },
    }] });
    render(<SalesOrderManagementDashboard templateSource="local" />);
    expect(await screen.findByText("LS-0043")).toBeTruthy();
    expect(screen.queryByText("SB-0042")).toBeNull();
    expect(apiGet).toHaveBeenCalledWith("/api/erp/sales/orders?");
    fireEvent.click(screen.getByRole("button", { name: "Actions: LS-0043" }));
    expect(await screen.findByRole("button", { name: "Invoice Templates" })).toBeTruthy();
  });

  it("adds a review action on an unposted completed booking without changing its default lane", async () => {
    apiGet.mockResolvedValue({ salesOrders: [{ ...posted, ledger_posting_status: "draft" }] });
    render(<SalesOrderManagementDashboard />);
    fireEvent.click(await screen.findByRole("button", { name: "Actions: SB-0042" }));
    fireEvent.click(await screen.findByRole("button", { name: "View", exact: true }));
    expect(push).toHaveBeenCalledWith("/dashboard/sales/sales-order/view?id=order-1&transfer=1");
    expect(apiGet).toHaveBeenCalledWith("/api/erp/sales/orders?");
  });

  it("keeps the two status buttons outside the menu and opens a copy of the selected invoice without posting", async () => {
    const draft = { ...posted, id: "draft", sales_order_no: "SB-0100", sales_status: "draft" };
    const confirmed = { ...posted, id: "confirmed", sales_order_no: "SB-0101", sales_status: "Confirmed" };
    const finalized = { ...posted, id: "closed", sales_order_no: "SB-0102", sales_status: "Finalized" };
    apiGet.mockResolvedValue({ salesOrders: [draft, confirmed, finalized] });
    render(<SalesOrderManagementDashboard />);
    expect(await screen.findByRole("button", { name: "Confirm Booking" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Finalize & Post GL" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Actions: SB-010/ })).toHaveLength(3);
    expect(screen.queryByText(/Correct Translations/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Invoice Duplicate" })).toBeNull();
    const trigger = screen.getByRole("button", { name: "Actions: SB-0101" });
    fireEvent.click(trigger);
    expect(await screen.findByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add Expense Bill" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Print Sales Order" })).toBeTruthy();
    const dialog = screen.getByRole("dialog", { name: "Actions" });
    expect(Array.from(dialog.querySelectorAll("button")).at(-1)?.textContent).toContain("Invoice Duplicate");
    fireEvent.click(screen.getByRole("button", { name: "Invoice Duplicate" }));
    expect(await screen.findByRole("dialog", { name: "Invoice Duplicate · SB-0101" })).toBeTruthy();
    expect(invoiceView).toHaveBeenCalledWith(expect.objectContaining({ record: expect.objectContaining({ id: "confirmed" }), source: "sales_order" }));
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(apiPatch).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Close invoice" }));
    fireEvent.click(screen.getByRole("button", { name: "Actions: SB-0102" }));
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Invoice Templates" }));
    expect(tradeDocs).toHaveBeenCalledWith(expect.objectContaining({ record: expect.objectContaining({ id: "closed" }) }));
  });

  it("uses the same table, scoped server search and existing report route for transferred bills", async () => {
    apiGet.mockResolvedValue({ salesOrders: [posted] });
    render(<SalesOrderManagementDashboard transferOnly />);
    expect(await screen.findByText("SB-0042")).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
    expect(apiGet).toHaveBeenCalledWith(expect.stringContaining("transferred=1"));
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    expect(push).toHaveBeenCalledWith("/dashboard/sales/sales-order/view?id=order-1&transfer=1");
    fireEvent.click(screen.getByRole("button", { name: "Open filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply advanced" }));
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith(expect.stringMatching(/q=SB-0042.*searchField=booking.*bookingDate=2026-11-25.*originPort=Jebel\+Ali.*goods=Walnuts.*lot=Lot-14.*account=A-14.*currency=AED.*paymentType=Credit.*paymentStatus=pending/)));
  });

  it("opens and returns from a later page without duplicating rows, and resets paging for a new filter", async () => {
    const cursor = "2026-11-25T08:15:20.123456Z~c4e61e96-0191-43da-9568-d32d9d913039";
    const second = { ...posted, id: "order-2", sales_order_no: "SB-0099" };
    apiGet.mockImplementation(async (url: string) => {
      const params = new URL(url, "http://localhost").searchParams;
      if (params.has("q")) return { salesOrders: [posted], nextOffset: null };
      if (params.get("offset") === "100") {
        expect(params.get("cursor")).toBe(cursor);
        return { salesOrders: [second], nextOffset: null };
      }
      return { salesOrders: [posted], nextOffset: 100, nextCursor: cursor };
    });
    render(<SalesOrderManagementDashboard transferOnly />);
    fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
    expect(await screen.findByText("SB-0099")).toBeTruthy();
    expect(screen.queryByText("SB-0042")).toBeNull();
    expect((screen.getByRole("button", { name: "Next page" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(await screen.findByText("SB-0042")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(await screen.findByText("SB-0099")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply advanced" }));
    expect(await screen.findByText("SB-0042")).toBeTruthy();
    const lastUrl = apiGet.mock.calls.at(-1)?.[0];
    expect(lastUrl).toContain("bookingDate=2026-11-25");
    expect(lastUrl).not.toContain("offset=100");
  });

  it("ignores a stale page result after new filters finish", async () => {
    type Result = { salesOrders: typeof posted[]; nextOffset: number | null };
    let finish: (result: Result) => void = () => undefined;
    const second = { ...posted, id: "order-2", sales_order_no: "SB-0099" };
    apiGet.mockImplementation((url: string) => {
      const params = new URL(url, "http://localhost").searchParams;
      if (params.has("q")) return Promise.resolve({ salesOrders: [posted], nextOffset: null });
      if (params.get("offset") === "100") return new Promise<Result>(resolve => { finish = resolve; });
      return Promise.resolve({ salesOrders: [posted], nextOffset: 100 });
    });
    render(<SalesOrderManagementDashboard transferOnly />);
    fireEvent.click(await screen.findByRole("button", { name: "Next page" }));
    fireEvent.click(screen.getByRole("button", { name: "Open filters" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply advanced" }));
    expect(await screen.findByText("SB-0042")).toBeTruthy();
    await act(async () => finish({ salesOrders: [second], nextOffset: 200 }));
    expect(screen.queryByText("SB-0099")).toBeNull();
    expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
  });

  it("walks all scoped result pages when exporting, de-duplicating a shifted row", async () => {
    const second = { ...posted, id: "order-2", sales_order_no: "SB-0099" };
    apiGet.mockImplementation(async (url: string) => {
      const params = new URL(url, "http://localhost").searchParams;
      if (params.get("limit") !== "200") return { salesOrders: [posted], nextOffset: 100 };
      expect(params.get("transferred")).toBe("1");
      return params.get("offset") === "200"
        ? { salesOrders: [posted, second], nextOffset: null }
        : { salesOrders: [posted], nextOffset: 200 };
    });
    render(<SalesOrderManagementDashboard transferOnly />);
    expect(await screen.findByText("SB-0042")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Export all" }));
    await waitFor(() => expect(exportRows).toHaveBeenCalledWith([
      expect.objectContaining({ sales_order_no: "SB-0042" }),
      expect.objectContaining({ sales_order_no: "SB-0099" }),
    ]));
  });
  it("keeps the local source on a separate heading, API query, and existing report destination", async () => {
    apiGet.mockResolvedValue({ salesOrders: [posted], nextOffset: null });
    render(<SalesOrderManagementDashboard transferOnly localTransfer />);
    expect(screen.getByRole("heading", { name: "Local Sales Transfer Payment" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "View" }));
    expect(apiGet).toHaveBeenCalledWith(expect.stringContaining("transferred=1&source=local"));
    expect(push).toHaveBeenCalledWith("/dashboard/sales/sales-order/view?id=order-1&transfer=1&source=local");
  });
});
