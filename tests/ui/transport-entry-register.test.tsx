import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/dashboard/shipping-line/truck-entry", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/reports/journal-print-button", () => ({ JournalPrintButton: () => null }));
vi.mock("@/features/document-intelligence/components/intake-draft-picker", () => ({ IntakeDraftPicker: () => <i data-testid="scan" /> }));
vi.mock("@/features/goods-master/components/goods-picker", () => ({ GoodsPicker: () => null }));
import { BlRecordsRegister } from "@/features/shipping/components/bl-records-register";

const rec = (id: string, status: string, x = {}) => ({ id, bl_number: id, shipping_line_name: "Fast Trucks", container_number: "TKR-1", shipment_status: status, loading_port: "Al Ras", discharge_port: "Quetta", eta: null, etd: null, report_payload: { shippingType: "By Road", orderNo: "CO-7", importer: "Buyer", exporter: "Seller", transport: { driverName: "Ali" } }, created_at: "2026-12-01", ...x });
let sent: Array<{ url: string; method: string; body: any }>, records: any[], fail: string;
beforeEach(() => {
  vi.stubGlobal("React", React); sent = []; fail = ""; records = [rec("CMR-3", "delivered"), rec("CMR-2", "in_transit"), rec("CMR-1", "draft")];
  vi.stubGlobal("fetch", vi.fn(async (input: any, init: any = {}) => {
    const url = String(input?.url ?? input), method = init.method ?? "GET"; sent.push({ url, method, body: init.body ? JSON.parse(init.body) : null });
    const reply = (data: any, ok = true) => new Response(JSON.stringify(ok ? { ok: true, success: true, data } : { ok: false, error: { message: fail } }), { status: ok ? 200 : 409, headers: { "content-type": "application/json" } });
    if (url.includes("bl-records")) {
      if (method !== "GET") return fail ? reply(null, false) : (method === "POST" && records.push(rec(JSON.parse(init.body).blNumber, "draft")), reply(method === "POST" ? { recordId: "n", blNumber: JSON.parse(init.body).blNumber } : { record: {} }));
      return reply({ records, filters: { ledgers: [] } });
    }
    return reply([]);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("reads only its own way and shows not started first, complete last and plain", async () => {
  render(<BlRecordsRegister mode="road" />);
  const rows = await screen.findAllByTestId("entry-row");
  expect(sent.find((x) => x.url.includes("bl-records"))!.url).toContain("mode=road");
  expect(rows.map((r) => [within(r).getAllByRole("button")[0].textContent, r.dataset.tone])).toEqual([["CMR-1", "red"], ["CMR-2", "yellow"], ["CMR-3", "done"]]);
  expect(rows[0].className).toContain("#e11d48"); expect(rows[1].className).toContain("#f59e0b"); expect(rows[2].className).not.toContain("inset");
  expect(rows[0].textContent).toContain("TKR-1Ali"); expect(rows[0].textContent).toContain("CO-7");
  expect(screen.queryByTestId("scan")).toBeNull();
  fireEvent.click(screen.getByTestId("tone-yellow"));
  expect(screen.getAllByTestId("entry-row")).toHaveLength(1);
});
it("a new entry says what is missing on any step, saves, and stands in the register", async () => {
  render(<BlRecordsRegister mode="road" />);
  await screen.findAllByTestId("entry-row");
  fireEvent.click(screen.getByTestId("entry-new"));
  fireEvent.click(screen.getByTestId("entry-save"));
  expect((await screen.findByRole("alert")).textContent).toContain("Importer");
  // the account search answers nothing here, so the names stand as written
  for (const [role, name] of [["importer", "Buyer"], ["exporter", "Seller"]]) { fireEvent.change(screen.getByTestId(`party-${role}-search`), { target: { value: name } }); fireEvent.click(await screen.findByTestId(`party-${role}-as-written`)); }
  fireEvent.click(screen.getByTestId("step-next"));
  const write = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  write("Status", "in_transit");
  fireEvent.click(screen.getByTestId("entry-save"));
  expect((await screen.findByRole("alert")).textContent).toContain("Transport Company"); // no longer a draft: the carrier must stand
  write("Driver Name", "Khan"); write("Truck Waybill / CMR No.", "CMR-9"); write("Status", "draft");
  expect(screen.queryByLabelText(/Vessel/)).toBeNull();
  fireEvent.click(screen.getByTestId("entry-save"));
  await waitFor(() => expect(sent.some((x) => x.method === "POST")).toBe(true));
  expect(sent.find((x) => x.method === "POST")!.body).toMatchObject({ transportMode: "road", blNumber: "CMR-9", shipmentStatus: "draft", eta: null, reportPayload: { shippingType: "By Road", transport: { driverName: "Khan" }, partyLinks: { importer: { companyName: "Buyer" } }, route: { transit: [] } } });
  // a draft is kept, the form stays open and names what is still to write
  const said = (await screen.findByText(/CMR-9 · /)).textContent; expect(said).toContain("Entry saved: CMR-9"); expect(said).toContain("Transport Company");
  // the second Save changes the same entry
  fireEvent.click(screen.getByTestId("entry-save"));
  await waitFor(() => expect(sent.find((x) => x.method === "PATCH")!.body.id).toBe("n"));
  fireEvent.click(screen.getAllByRole("button", { name: "Back" })[0]);
  expect(await screen.findByRole("button", { name: "CMR-9" })).toBeTruthy();
});
it("a refused save keeps the form and shows the reason", async () => {
  render(<BlRecordsRegister mode="road" />);
  fireEvent.click(within((await screen.findAllByTestId("entry-row"))[0]).getByRole("button", { name: "View" }));
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fail = "The number CMR-1 is already used by another entry.";
  fireEvent.click(screen.getByTestId("entry-save"));
  // the truck of this record is written, so the save goes to the server
  expect((await screen.findByRole("alert")).textContent).toBe(fail);
  expect(sent.at(-1)).toMatchObject({ method: "PATCH", body: { id: "CMR-1", importer: "Buyer" } });
  expect(sent.at(-1)!.body).not.toHaveProperty("shippingLineName");
});
it("View opens the entry to look only, with a way to Edit", async () => {
  render(<BlRecordsRegister mode="road" />);
  fireEvent.click(within((await screen.findAllByTestId("entry-row"))[0]).getByRole("button", { name: "View" }));
  await waitFor(() => expect(screen.getByTestId("transport-paper").querySelector("iframe")!.getAttribute("srcdoc")).toContain("Ali"));
  expect(screen.queryByTestId("entry-save")).toBeNull(); expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  expect(screen.getByTestId("entry-save")).toBeTruthy();
});
it("says when the register could not be read instead of looking empty", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, data: { records: [], setupRequired: true, setupMessage: "shipping records timed out" } }))));
  render(<BlRecordsRegister mode="air" />);
  expect((await screen.findByRole("alert")).textContent).toContain("timed out");
  expect(screen.queryByText(/No air entry yet/)).toBeNull();
});
it.each([["sea", "BL No", "Voyage Number"], ["air", "Master Airway Bill No. (MAWB)", "Chargeable Weight (KG)"], ["rail", "Rail Waybill No.", "Wagon No. *"]] as const)("%s has its own words and fields", async (mode, doc, own) => {
  records = [];
  render(<BlRecordsRegister mode={mode} />);
  await waitFor(() => expect(sent.length).toBeGreaterThan(0));
  fireEvent.click(screen.getByTestId("entry-new"));
  fireEvent.click(screen.getByRole("button", { name: /^2\)/ }));
  expect(screen.getByLabelText(doc)).toBeTruthy(); expect(screen.getByLabelText(own)).toBeTruthy(); expect(screen.queryByLabelText("Driver Name")).toBeNull();
});
it("a handover link opens its entry in the form", async () => {
  render(<BlRecordsRegister mode="road" initialEntry="CMR-2" />);
  expect(await screen.findByTestId("entry-form-road")).toBeTruthy();
  expect(sent.some((x) => x.url.includes("id=CMR-2"))).toBe(true);
});
