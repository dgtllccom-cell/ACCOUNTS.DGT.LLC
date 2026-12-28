import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { printStore } from "@/lib/store/print-store";
import { openGoodsInReceiptPrint, WarehouseGoodsInReceipt } from "@/features/stock/components/warehouse-goods-in-receipt";
import type { WarehouseDetailApiPayload } from "@/features/stock/components/warehouse-register-modals";

const warehouse: WarehouseDetailApiPayload["warehouse"] = {
  warehouse_id: "a", account_no: "ACC-1", warehouse_name: "Asad", warehouse_type: "Cold Store",
  full_address: null, contact_number: null, status: "ACTIVE", owner_name: null, warehouse_code: null,
  country_name: "UAE", main_branch_name: "Dubai", city_branch_name: "Dubai City",
};
const movement: WarehouseDetailApiPayload["movements"][number] = {
  id: "received", movement_type: "STOCK_IN", movement_date: "2026-12-05T18:35:00Z", quantity: 2500,
  reference_no: "GT-2026-000011", purchase_bill_no: "LP-JRN-00000048", unit: "Cartons", notes: null,
  goods_name: "Walnut", variation_name: "", container_or_truck: "Truck 1", lot_no: "LOT-2612-000009",
  gross_kg: 25625, net_kg: 25000, party_name: '<img src="unexpected">', created_by_name: "Operator",
  running_balance: 2500, created_at: "",
};
const receipt = {
  receiptId: movement.id, date: movement.movement_date, containerOrTruck: "Truck 1", entryRef: "GT-2026-000011",
  goodsName: "Walnut", cameIn: 2500, wentOut: 100, balance: 2400,
  allocations: [{ loadingId: "loaded", date: "2026-12-06", wentOutIn: "Truck 2", soldTo: "Customer",
    document: "LOADING-1", status: "LOADED OUT", qtyOut: 100, leftAfter: 2400 }],
};

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function show(opts?: { unknown?: boolean; rtl?: boolean; printOpen?: boolean; lang?: string; untouched?: boolean }) {
  const onSelectLoading = vi.fn();
  render(<WarehouseGoodsInReceipt warehouse={warehouse} receipt={opts?.unknown ? undefined : opts?.untouched ? { ...receipt, wentOut: 0, balance: 2500, allocations: [] } : receipt}
    movement={{ ...movement, gross_kg: opts?.unknown ? undefined : movement.gross_kg }}
    dir={opts?.rtl ? "rtl" : "ltr"} lang={opts?.lang} tr={(_key, fallback) => fallback} onClose={() => {}}
    onSelectLoading={onSelectLoading} openPrintMenu={opts?.printOpen} />);
  return onSelectLoading;
}

describe("Warehouse Goods In receipt", () => {
  it("keeps IN, OUT and LEFT separate on screen and opens the exact outgoing row", () => {
    const onSelectLoading = show({ rtl: true });
    const table = screen.getByRole("table");
    const [head, source, out] = within(table).getAllByRole("row");
    expect(within(head).getAllByRole("columnheader").slice(-3).map((cell) => cell.textContent)).toEqual(["IN", "OUT", "LEFT OF THIS RECEIPT"]);
    expect(within(source).getAllByRole("cell").slice(-3).map((cell) => cell.textContent)).toEqual(["2,500", "—", "2,500"]);
    expect(within(out).getAllByRole("cell").slice(-3).map((cell) => cell.textContent)).toEqual(["—", "− 100", "2,400"]);
    expect(within(out).getAllByRole("cell").slice(-3).every((node) => node.classList.contains("wr-number"))).toBe(true);
    expect(screen.getByText("Received gross / net").nextElementSibling?.textContent).toBe("25,625.00 / 25,000.00 kg");
    expect(screen.getByText("Gross / Net balance").nextElementSibling?.textContent).toBe("—");
    expect(screen.getByText("LP-JRN-00000048")).toBeTruthy();
    expect(screen.getByText("LOT-2612-000009")).toBeTruthy();
    fireEvent.click(within(out).getByRole("button", { name: "LOADING-1" }));
    expect(onSelectLoading).toHaveBeenCalledWith("loaded");
  });

  it("does not infer zero OUT, full balance, or gross weight when receipt trace is unavailable", () => {
    show({ unknown: true });
    const table = screen.getByRole("table");
    const [, source] = within(table).getAllByRole("row");
    expect(within(source).getAllByRole("cell").slice(-3).map((cell) => cell.textContent)).toEqual(["2,500", "—", "—"]);
    expect(screen.queryByText("Nothing has gone out of this receipt yet.")).toBeNull();
    expect(screen.getByText("Received gross / net").nextElementSibling?.textContent).toBe("— / 25,000.00 kg");
    expect(screen.getByText("Gross / Net balance").nextElementSibling?.textContent).toBe("—");
    expect(screen.queryByText("0 Cartons")).toBeNull();
  });

  it("retains the known original weight as balance only when nothing went out", () => {
    show({ untouched: true });
    expect(screen.getByText("Gross / Net balance").nextElementSibling?.textContent).toBe("25,625.00 / 25,000.00 kg");
  });

  it.each([["A5", "A5 portrait", "A5"], ["Thermal 80mm", "80mm", "80mm"]])(
    "opens %s as a receipt-only print document", (label, pageSize, expectedFormat) => {
      const document = window.document.implementation.createHTMLDocument();
      const print = vi.fn();
      const mockWindow = { document, opener: window, closed: false, focus: vi.fn(), print, setTimeout: (callback: () => void) => callback() };
      vi.spyOn(window, "open").mockReturnValue(mockWindow as unknown as Window);
      show({ printOpen: true, rtl: true });
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(document.body.dataset.printFormat).toBe(expectedFormat);
      expect(document.documentElement.dir).toBe("rtl");
      expect(document.head.textContent).toContain(`@page { size: ${pageSize}`);
      expect(document.body.textContent).toContain("LP-JRN-00000048");
      expect(document.body.textContent).toContain('<img src="unexpected">');
      expect(document.body.querySelector("img, script, button")).toBeNull();
      expect(document.body.textContent).toContain("2,400");
      expect(mockWindow.opener).toBeNull();
      expect(print).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ["ur", "تھرمل 80 ملی میٹر"], ["ar", "حراري 80 مم"], ["fa", "حرارتی ۸۰ میلی‌متر"], ["ps", "حرارتي ۸۰ ملي‌متر"],
  ])("uses the active %s language for the new thermal print option", (lang, label) => {
    show({ rtl: true, printOpen: true, lang });
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
  });

  it("A4 opens in the shared window, with PDF, Excel and Word", () => {
    const open = vi.spyOn(window, "open"), paper = document.createElement("div");
    paper.className = "wr-receipt"; paper.innerHTML = "<table><tbody><tr><td><button>SO-1</button></td></tr></tbody></table>";
    expect(openGoodsInReceiptPrint(paper, "A4", "rtl", "Receipt")).toBe(true);
    expect(open).not.toHaveBeenCalled();
    const state = printStore.getState();
    expect(state.isOpen).toBe(true); expect(state.htmlContent).toContain('dir="rtl"'); expect(state.htmlContent).toContain("SO-1"); expect(state.htmlContent).not.toContain("<button");
    printStore.closePrint();
  });

  it("does not print the underlying ERP page when the pop-up is blocked", () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    expect(openGoodsInReceiptPrint(document.createElement("div"), "A5", "ltr", "Receipt")).toBe(false);
    expect(print).not.toHaveBeenCalled();
  });
});
