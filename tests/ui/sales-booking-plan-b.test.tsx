import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SalesBookingStep2 } from "@/features/sales/components/sales-booking-step2";
// @ts-expect-error The booking wizard uses JS components excluded from this TypeScript project.
import { SalesBookingStep5 } from "@/features/sales/components/sales-booking-step5.jsx";
// @ts-expect-error The booking wizard uses JS components excluded from this TypeScript project.
import { salesPlanLabel } from "@/features/sales/components/sales-booking-plan-b.jsx";
import { salesBookingReadiness, salesBookingTotals, salesGoodsLineAmount, salesLotBalance } from "@/lib/sales/plan-b";

const form = {
  salesOrderNo: "QA-SALES", salesDate: "2026-12-02", branchName: "QA", salesAccountNo: "CR-QA", customerAccountNo: "DR-QA",
  shippingMode: "By Road", paymentType: "Credit", salesCurrency: "USD", secondaryCurrency: "AED", exchangeRate: 4, operator: "/",
};
const rows = [
  { goodsName: "Synthetic lot", qtyNo: 450, qtyName: "Box", unitPrice: 18.25, totalAmount: 8212.5, finalAmount: 2053.125, grossWeight: 4500, netWeight: 4500 },
];

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("keeps fee-free per-unit and per-kg prices distinct and groups incompatible totals", () => {
  expect(salesGoodsLineAmount(450, 4500, 18.25, "unit")).toBe(8212.5);
  expect(salesGoodsLineAmount(450, 4500, 18.25, "kg")).toBe(82125);
  expect([...salesBookingTotals(form, [...rows, { qtyNo: 12, qtyName: "KG", totalAmount: 4, salesCurrency: "PKR" }]).quantity]).toEqual([["Box", 450], ["KG", 12]]);
  expect(salesLotBalance({ availableQty: 25, remainingQty: 0, soldQty: 25 })).toEqual({ available: 0, sold: 25, total: null });
  for (const lang of ["ur", "ar", "fa", "ps"]) expect(salesPlanLabel(lang, "Direct Entry")).not.toBe("Direct Entry");
});

it("opens Direct Entry without a lot, uses saved divide rate and keeps the added row out of stock", () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: { lots: [] } }) })));
  let savedRows: any[] = [];
  function Harness() {
    const [data, setForm] = React.useState<Record<string, any>>({ ...form, goodsEntryMode: "direct" });
    const [goods, setGoodsEntries] = React.useState<any[]>([]);
    savedRows = goods;
    return <SalesBookingStep2 planB form={data} setForm={setForm} goodsEntries={goods} setGoodsEntries={setGoodsEntries} />;
  }
  render(<Harness />);
  expect(screen.getByRole("button", { name: "Direct Entry" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByTestId("sales-stock-source")).toBeNull();
  fireEvent.change(screen.getByTestId("sales-item-search"), { target: { value: "Synthetic direct item" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Quantity" }), { target: { value: "450" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Unit Price" }), { target: { value: "18.25" } });
  fireEvent.click(screen.getByRole("button", { name: "Add Goods Item to Table" }));
  expect(savedRows).toMatchObject([{ goodsName: "Synthetic direct item", saleSource: "booking", stockLotNo: "", managedLotId: "", totalAmount: 8212.5, finalAmount: 2053.125 }]);
  fireEvent.change(screen.getByTestId("sales-item-search"), { target: { value: "Synthetic weighted item" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Quantity" }), { target: { value: "450" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Gross KG per Unit" }), { target: { value: "10" } });
  fireEvent.change(screen.getByRole("combobox", { name: "Price Basis" }), { target: { value: "kg" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Unit Price" }), { target: { value: "18.25" } });
  fireEvent.click(screen.getByRole("button", { name: "Add Goods Item to Table" }));
  expect(savedRows[1]).toMatchObject({ goodsName: "Synthetic weighted item", bookingPriceBasis: "kg", grossWeight: 4500, netWeight: 4500, totalAmount: 82125, finalAmount: 20531.25 });
});

it("refuses an oversale and preserves the managed lot and warehouse identifiers when adding stock", async () => {
  const mock = vi.fn(async () => ({ ok: true, json: async () => ({ data: { lots: [{
    lotNo: "QA-LOT", lotId: "12345678-1234-4234-8234-123456789001", id: "12345678-1234-4234-8234-123456789001|12345678-1234-4234-8234-123456789002|A/1|North", warehouseId: "12345678-1234-4234-8234-123456789002", warehouseName: "QA warehouse", rackBin: "A/1", placeLabel: "North",
    source: "lot", goodsName: "Synthetic managed item", qtyName: "Box", qtyKgs: 10, remainingQty: 8, totalQty: 20, soldQty: 12,
  }] } }) }));
  vi.stubGlobal("fetch", mock);
  let savedRows: any[] = [];
  function Harness() {
    const [data, setForm] = React.useState<Record<string, any>>(form);
    const [goods, setGoodsEntries] = React.useState<any[]>([]);
    savedRows = goods;
    return <SalesBookingStep2 planB form={data} setForm={setForm} goodsEntries={goods} setGoodsEntries={setGoodsEntries} orderId="qa-order" />;
  }
  render(<Harness />);
  const search = screen.getByTestId("sales-item-search");
  fireEvent.focus(search);
  fireEvent.change(search, { target: { value: "Synthetic" } });
  fireEvent.click(await within(screen.getByTestId("sales-item-suggestions")).findByText("Synthetic managed item"));
  expect(screen.getByText("12 Box")).toBeTruthy();
  expect(mock).toHaveBeenCalledWith(expect.stringContaining("excludeOrderId=qa-order"), expect.anything());
  fireEvent.change(screen.getByRole("spinbutton", { name: "Quantity" }), { target: { value: "9" } });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Unit Price" }), { target: { value: "5" } });
  expect((screen.getByRole("button", { name: "Add Goods Item to Table" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.change(screen.getByRole("spinbutton", { name: "Quantity" }), { target: { value: "7" } });
  fireEvent.click(screen.getByRole("button", { name: "Add Goods Item to Table" }));
  expect(savedRows).toMatchObject([{ stockLotNo: "QA-LOT", selectedLotId: "12345678-1234-4234-8234-123456789001|12345678-1234-4234-8234-123456789002|A/1|North", managedLotId: "12345678-1234-4234-8234-123456789001", managedWarehouseId: "12345678-1234-4234-8234-123456789002", managedRack: "A/1", managedLabel: "North", qtyNo: 7 }]);
});


it("retains an old ambiguous goods row until the exact lot and place is reselected", async () => {
  const legacy = { goodsName: "Synthetic managed item", lotNo: "QA-LOT", lotId: "12345678-1234-4234-8234-123456789001", saleSource: "lot", qtyNo: 4,
    lotAvailableQty: 8, unitPrice: 5 };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ data: { lots: [{
    lotNo: "QA-LOT", lotId: "12345678-1234-4234-8234-123456789001", id: "12345678-1234-4234-8234-123456789001|12345678-1234-4234-8234-123456789002|A/1|North", warehouseId: "12345678-1234-4234-8234-123456789002",
    rackBin: "A/1", placeLabel: "North", source: "lot", goodsName: "Synthetic managed item", remainingQty: 8,
  }] } }) })));
  let savedRows: any[] = [];
  let savedForm: Record<string, any>;
  function Harness() {
    const [f, setForm] = React.useState<Record<string, any>>(form);
    const [goods, setGoodsEntries] = React.useState<any[]>([legacy]);
    savedRows = goods;
    savedForm = f;
    return <SalesBookingStep2 planB initialEditIndex={0} form={f} setForm={setForm} goodsEntries={goods} setGoodsEntries={setGoodsEntries} />;
  }
  render(<Harness />);
  expect(screen.getByText("Reselect the exact stock lot and location before saving.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Update Goods Item" }));
  expect(savedRows).toEqual([legacy]);
  const search = screen.getByTestId("sales-item-search");
  fireEvent.focus(search);
  fireEvent.change(search, { target: { value: "Synthetic" } });
  fireEvent.click(await within(screen.getByTestId("sales-item-suggestions")).findByText("Synthetic managed item"));
  fireEvent.change(screen.getByRole("spinbutton", { name: "Unit Price" }), { target: { value: "5" } });
  fireEvent.click(screen.getByRole("button", { name: "Update Goods Item" }));
  expect(savedRows).toMatchObject([{ managedLotId: "12345678-1234-4234-8234-123456789001", managedWarehouseId: "12345678-1234-4234-8234-123456789002", managedRack: "A/1", managedLabel: "North" }]);
  expect(savedForm!.saleMode).toBe("export");
});

