import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
(globalThis as any).React = React;
import { SalesBookingStep2 } from "@/features/sales/components/sales-booking-step2";

const walnutLot = {
  purchaseAccountName: "Walnut supplier", purchaseAccountNo: "PUR-WAL",
  id: "lot-1", lotNo: "LOT-WAL-001", source: "lot", goodsId: "g1", goodsName: "Walnut Kernels", brand: "Chaman Gold", size: "Light",
  origin: "Afghanistan", hsCode: "080232", qtyName: "BAGS", availableQty: 500, remainingQty: 500, qtyKgs: 50, emptyKgs: 0.2,
  netWeight: 0, location: "Rack A", warehouseName: "Dubai WH", stockRef: "LP-0001", containerNo: null, currencyType: "AED", exchangeRate: 1, coursePrice: 0, status: "ok",
};
const fetched: string[] = [];

let latestForm: any = {};
function Harness({ isLocalSale = false, saleSource }: { isLocalSale?: boolean; saleSource?: string }) {
  const [form, setForm] = React.useState<any>({ salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 3.673, operator: "*", saleMode: "local", ...(saleSource ? { saleSource } : {}) });
  const [goods, setGoods] = React.useState<any[]>([]);
  latestForm = form;
  return <SalesBookingStep2 form={form} setForm={setForm} goodsEntries={goods} setGoodsEntries={setGoods} lang="en" onNext={() => {}} onBack={() => {}} isLocalSale={isLocalSale} />;
}

