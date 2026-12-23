import React from "react";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

const lang = vi.hoisted(() => ({ current: "en" }));
vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => lang.current }));
vi.mock("@/features/warehouses/warehouse-api", () => ({
  fetchWarehouses: vi.fn(async () => [
    { id: "w1", warehouse_name: "Main Warehouse", contact_number: JSON.stringify([{ type: "mobile", value: "+971500000001" }]), is_active: true },
    { id: "w2", warehouse_name: "Closed Warehouse", contact_number: "", is_active: false },
  ]),
}));

import { LoadingEntryPanel, type LoadingEntryPanelProps } from "@/components/erp/loading-entry-panel";
import { getUiDictionaries } from "@/lib/i18n/ui";
import {
  buildDestination,
  destinationReference,
  parseDestination,
  stockStatusOf,
  storedEntryFields,
  truckBoard,
  validateDestination,
  type LoadingEntryValues,
  type PanelEntry,
} from "@/lib/loading/entry-model";
import { loadContainerSchema } from "@/lib/sales/loading-workflow";

const trucks = [{ id: "t1", truck_number: "DXB 11111", truck_name: "Truck A", driver_name: "Ali", driver_mobile: "+971500000002" }];

beforeEach(() => {
  lang.current = "en";
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ trucks }) })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); document.body.style.overflow = ""; });

const shiftEntry: PanelEntry = {
  id: "e2", truckNo: "DXB 22222", truckName: "Truck B", driverName: "Driver B", loadingDate: "2026-12-03", quantity: 1000, unit: "Boxes", gross: 1000, net: 1000,
  destination: { kind: "shift", shift: { toTruckNo: "DXB 33333", toTruckName: "Truck C", toDriverMobile: "+971500000009" } },
};
const whEntry: PanelEntry = {
  id: "e1", truckNo: "DXB 11111", truckName: "Truck A", driverName: "Driver A", loadingDate: "2026-12-02", quantity: 3000, unit: "Boxes", gross: 3000, net: 3000,
  destination: { kind: "warehouse", warehouse: { name: "Main Warehouse", mobile: "+971500000001" } },
};

