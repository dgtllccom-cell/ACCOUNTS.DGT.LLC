import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
vi.mock("@/features/companies/components/company-picker", () => ({ CompanyPicker: ({ label, value, onValueChange }: { label: string; value: string; onValueChange: (id: string, company: { legal_name: string }) => void }) =>
  label === "Notify Party" ? <select data-testid="notify-company-picker" value={value} onChange={(e) => onValueChange(e.target.value, { legal_name: "Notify Company" })}><option value="">Select</option><option value="company-1">Notify Company</option></select> : null }));
vi.mock("@/features/shipping/components/shipping-line-picker", () => ({ ShippingLinePicker: () => null }));
vi.mock("@/lib/purchases/lane-client", () => ({ fetchLaneStates: async () => ({}), ensureLaneForLoading: vi.fn(), laneReportHref: () => "#" }));
import { LoadDetailsModal } from "@/features/purchases/components/purchase-loading-records-view";
const record: any = { id: "saved-pending", loading_record_no: "L1", purchase_order_no: "P1", purchase_order_id: "p1", loading_status: "pending", container_number: "", created_at: "2026-11-01", report_payload: {}, purchase_orders: { id: "p1", order_total: 1000, advance_paid: 100, form_data: { form: { paymentType: "Advance", advancePercent: 10 }, goodsEntries: [
  { goodsName: "Walnuts", qtyNo: 1000, qtyName: "CARTON", grossWeight: 10100, netWeight: 10000 },
  { goodsName: "Almonds", qtyNo: 1000, qtyName: "BAG", qtyKgs: 25, emptyKgs: 0 },
  { goodsName: "Missing", qtyNo: 1000, qtyName: "PCS" },
] } } };
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
let allowSave = false, postReply: { status: number; body: unknown } = { status: 200, body: { ok: true } };
let sent: { url: string; method: string; body: any } | null = null, historyRecords: any[] = [];
beforeEach(() => {
  allowSave = false; sent = null; historyRecords = []; postReply = { status: 200, body: { ok: true } };
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(async (url: string, options?: any) => {
    if (options?.method && options.method !== "GET") {
      if (!allowSave) throw Error("No database writes");
      sent = { url, method: options.method, body: JSON.parse(options.body) };
      return reply(postReply.status, postReply.body);
    }
    if (url.includes("/master-data/trucks")) return reply(200, { trucks: [] });
    return reply(200, { ok: true, data: { records: historyRecords, ports: [], countries: [] } });
  }));
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
async function openForm(onStepOne?: () => void) {
  await act(async () => { render(<LoadDetailsModal record={record} onClose={vi.fn()} />); });
  fireEvent.click(screen.getByTestId("new-loading-btn"));
  expect(screen.queryByTestId("lent-panel")).toBeNull();
  expect(screen.getByText("New Loading (Step 1 of 2)")).toBeTruthy();
  const modes = screen.getByLabelText(/Transport Mode/) as HTMLSelectElement;
  expect(Array.from(modes.options, option => option.value)).toEqual(["By Sea", "By Road", "By Air", "By Rail"]);
  onStepOne?.();
  fireEvent.click(screen.getByRole("button", { name: "Next Step" }));
  expect(screen.getByText("New Loading (Step 2 of 2)")).toBeTruthy();
}
const value = (id: string) => (screen.getByTestId(id) as HTMLInputElement).value;
it("fills actual gross/net/tare values, recalculates quantity, and resets an explicit override only on an input change", async () => {
  await openForm();
  fireEvent.change(screen.getByTestId("ld-qty"), { target: { value: "100" } });
  expect(value("ld-gross")).toBe("1010"); expect(value("ld-net")).toBe("1000"); expect(value("ld-tare")).toBe("10");
  fireEvent.change(screen.getByTestId("ld-gross"), { target: { value: "1020" } });
  expect(value("ld-gross")).toBe("1020");
  fireEvent.change(screen.getByTestId("ld-qty"), { target: { value: "200" } });
  expect(value("ld-gross")).toBe("2020"); expect(value("ld-net")).toBe("2000");
});
it("clears previous goods packing and weights, preserves zero tare and warns for missing source weights", async () => {
  await openForm();
  fireEvent.change(screen.getByTestId("ld-qty"), { target: { value: "100" } });
  fireEvent.change(screen.getByLabelText("Goods Name"), { target: { value: "Almonds" } });
  expect(value("ld-gross")).toBe("2500"); expect(value("ld-net")).toBe("2500"); expect(value("ld-tare")).toBe("0");
  fireEvent.change(screen.getByLabelText("Goods Name"), { target: { value: "Missing" } });
  expect(value("ld-gross")).toBe(""); expect(value("ld-net")).toBe("");
  expect(screen.getByText("Some goods have no recorded weight; their kg are not estimated.")).toBeTruthy();
});

it("sends shipment parties and automatic weights to the existing loading API", async () => {
  allowSave = true;
  await openForm(() => {
    expect(screen.getByRole("button", { name: "Parties" }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.change(screen.getByTestId("notify-company-picker"), { target: { value: "company-1" } });
    fireEvent.change(screen.getByLabelText("Importer / Consignee"), { target: { value: "Consignee Company" } });
    fireEvent.change(screen.getByLabelText("Exporter / Shipper"), { target: { value: "Shipper Company" } });
  });
  fireEvent.change(screen.getByTestId("ld-qty"), { target: { value: "100" } });
  fireEvent.change(screen.getByTestId("ld-container-no"), { target: { value: "TEST-1" } });
  await act(async () => { fireEvent.click(screen.getByTestId("ld-save")); });
  expect(sent?.method).toBe("PATCH");
  expect(sent?.url).toBe("/api/erp/purchases/loading-records/saved-pending");
  const savedPayload = sent?.body;
  expect(savedPayload).toMatchObject({ loadedQuantity: 100, grossWeight: 1010, netWeight: 1000, tareWeight: 10 });
  expect(savedPayload.reportPayload.parties).toMatchObject({ notifyParty: "Notify Company", notifyPartyCompanyId: "company-1", consignee: "Consignee Company", shipper: "Shipper Company" });
  expect(savedPayload.reportPayload.goodsEntries[0]).toMatchObject({ goodsName: "Walnuts", quantityNo: "100" });
  expect(savedPayload).not.toHaveProperty("exchangeRate");
  cleanup();
  historyRecords = [{ ...record, id: "party-saved", loading_status: "loaded", loaded_quantity: 100, report_payload: savedPayload.reportPayload }];
  await act(async () => { render(<LoadDetailsModal record={record} onClose={vi.fn()} />); });
  fireEvent.click((await screen.findAllByLabelText("Loading actions"))[0]);
  fireEvent.click(await screen.findByTitle("Edit Entry"));
  expect((screen.getByTestId("notify-company-picker") as HTMLSelectElement).value).toBe("company-1");
  expect((screen.getByLabelText("Importer / Consignee") as HTMLInputElement).value).toBe("Consignee Company");
  expect((screen.getByLabelText("Exporter / Shipper") as HTMLInputElement).value).toBe("Shipper Company");
});
it("saves the next container separately and counts received loads in the refreshed balance", async () => {
  allowSave = true;
  const received = { ...record, id: "received", loading_status: "received", loaded_quantity: 75 };
  historyRecords = [received, { ...received, id: "cancelled", loading_status: "cancelled" }];
  const synthetic = { ...record, id: "synthetic-p1" };
  await act(async () => { render(<LoadDetailsModal record={synthetic} onClose={vi.fn()} />); });
  fireEvent.click(screen.getByTestId("new-loading-btn"));
  fireEvent.change(screen.getByLabelText(/Entry Count/), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Next Step" }));
  fireEvent.change(screen.getByTestId("ld-qty"), { target: { value: "100" } });
  fireEvent.change(screen.getByTestId("ld-container-no"), { target: { value: "TEST-2" } });
  historyRecords.push({ ...record, id: "first", loading_status: "loaded", loaded_quantity: 100 });
  await act(async () => { fireEvent.click(screen.getByTestId("ld-save")); });
  expect(sent?.method).toBe("POST");
  expect(sent?.url).toBe("/api/erp/purchases/loading-records");
  expect(sent?.body.reportPayload.runningLoadedQuantity).toBe(175);
  expect(screen.getByText("Container 2 of 2")).toBeTruthy();
  expect(value("ld-qty")).toBe("");
  expect(screen.getByTestId("bill-remaining-qty").textContent).toContain("2,825");
});
it("preserves saved measured weights on Edit until the quantity is deliberately changed", async () => {
  historyRecords = [{ ...record, id: "saved-load", loading_status: "loaded", loaded_quantity: 100, gross_weight: 1015, net_weight: 995, tare_weight: 20, report_payload: { goodsName: "Walnuts", qtyName: "CARTON", oneQtyKgs: "10.1", oneEmptyKgs: 0, loadedQuantity: 100 } }];
  await act(async () => { render(<LoadDetailsModal record={record} onClose={vi.fn()} />); });
  fireEvent.click((await screen.findAllByLabelText("Loading actions"))[0]);
  fireEvent.click(await screen.findByTitle("Edit Entry"));
  fireEvent.click(screen.getByRole("button", { name: "Next Step" }));
  expect(screen.queryByTestId("lent-panel")).toBeNull();
  expect(value("ld-qty")).toBe("100"); expect(value("ld-gross")).toBe("1015"); expect(value("ld-net")).toBe("995"); expect(value("ld-tare")).toBe("20");
  fireEvent.change(screen.getByTestId("ld-qty"), { target: { value: "50" } });
  expect(value("ld-gross")).toBe("505"); expect(value("ld-net")).toBe("505");
});

it("keeps the destination and truck of an entry through an Edit Entry save, and returns to the list instead of opening the panel", async () => {
  allowSave = true;
  const destination = { kind: "shift", shift: { toTruckNo: "DXB 9", toDriverMobile: "+971500000009", date: "2026-12-02" } };
  historyRecords = [{ ...record, id: "saved-load", loading_status: "loaded", container_number: "DXB 1", vehicle_no: "DXB 1", loaded_quantity: 100, report_payload: { goodsName: "Walnuts", qtyName: "CARTON", loadedQuantity: 100, truckNo: "DXB 1", truckName: "Truck A", destination } }];
  await act(async () => { render(<LoadDetailsModal record={record} onClose={vi.fn()} />); });
  fireEvent.click((await screen.findAllByLabelText("Loading actions"))[0]);
  fireEvent.click(await screen.findByTitle("Edit Entry"));
  fireEvent.click(screen.getByRole("button", { name: "Next Step" }));
  await act(async () => { fireEvent.click(screen.getByTestId("ld-save")); });
  expect(sent?.method).toBe("PATCH");
  expect(sent?.body.reportPayload).toMatchObject({ destination, truckNo: "DXB 1", truckName: "Truck A" });
  expect(screen.queryByTestId("lent-panel")).toBeNull();
});

it("shows the refusal of an Edit Entry save in a red banner instead of failing silently", async () => {
  allowSave = true;
  postReply = { status: 422, body: { ok: false, error: { message: "Loading blocked: the booking is not fully paid." } } };
  historyRecords = [{ ...record, id: "saved-load", loading_status: "loaded", container_number: "DXB 1", vehicle_no: "DXB 1", loaded_quantity: 100, report_payload: { goodsName: "Walnuts", qtyName: "CARTON", loadedQuantity: 100 } }];
  await act(async () => { render(<LoadDetailsModal record={record} onClose={vi.fn()} />); });
  fireEvent.click((await screen.findAllByLabelText("Loading actions"))[0]);
  fireEvent.click(await screen.findByTitle("Edit Entry"));
  fireEvent.click(screen.getByRole("button", { name: "Next Step" }));
  await act(async () => { fireEvent.click(screen.getByTestId("ld-save")); });
  const banner = screen.getByTestId("ld-message");
  expect(banner.textContent).toBe("Loading blocked: the booking is not fully paid.");
  expect(banner.className).toContain("text-red-700");
});