beforeEach(() => {
  fetched.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    fetched.push(String(url));
    const lots = String(url).includes("source=warehouse_all") ? [walnutLot] : [];
    return { ok: true, status: 200, json: async () => ({ ok: true, data: { lots } }) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Sales Booking step 2 — stock first, then item search", () => {
  it.each([[false, "export"], [true, "local"]])("a managed lot keeps a booking an export order (local sale: %s → saleMode %s)", async (isLocalSale, mode) => {
    render(<Harness isLocalSale={isLocalSale} saleSource={isLocalSale ? "local" : undefined} />);
    const search = screen.getByTestId("sales-item-search");
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: "wal" } });
    fireEvent.click(await within(await screen.findByTestId("sales-item-suggestions")).findByText("Walnut Kernels"));
    expect(latestForm.saleSource).toBe("lot");
    expect(latestForm.saleMode).toBe(mode);
  });

  it("starts empty (no sample goods) and searches the chosen stock's real records", async () => {
    render(<Harness />);
    expect(document.body.textContent).not.toMatch(/Almond|Pistachio|Raisins/);
    const search = screen.getByTestId("sales-item-search");
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: "walnut" } });
    const list = await screen.findByTestId("sales-item-suggestions");
    expect(await within(list).findByText("Walnut Kernels")).toBeTruthy();
    expect(fetched.some((u) => u.includes("source=warehouse_all"))).toBe(true);

    fireEvent.click(within(list).getByText("Walnut Kernels"));
    expect((search as HTMLInputElement).value).toBe("Walnut Kernels");
    expect(document.body.textContent).toContain("LOT-WAL-001");
  });

  it.each([
    ["Warehouse Stock", "warehouse", "warehouse_all"],
    ["Booking Stock", "booking", "booking"],
    ["Export Stock", "export", "export_all"],
    ["Endorsement", "endorse", "endorse"],
    ["Confirmed Stock", "journal", "journal"],
  ])("opens the stock picker directly at %s", async (label, group, source) => {
    render(<Harness />);
    const sourceSelect = within(screen.getByTestId("sales-stock-source")).getByRole("combobox", { name: /^Stock/ });
    expect(within(sourceSelect).getByRole("option", { name: label, hidden: true })).toBeTruthy();
    // the select shows the chosen stock; changing it opens the picker, Open Stock reopens the current one
    if (group === "warehouse") fireEvent.click(screen.getByTestId("sbk-open-stock"));
    else fireEvent.change(sourceSelect, { target: { value: group } });
    const picker = screen.getByRole("dialog", { name: "Select Stock to Sell" });
    expect(within(picker).getByTestId(`stock-source-${group}`).getAttribute("aria-pressed")).toBe("true");
    if (group === "warehouse") {
      expect(await within(picker).findByText("Walnut Kernels")).toBeTruthy();
    } else {
      expect(await within(picker).findByTestId("stock-empty")).toBeTruthy();
    }
    expect(fetched.some((url) => new URL(url, "http://localhost").searchParams.get("source") === source)).toBe(true);
  });

  it("opens the stock picker as an overlay outside the booking form", async () => {
    const { container } = render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open Stock" }));
    const picker = screen.getByRole("dialog", { name: "Select Stock to Sell" });
    expect(picker.parentElement).toBe(document.body);
    expect(container.contains(picker)).toBe(false);
    expect(await within(picker).findByText("Walnut Kernels")).toBeTruthy();
    fireEvent.click(within(picker).getByTestId("stock-panel-close"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens posted sales for the lot and shows the whole selected bill", async () => {
    const matches = [
      { orderId: "posted-order", posted: true, reference: "SB-42", customer: "Test buyer", date: "2026-11-20", quantity: 25 },
      { orderId: "posted-order", posted: true, reference: "SB-42", customer: "Test buyer", date: "2026-11-20", quantity: 5 },
      { orderId: "draft-order", posted: false, reference: "SB-DRAFT", customer: "Test buyer", quantity: 99 },
    ];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const data = url.includes("deductionsFor=") ? { deductions: matches }
        : url.endsWith("/posted-order") ? { order: { sales_order_no: "SB-42", customer_name: "Test buyer", currency_code: "AED", order_total: 770,
          form_data: { form: { salesCurrency: "USD" }, goodsEntries: [
            { goodsName: "Walnut Kernels", lotNo: "LOT-WAL-001", qtyNo: 30, unitPrice: 6, totalAmount: 180, exchangeRate: 3.5, finalAmount: 630 },
            { goodsName: "Other goods", lotNo: "OTHER-LOT", qtyNo: 10, unitPrice: 4, totalAmount: 40, exchangeRate: 3.5, finalAmount: 140 },
          ] } } }
        : { lots: [walnutLot] };
      return { ok: true, status: 200, json: async () => ({ ok: true, data }) };
    }));
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open Stock" }));
    const modal = screen.getByRole("dialog", { name: "Select Stock to Sell" });
    fireEvent.click(await within(modal).findByRole("button", { name: /Sold Quantity.*LOT-WAL-001/ }));
    expect(await within(modal).findByText("Other goods")).toBeTruthy();
    expect(within(modal).queryByRole("button", { name: "SB-DRAFT" })).toBeNull();
    expect(within(modal).getAllByText("30 BAGS")).toHaveLength(2);
    expect(within(modal).getByText("770 AED")).toBeTruthy();
    expect(within(modal).getAllByText("× 3.5")).toHaveLength(2);
  });

  it("shows the lot and both currency amounts with a Total row (5-step design)", async () => {
    render(<Harness />);
    const search = screen.getByTestId("sales-item-search");
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: "wal" } });
    fireEvent.click(await within(await screen.findByTestId("sales-item-suggestions")).findByText("Walnut Kernels"));

    fireEvent.change(screen.getByTestId("sbk-qty"), { target: { value: "100" } });
    fireEvent.change(screen.getByTestId("sbk-price"), { target: { value: "12.5" } });
    fireEvent.click(screen.getByTestId("sbk-add-item"));

    const table = within(screen.getByTestId("sbk-goods-table")).getByRole("table");
    const row = within(table).getByText("Walnut Kernels").closest("tr")!;
    expect(within(row).getByText("LOT-WAL-001")).toBeTruthy();
    expect(within(row).getByText("USD 1,250.00")).toBeTruthy();
    expect(within(row).getByText("AED 4,591.25")).toBeTruthy();
    const total = screen.getByTestId("sbk-goods-total");
    expect(total.textContent).toContain("AED 4,591.25");
  });

  it("the same lot cannot be added twice", async () => {
    render(<Harness />);
    const search = screen.getByTestId("sales-item-search");
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: "wal" } });
    fireEvent.click(await within(await screen.findByTestId("sales-item-suggestions")).findByText("Walnut Kernels"));
    const qty = document.querySelectorAll('input[type="number"]');
    // quantity field: set 100 on whichever number input carries qtyNo
    const qtyInput = Array.from(qty).find((el) => (el as HTMLInputElement).closest("div")?.textContent?.match(/quantity/i)) as HTMLInputElement;
    fireEvent.change(qtyInput, { target: { value: "100" } });
    fireEvent.click(screen.getByText("Add Goods Item to Table"));
    expect(screen.getAllByText("Walnut Kernels").length).toBeGreaterThan(0);
    // pick the same lot again and try to add it
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: "wal" } });
    fireEvent.click(await within(await screen.findByTestId("sales-item-suggestions")).findByText("Walnut Kernels"));
    fireEvent.change(qtyInput, { target: { value: "50" } });
    fireEvent.click(screen.getByText("Add Goods Item to Table"));
    expect(document.body.textContent).toContain("already in the table");
  });
});