type SubmitResult = { ok: true } | { ok: false; error: string };
function setup(over: Partial<LoadingEntryPanelProps> = {}) {
  const onSubmit = vi.fn(async (_v: LoadingEntryValues): Promise<SubmitResult> => ({ ok: true }));
  const onClose = vi.fn();
  const props: LoadingEntryPanelProps = {
    open: true, onClose, onSubmit,
    header: { billNo: "LP-1", goodsName: "Goods X", unit: "Boxes" },
    booked: 10000, loaded: 4000, entries: [whEntry, shiftEntry],
    billWeights: { gross: 10000, net: 9800 },
    ...over,
  };
  const view = async () => { await act(async () => { render(<LoadingEntryPanel {...props} />); }); };
  return { onSubmit, onClose, props, view };
}
const input = (id: string) => screen.getByTestId(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(input(id), { target: { value } });
const click = async (id: string) => { await act(async () => { fireEvent.click(screen.getByTestId(id)); }); };
const fillTruck = () => { type("lent-truck-no", "dxb 44444"); type("lent-date", "2026-12-05"); };

describe("LoadingEntryPanel — layout and right column", () => {
  it("renders nothing when closed", async () => {
    const { view } = setup({ open: false });
    await view();
    expect(screen.queryByTestId("lent-panel")).toBeNull();
  });

  it("shows the header sub-line with the remaining quantity in red", async () => {
    await setup().view();
    expect(screen.getByTestId("lent-panel").textContent).toContain("New Loading Entry");
    expect(screen.getByText(/LP-1 · Goods X/)).toBeTruthy();
    expect(screen.getByTestId("lent-remaining").textContent).toBe("6,000 Boxes");
    expect(screen.getByTestId("lent-remaining").className).toContain("text-red-600");
  });

  it("shows green / red truck cards and the entries newest first, shifted entry in red", async () => {
    await setup().view();
    const cards = screen.getAllByTestId("lent-truck-card");
    const byTruck = Object.fromEntries(cards.map((c) => [c.getAttribute("data-truck-no"), c]));
    expect(Object.keys(byTruck).sort()).toEqual(["DXB 11111", "DXB 22222", "DXB 33333"]);
    expect(byTruck["DXB 11111"].getAttribute("data-empty")).toBe("false");
    expect(byTruck["DXB 11111"].textContent).toContain("3,000 Boxes");
    expect(byTruck["DXB 22222"].getAttribute("data-empty")).toBe("true");
    expect(byTruck["DXB 22222"].textContent).toContain("EMPTY — goods moved on");
    expect(byTruck["DXB 33333"].textContent).toContain("1,000 Boxes");

    const rows = within(screen.getByTestId("lent-entries")).getAllByTestId("lent-entry");
    expect(rows.map((r) => r.getAttribute("data-shifted"))).toEqual(["true", "false"]); // newest (shift) first
    expect(rows[0].textContent).toContain("Shifted to");
    expect(rows[0].textContent).toContain("DXB 33333");
    expect(rows[0].textContent).toContain("DXB 22222 is now empty (goods moved to DXB 33333)");
    expect(rows[0].textContent).toContain("In transit");
    expect(rows[1].textContent).toContain("To warehouse");
    expect(rows[1].textContent).toContain("Main Warehouse");
    expect(rows[1].textContent).toContain("Gross 3,000 · Net 3,000 kg · Driver Driver A");
    expect(rows[1].textContent).toContain("Recorded");
    expect(screen.getByTestId("lent-entries").textContent).toContain("Entries (2)");
  });

  it("shows the payment note unless switched off", async () => {
    await setup().view();
    expect(screen.getByTestId("lent-panel").textContent).toContain("Payment is separate from loading and never blocks it.");
    cleanup();
    await setup({ showPaymentNote: false }).view();
    expect(screen.getByTestId("lent-panel").textContent).not.toContain("Payment is separate");
  });

  it("is a plain overlay, not role=dialog (design-system.css forces sizes on dialogs); no invalid aria-modal on the region", async () => {
    await setup().view();
    expect(document.querySelector("[role=dialog]")).toBeNull();
    const panel = screen.getByTestId("lent-panel");
    expect(panel.getAttribute("aria-modal")).toBeNull();
    expect(panel.getAttribute("role")).toBe("region");
  });
});

describe("LoadingEntryPanel — closing", () => {
  it("closes with the X, Cancel and Esc, but not from a click on the backdrop", async () => {
    const { onClose, view } = setup();
    await view();
    fireEvent.click(screen.getByTestId("lent-overlay"));
    expect(onClose).not.toHaveBeenCalled();
    await click("lent-close");
    await click("lent-cancel");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("locks body scroll while open and restores it", async () => {
    await setup().view();
    expect(document.body.style.overflow).toBe("hidden");
    cleanup();
    expect(document.body.style.overflow).toBe("");
  });
});

describe("LoadingEntryPanel — quantity and weights", () => {
  it("pre-fills everything that is left and its proportional weights", async () => {
    await setup().view();
    expect(input("lent-qty").value).toBe("6000");
    expect(input("lent-gross").value).toBe("6000.00");
    expect(input("lent-net").value).toBe("5880.00");
    expect(screen.getByTestId("lent-panel").textContent).toContain("Quantity * (max 6,000)");
  });

  it("recalculates the weights when the quantity changes, and leaves them editable", async () => {
    await setup().view();
    type("lent-qty", "500");
    expect(input("lent-gross").value).toBe("500.00");
    expect(input("lent-net").value).toBe("490.00");
    type("lent-gross", "512");
    expect(input("lent-gross").value).toBe("512");
  });

  it("quantity above the remaining shows the inline error and blocks the submit", async () => {
    const { onSubmit, view } = setup();
    await view();
    fillTruck();
    type("lent-qty", "6001");
    expect(screen.getByTestId("lent-err-quantity").textContent).toBe("Quantity must be more than 0 and at most 6,000.");
    expect(input("lent-qty").getAttribute("aria-invalid")).toBe("true");
    await click("lent-submit");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("zero quantity is rejected too", async () => {
    const { onSubmit, view } = setup();
    await view();
    fillTruck();
    type("lent-qty", "0");
    await click("lent-submit");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByTestId("lent-err-quantity")).toBeTruthy();
  });

  it("with several goods lines the cap follows the selected line", async () => {
    const goodsOptions = [{ key: "g1", label: "Walnuts", remaining: 300 }, { key: "g2", label: "Almonds", remaining: 40 }];
    await setup({ goodsOptions }).view();
    expect(input("lent-qty").value).toBe("300");
    fireEvent.change(screen.getByTestId("lent-goods"), { target: { value: "g2" } });
    expect(input("lent-qty").value).toBe("40");
    expect(screen.getByTestId("lent-panel").textContent).toContain("(max 40)");
    type("lent-qty", "41");
    expect(screen.getByTestId("lent-err-quantity")).toBeTruthy();
  });
});

describe("LoadingEntryPanel — destination", () => {
  it("warehouse is the default; the master list fills the mobile; 'Other' switches to free text", async () => {
    await setup().view();
    expect(screen.getByTestId("lent-dest-warehouse").getAttribute("aria-pressed")).toBe("true");
    const select = screen.getByTestId("lent-wh-select") as HTMLSelectElement;
    await screen.findByRole("option", { name: "Main Warehouse" });
    expect(screen.queryByRole("option", { name: "Closed Warehouse" })).toBeNull(); // inactive warehouses are not offered
    fireEvent.change(select, { target: { value: "w1" } });
    expect(input("lent-wh-mobile").value).toBe("+971500000001");
    expect(screen.getByTestId("lent-panel").textContent).toContain("Stock status becomes In warehouse after receiving.");
    expect(screen.queryByTestId("lent-wh-other-name")).toBeNull();
    fireEvent.change(select, { target: { value: "__other__" } });
    expect(input("lent-wh-other-name")).toBeTruthy();
  });

  it("shift shows the new-truck fields and the red hint", async () => {
    await setup().view();
    await click("lent-dest-shift");
    expect(screen.queryByTestId("lent-wh-select")).toBeNull();
    expect(input("lent-shift-truck-no")).toBeTruthy();
    expect(input("lent-shift-truck-name")).toBeTruthy();
    expect(input("lent-shift-mobile")).toBeTruthy();
    expect(input("lent-shift-date").type).toBe("date");
    expect(screen.getByTestId("lent-dest-shift-fields").textContent).toContain("After saving, the first truck shows EMPTY in red");
  });

  it("export shows four mode pills and the fields of the chosen mode", async () => {
    await setup().view();
    await click("lent-dest-export");
    for (const m of ["sea", "road", "train", "air"]) expect(screen.getByTestId(`lent-export-mode-${m}`)).toBeTruthy();
    expect(screen.getByTestId("lent-export-mode-sea").getAttribute("aria-pressed")).toBe("true");
    for (const k of ["containerNo", "sealNo", "vesselVoyage", "blNo", "portOfLoading", "portOfUnloading"]) expect(input(`lent-exp-${k}`)).toBeTruthy();
    await click("lent-export-mode-road");
    for (const k of ["exportTruckNo", "driverMobile", "gatePassNo", "destinationCountry"]) expect(input(`lent-exp-${k}`)).toBeTruthy();
    expect(screen.queryByTestId("lent-exp-containerNo")).toBeNull();
    await click("lent-export-mode-train");
    for (const k of ["wagonNo", "trainNo", "fromStation", "toStation"]) expect(input(`lent-exp-${k}`)).toBeTruthy();
    await click("lent-export-mode-air");
    for (const k of ["awbNo", "flightNo", "fromAirport", "toAirport"]) expect(input(`lent-exp-${k}`)).toBeTruthy();
    expect(screen.getByTestId("lent-dest-export-fields").textContent).toContain("AWB number *");
  });
});

describe("LoadingEntryPanel — validation and submit", () => {
  it("blocks the submit and shows required errors when the truck and warehouse are empty", async () => {
    const { onSubmit, view } = setup();
    await view();
    await click("lent-submit");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByTestId("lent-err-truckNo").textContent).toBe("Required");
    expect(screen.getByTestId("lent-err-warehouse-name").textContent).toBe("Required");
    expect(screen.getByTestId("lent-err-warehouse-mobile").textContent).toBe("Required");
  });

  it("requires the new truck for a shift (and a different one), and the mode's fields for an export", async () => {
    const { onSubmit, view } = setup();
    await view();
    fillTruck();
    await click("lent-dest-shift");
    await click("lent-submit");
    expect(screen.getByTestId("lent-err-shift-toTruckNo")).toBeTruthy();
    expect(screen.getByTestId("lent-err-shift-toDriverMobile")).toBeTruthy();
    type("lent-shift-truck-no", "DXB  44444");
    type("lent-shift-mobile", "+971500000009");
    await click("lent-submit");
    expect(screen.getByTestId("lent-err-shift-toTruckNo").textContent).toBe("The new truck must be a different truck.");
    expect(onSubmit).not.toHaveBeenCalled();

    await click("lent-dest-export");
    await click("lent-submit");
    for (const k of ["containerNo", "blNo", "portOfUnloading"]) expect(screen.getByTestId(`lent-err-export-${k}`).textContent).toBe("Required");
    expect(screen.queryByTestId("lent-err-export-sealNo")).toBeNull();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("a valid warehouse entry calls onSubmit with the typed values, then closes", async () => {
    const { onSubmit, onClose, view } = setup();
    await view();
    await screen.findByRole("option", { name: "Main Warehouse" });
    fillTruck();
    type("lent-truck-name", " Truck D ");
    type("lent-driver-name", "Driver D");
    type("lent-driver-mobile", "+971500000004");
    type("lent-qty", "500");
    type("lent-remarks", "fragile");
    fireEvent.change(screen.getByTestId("lent-wh-select"), { target: { value: "w1" } });
    await click("lent-submit");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      truckNo: "DXB 44444", truckName: "Truck D", driverName: "Driver D", driverMobile: "+971500000004",
      loadingDate: "2026-12-05", quantity: "500", grossWeight: "500.00", netWeight: "490.00",
      destinationKind: "warehouse", warehouseId: "w1", warehouseName: "Main Warehouse", warehouseMobile: "+971500000001", warehouseOther: false,
      remarks: "fragile",
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a valid shift and a valid road export hand over their fields", async () => {
    const { onSubmit, view } = setup({ closeOnSuccess: false });
    await view();
    fillTruck();
    type("lent-qty", "500");
    await click("lent-dest-shift");
    type("lent-shift-truck-no", "dxb 55555");
    type("lent-shift-truck-name", "Truck E");
    type("lent-shift-mobile", "+971500000005");
    await click("lent-submit");
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ destinationKind: "shift", shiftToTruckNo: "DXB 55555", shiftToTruckName: "Truck E", shiftToDriverMobile: "+971500000005" });

    fillTruck();
    type("lent-qty", "10");
    await click("lent-dest-export");
    await click("lent-export-mode-road");
    type("lent-exp-exportTruckNo", "EXP-9");
    type("lent-exp-driverMobile", "+971500000006");
    type("lent-exp-destinationCountry", "Oman");
    await click("lent-submit");
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit.mock.calls[1][0]).toMatchObject({
      destinationKind: "export", exportMode: "road", exportFields: { exportTruckNo: "EXP-9", driverMobile: "+971500000006", destinationCountry: "Oman" },
    });
  });

  it("closeOnSuccess=false clears the form and keeps the panel open", async () => {
    const { onSubmit, onClose, view } = setup({ closeOnSuccess: false });
    await view();
    fillTruck();
    type("lent-wh-mobile", "+971500000001");
    fireEvent.change(screen.getByTestId("lent-dest-warehouse-fields").querySelector("select")!, { target: { value: "__other__" } });
    type("lent-wh-other-name", "Free godown");
    await click("lent-submit");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ warehouseOther: true, warehouseName: "Free godown" });
    expect(onClose).not.toHaveBeenCalled();
    expect(input("lent-truck-no").value).toBe("");
    expect(input("lent-wh-mobile").value).toBe("");
    expect(input("lent-qty").value).toBe("6000");
  });

  it("shows a server refusal in the red box and keeps what the user typed", async () => {
    const onSubmit = vi.fn(async (): Promise<SubmitResult> => ({ ok: false, error: "Advance payment is pending" }));
    const { onClose, view } = setup({ onSubmit });
    await view();
    fillTruck();
    type("lent-wh-mobile", "+971500000001");
    fireEvent.change(screen.getByTestId("lent-dest-warehouse-fields").querySelector("select")!, { target: { value: "__other__" } });
    type("lent-wh-other-name", "Free godown");
    await click("lent-submit");
    expect(screen.getByTestId("lent-error").textContent).toBe("Advance payment is pending");
    expect(input("lent-truck-no").value).toBe("dxb 44444");
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByTestId("lent-submit") as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows the parent's `error` prop and a thrown submit as an error, never a silent failure", async () => {
    await setup({ error: "Loading is not allowed yet" }).view();
    expect(screen.getByTestId("lent-error").textContent).toBe("Loading is not allowed yet");
    cleanup();
    const onSubmit = vi.fn(async (): Promise<SubmitResult> => { throw new Error("boom"); });
    await setup({ onSubmit }).view();
    fillTruck();
    type("lent-wh-mobile", "+971500000001");
    fireEvent.change(screen.getByTestId("lent-dest-warehouse-fields").querySelector("select")!, { target: { value: "__other__" } });
    type("lent-wh-other-name", "G");
    await click("lent-submit");
    expect(screen.getByTestId("lent-error").textContent).toBe("The loading could not be recorded. Please try again.");
  });

  it("disables the submit while the parent is saving", async () => {
    await setup({ submitting: true }).view();
    expect((screen.getByTestId("lent-submit") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("LoadingEntryPanel — registered trucks", () => {
  it("picking a registered truck fills the truck section and passes its id to onSubmit; typing clears the link", async () => {
    const { onSubmit, view } = setup();
    await view();
    await screen.findByRole("option", { name: "DXB 11111 · Truck A" });
    fireEvent.change(screen.getByTestId("lent-pick-truck"), { target: { value: "t1" } });
    expect(input("lent-truck-no").value).toBe("DXB 11111");
    expect(input("lent-truck-name").value).toBe("Truck A");
    expect(input("lent-driver-name").value).toBe("Ali");
    expect(input("lent-driver-mobile").value).toBe("+971500000002");
    fireEvent.change(screen.getByTestId("lent-dest-warehouse-fields").querySelector("select")!, { target: { value: "__other__" } });
    type("lent-wh-other-name", "G");
    type("lent-wh-mobile", "+971500000001");
    await click("lent-submit");
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ truckId: "t1", truckNo: "DXB 11111" });

    type("lent-truck-no", "DXB 99999");
    expect((screen.getByTestId("lent-pick-truck") as HTMLSelectElement).value).toBe("");
  });

  it("works with manual entry only when the truck master cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    await setup().view();
    expect(screen.queryByTestId("lent-pick-truck")).toBeNull();
    expect(input("lent-truck-no")).toBeTruthy();
  });
});

describe("LoadingEntryPanel — languages", () => {
  it("Urdu renders the whole panel right-to-left with Urdu text", async () => {
    lang.current = "ur";
    await setup().view();
    expect(screen.getByTestId("lent-panel").getAttribute("dir")).toBe("rtl");
    expect(screen.getByTestId("lent-overlay").getAttribute("dir")).toBe("rtl");
    expect(screen.getByTestId("lent-panel").textContent).toContain("نئی لوڈنگ اندراج");
    expect(screen.getByTestId("lent-submit").textContent).toContain("تصدیق کریں اور لوڈنگ درج کریں");
    expect(screen.getByTestId("lent-panel").textContent).not.toContain("Confirm & record loading");
  });

  it.each(["ar", "fa", "ps"])("%s is right-to-left, English is left-to-right", async (code) => {
    lang.current = code;
    await setup().view();
    expect(screen.getByTestId("lent-panel").getAttribute("dir")).toBe("rtl");
    expect(screen.getByTestId("lent-panel").textContent).not.toContain("Trucks now");
    cleanup();
    lang.current = "en";
    await setup().view();
    expect(screen.getByTestId("lent-panel").getAttribute("dir")).toBe("ltr");
  });
});

describe("every dictionary key the panel uses exists in all five languages", () => {
  const source = readFileSync("components/erp/loading-entry-panel.tsx", "utf8");
  const dicts = getUiDictionaries() as unknown as Record<string, Record<string, string>>;
  const pairs = new Map<string, string>(); // full key -> English fallback
  for (const m of source.matchAll(/s\.t\(\s*"([a-z0-9_]+)",\s*"([^"]*)"/g)) pairs.set(`lent.${m[1]}`, m[2]);
  for (const m of source.matchAll(/\["([a-z0-9_]+)",\s*"([^"]*)"\]/g)) pairs.set(`lent.${m[1]}`, m[2]);
  for (const m of source.matchAll(/tGlobal\(\s*"([a-z0-9_.]+)",\s*"([^"]*)"/g)) pairs.set(m[1], m[2]);

  it("found the keys", () => expect(pairs.size).toBeGreaterThan(50));
  it.each(["en", "ur", "ar", "fa", "ps"])("%s", (code) => {
    expect([...pairs.keys()].filter((k) => !dicts[code][k])).toEqual([]);
  });
  it("the English fallbacks in the component match the dictionary", () => {
    const drift = [...pairs].filter(([k, fb]) => dicts.en[k] !== fb).map(([k, fb]) => `${k}: "${fb}" vs "${dicts.en[k]}"`);
    expect(drift).toEqual([]);
  });
});

describe("Three-screen loading wiring & multi-language truck board integration", () => {
  it("computes on-board and shifted-away empty truck cards and remaining quantities cleanly", async () => {
    const entries: PanelEntry[] = [
      {
        id: "lp-1",
        truckNo: "DXB 11111",
        truckName: "Truck A",
        driverName: "Ali",
        loadingDate: "2026-12-03",
        quantity: 600,
        unit: "Cartons",
        destination: { kind: "warehouse", warehouse: { id: "w1", name: "Main Warehouse", mobile: "+971500000001" } },
        status: "loaded",
      },
      shiftEntry,
    ];

    const board = truckBoard(entries);
    expect(board).toHaveLength(3);
    expect(board.find((c) => c.truckNo === "DXB 22222")).toMatchObject({ empty: true, onBoard: 0 });
    expect(board.find((c) => c.truckNo === "DXB 11111")).toMatchObject({ empty: false, onBoard: 600 });
    expect(board.find((c) => c.truckNo === "DXB 33333")).toMatchObject({ empty: false, onBoard: 1000 });

    const { rerender } = render(
      <LoadingEntryPanel
        open={true}
        onClose={() => {}}
        lang="en"
        header={{ billNo: "LP-001", goodsName: "Pistachio", unit: "Cartons" }}
        booked={2000}
        loaded={600}
        entries={entries}
        goodsOptions={[
          { key: "0", label: "Pistachio", remaining: 1400 },
          { key: "1", label: "Almond", remaining: 500 },
        ]}
        onSubmit={async () => ({ ok: true })}
      />
    );
    await act(async () => {});
    expect(screen.getByTestId("lent-remaining").textContent).toContain("1,400");
    const cards = screen.getAllByTestId("lent-truck-card");
    expect(cards.some((c) => c.getAttribute("data-truck-no") === "DXB 22222" && c.getAttribute("data-empty") === "true")).toBe(true);
    expect(cards.some((c) => c.getAttribute("data-truck-no") === "DXB 11111" && c.getAttribute("data-empty") === "false")).toBe(true);

    for (const code of ["ur", "ar", "fa", "ps"] as const) {
      lang.current = code;
      rerender(
        <LoadingEntryPanel
          open={true}
          onClose={() => {}}
          lang={code}
          header={{ billNo: "LP-001", goodsName: "Pistachio", unit: "Cartons" }}
          booked={2000}
          loaded={600}
          entries={entries}
          onSubmit={async () => ({ ok: true })}
        />
      );
      await act(async () => {});
      expect(screen.getByTestId("lent-panel").getAttribute("dir")).toBe("rtl");
    }
  });

  it("validates stored payload & destination across Local Purchase, Purchase Booking, and Sales Local schemas", () => {
    const sampleValues: LoadingEntryValues = {
      truckId: "11111111-1111-4111-8111-111111111111",
      truckNo: "dxb 77889",
      truckName: "Flatbed 7",
      driverName: "Tariq",
      driverMobile: "+971500000077",
      loadingDate: "2026-12-06",
      goodsKey: "1",
      quantity: "450",
      grossWeight: "4500",
      netWeight: "4400",
      remarks: "Gate verified",
      destinationKind: "export",
      warehouseId: "",
      warehouseName: "Main Warehouse",
      warehouseMobile: "+971500000001",
      warehouseOther: false,
      shiftToTruckNo: "",
      shiftToTruckName: "",
      shiftToDriverMobile: "",
      shiftDate: "2026-12-06",
      exportMode: "sea",
      exportFields: {
        containerNo: "MSCU1234567",
        sealNo: "SL-99",
        blNo: "BL-2026-01",
        vesselVoyage: "MV Horizon / V12",
        portOfLoading: "Jebel Ali",
        portOfUnloading: "Karachi",
      },
    };

    const dest = buildDestination(sampleValues);
    expect(validateDestination(dest, { truckNo: sampleValues.truckNo }).ok).toBe(true);
    expect(destinationReference(dest)).toBe("BL-2026-01");
    expect(stockStatusOf({ destination: dest })).toBe("at_port");

    const stored = storedEntryFields(sampleValues);
    expect(stored.truckName).toBe("Flatbed 7");
    expect(parseDestination(JSON.stringify(stored.destination))).toEqual(dest);

    // Sales Local loadContainerSchema compatibility check
    const parsedSalesContainer = loadContainerSchema.parse({
      containerNumber: "BL-2026-01",
      containerType: "Truck",
      loadingDate: "2026-12-06",
      truckId: sampleValues.truckId,
      truckRegistrationType: "registered",
      vehicle: "DXB 77889",
      truckName: stored.truckName,
      driver: sampleValues.driverName,
      driverMobile: sampleValues.driverMobile,
      destination: stored.destination,
      items: [{ line: 0, quantity: 450, gross: 4500, net: 4400 }],
    });
    expect(parsedSalesContainer.truckName).toBe("Flatbed 7");
    expect(parsedSalesContainer.destination).toEqual(dest);
  });
});

describe("purchase loading (export details optional) — truck and warehouse mobile optional", () => {
  it("records with no truck, and a warehouse needs only the warehouse picked", async () => {
    const { validateLoadingEntry, blankEntryValues } = await import("@/lib/loading/entry-model");
    const base = { ...blankEntryValues("2026-12-14"), quantity: "10", destinationKind: "warehouse" as const, warehouseId: "w1", warehouseName: "Kabul Main" };
    const strict = validateLoadingEntry(base, { remaining: 100 });
    expect(strict.errors.truckNo).toBeTruthy();
    expect(strict.errors["warehouse.mobile"]).toBeTruthy();
    const relaxed = validateLoadingEntry(base, { remaining: 100, exportOptional: true, truckOptional: true, warehouseMobileOptional: true });
    expect(relaxed.errors.truckNo).toBeUndefined();
    expect(relaxed.errors["warehouse.mobile"]).toBeUndefined();
  });
});

describe("stepped By Road layout (Local Purchase / Local Sales truck entry, owner 23-Dec-2026)", () => {
  const base: LoadingEntryPanelProps = {
    open: true, onClose: () => {}, header: { billNo: "LP-JRN-00000001", goodsName: "Walnut Kernel", unit: "Bags" },
    booked: 2100, loaded: 0, entries: [], stepped: true, onSubmit: async () => ({ ok: true }),
  };
  it("shows Step 1 (By Road truck) first, then Step 2 (load, destination) with Back; Confirm only on Step 2", async () => {
    render(<LoadingEntryPanel {...base} />);
    expect(screen.getByTestId("lent-step-banner").textContent).toContain("Step 1 of 2");
    expect(screen.getByTestId("lent-step1").className).not.toContain("hidden");
    expect(screen.getByTestId("lent-step2").className).toContain("hidden");
    expect(screen.getByTestId("lent-submit").className).toContain("hidden");
    expect(screen.getByTestId("lent-step1").textContent).toContain("By Road (Truck / Trailer)");
    fireEvent.change(screen.getByTestId("lent-truck-no"), { target: { value: "DXB 12345" } });
    await act(async () => { fireEvent.click(screen.getByTestId("lent-step-next")); });
    expect(screen.getByTestId("lent-step-banner").textContent).toContain("Step 2 of 2");
    expect(screen.getByTestId("lent-step-banner").textContent).toContain("Enter the load, destination and remarks.");
    expect(screen.getByTestId("lent-step2").className).not.toContain("hidden");
    expect(screen.getByTestId("lent-submit").className).not.toContain("hidden");
    await act(async () => { fireEvent.click(screen.getByTestId("lent-step-back")); });
    expect((screen.getByTestId("lent-truck-no") as HTMLInputElement).value).toBe("DXB 12345");
  });
  it("the plain (non-stepped) panel is unchanged", () => {
    render(<LoadingEntryPanel {...base} stepped={false} />);
    expect(screen.queryByTestId("lent-step-banner")).toBeNull();
    expect(screen.queryByTestId("lent-step-next")).toBeNull();
    expect(screen.getByTestId("lent-submit").className).not.toContain("hidden");
  });
});