it("renders the voucher with no posting side effect; incomplete and posted records cannot post", () => {
  const post = vi.fn();
  const props = { planB: true, useTransferReport: true, onConfirmTransfer: post, form, goodsEntries: rows };
  const r = render(<SalesBookingStep5 {...props} savedSteps={[1, 2, 3]} />);
  expect(screen.getByText("Final Voucher")).toBeTruthy();
  expect((screen.getByRole("button", { name: /confirm & transfer/i }) as HTMLButtonElement).disabled).toBe(true);
  r.rerender(<SalesBookingStep5 {...props} savedSteps={[1, 2, 3, 4]} />);
  fireEvent.click(screen.getByRole("button", { name: /confirm & transfer/i }));
  expect(post).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog")).toBeTruthy();
  r.rerender(<SalesBookingStep5 {...props} savedSteps={[1, 2, 3, 4]} isTransferred
    order={{ ledger_posting_status: "posted", form_data: { transferVerification: { voucherNo: "QA-VR" } } }} />);
  expect(within(screen.getByRole("dialog")).queryByRole("button", { name: /transfer \/ post/i })).toBeNull();
  expect(screen.getAllByText("QA-VR").length).toBeGreaterThan(0);
  expect(post).not.toHaveBeenCalled();
});

it("does not offer transfer when managed and legacy physical stock would not both be deducted", () => {
  const mixed = [
    { ...rows[0], stockLotNo: "MANAGED-QA", managedLotId: "12345678-1234-4234-8234-123456789001", managedWarehouseId: null, managedRack: "", managedLabel: "", saleSource: "lot" },
    { ...rows[0], stockLotNo: "WH-QA", saleSource: "warehouse" },
  ];
  expect(salesBookingReadiness(form, mixed, [1, 2, 3, 4])).toMatchObject({ stockMixSupported: false, ready: false });
  render(<SalesBookingStep5 planB useTransferReport form={form} goodsEntries={mixed} savedSteps={[1, 2, 3, 4]} onConfirmTransfer={vi.fn()} />);
  expect(screen.getByRole("status").textContent).toMatch(/Separate managed and legacy stock/i);
  expect((screen.getByRole("button", {name: /confirm & transfer/i}) as HTMLButtonElement).disabled).toBe(true);
});
