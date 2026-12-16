import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/features/companies/components/company-picker", () => ({ CompanyPicker: () => null }));
vi.mock("@/features/shipping/components/shipping-line-picker", () => ({ ShippingLinePicker: () => null }));
import { LoadDetailsModal } from "@/features/purchases/components/purchase-loading-records-view";

const record: any = { id: "r", loading_record_no: "L1", purchase_order_no: "P1", purchase_order_id: "p1", loading_status: "pending", container_number: "", created_at: "2026-12-01", report_payload: {},
  purchase_orders: { id: "p1", order_total: 1000, form_data: { form: {}, goodsEntries: [{ goodsName: "Almond", qtyNo: 100, qtyName: "BAG", qtyKgs: 10, emptyKgs: 1 }, { goodsName: "Walnut", qtyNo: 50, qtyName: "BAG", qtyKgs: 20, emptyKgs: 0 }] } } };
beforeEach(() => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, data: { records: [], ports: [], countries: [], warehouses: [], trucks: [] } }) })));
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("adds goods one after another, refuses more than was booked, and lets a line be changed or removed", async () => {
  await act(async () => { render(<LoadDetailsModal record={record} onClose={vi.fn()} />); });
  await act(async () => { fireEvent.click(screen.getByTestId("new-loading-btn")); });
  const next = screen.queryByRole("button", { name: "Next Step" });
  if (next && !screen.queryByTestId("ld-add-goods")) await act(async () => { fireEvent.click(next); });
  const add = () => fireEvent.click(screen.getByTestId("ld-add-goods"));
  const put = (name: string, qty: string) => {
    fireEvent.change(screen.getByTestId("ld-goods-select"), { target: { value: name } });
    fireEvent.change(screen.getByTestId("ld-qty"), { target: { value: qty } });
  };
  add(); expect(screen.queryAllByTestId("ld-goods-line")).toHaveLength(0);
  put("Almond", "40"); add();
  expect(screen.getByTestId("ld-goods-line").textContent).toMatch(/Almond.*40.*400.*360/);
  put("Walnut", "60"); add();
  expect(screen.getAllByTestId("ld-goods-line")).toHaveLength(1);
  put("Walnut", "10"); add();
  expect(screen.getAllByTestId("ld-goods-line")).toHaveLength(2);
  fireEvent.click(screen.getByLabelText("Edit Entry 1"));
  expect((screen.getByTestId("ld-qty") as HTMLInputElement).value).toBe("40");
  fireEvent.click(screen.getByLabelText("Delete Entry 1"));
  expect(screen.queryAllByTestId("ld-goods-line")).toHaveLength(0);
});
