// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JournalTable, Tip, type WorkTone } from "@/features/clearing-agent/components/journal-table";
import { orderCells, orderRow, orderText } from "@/features/clearing-agent/components/order-cells";
import { allowedParent, parentPathFor } from "@/components/layout/erp-page-actions";
import { DAMAN_SIDEBAR_ITEMS } from "@/components/layout/digital-dock-premium-sidebar";

import { EntryMasterForm } from "@/features/clearing-agent/components/entry-master-form";
import { useErpPageMenuState } from "@/components/layout/erp-page-menu";
import { withFlow } from "@/lib/clearing/order-flow";
import { orderEvents } from "@/lib/clearing/order-stages";
import { printDomFragmentViaModal } from "@/lib/reports/print-dom-fragment";
import { printStore } from "@/lib/store/print-store";

(globalThis as { React?: typeof React }).React = React;
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const Menu = () => <>{useErpPageMenuState().items.map((x) => <button key={x.key} onClick={x.onSelect}>{x.label}</button>)}</>;
type R = { id: string; tone: WorkTone; country: string; branch: string };
const rows: R[] = [{ id: "done", tone: "done", country: "UAE", branch: "Dubai" }, { id: "red", tone: "red", country: "UAE", branch: "Dubai" }, { id: "yellow", tone: "yellow", country: "PK", branch: "Karachi" }];
const show = (level: "super" | "country" | "branch") => render(<JournalTable lang="en" id="x" title="T" heads={[{ group: "G", label: "A" }]} rows={rows} keyOf={(r) => r.id} cells={(r) => [r.id]} tone={(r) => r.tone} place={(r) => r} level={level} onOpen={() => undefined} />);

describe("register table of Shipping & Clearing", () => {
  it("not started first, running next, finished at the bottom", () => {
    const { getAllByTestId } = show("branch");
    expect(getAllByTestId("journal-row").map((r) => r.dataset.tone)).toEqual(["red", "yellow", "done"]);
  });
  it("groups by country and branch for the Super Admin, by branch for a country, not at all for a branch", () => {
    expect(show("super").getAllByTestId("group-row")).toHaveLength(2); cleanup();
    expect(show("country").getAllByTestId("group-row")).toHaveLength(2); cleanup();
    expect(show("branch").queryAllByTestId("group-row")).toHaveLength(0);
  });
  it("a saved order without any work done is not started", () => {
    expect(orderRow({ id: "1", order_no: "A", loading_country_name: "Iran", receiving_country_name: "India", created_at: "2026-12-27" }).tone).toBe("red");
  });
  it("Back stays inside Shipping & Clearing", () => {
    for (const p of ["journal", "import-customs-entry", "list", "entry-master", "general-expenses", "truck-expenses", "order-transfer"]) expect(parentPathFor(`/dashboard/clearing-agent/${p}`)).toMatch(/^\/dashboard\/clearing-agent\//);
  });
  it("the menu has the master form and no agent entry or payment entry", () => {
    const text = JSON.stringify(DAMAN_SIDEBAR_ITEMS, (k, v) => (k === "icon" ? undefined : v));
    expect(text).toContain("/dashboard/clearing-agent/entry-master");
    expect(text).not.toContain("/dashboard/shipping-line/agent-entry");
    expect(text).not.toContain("payment-bill-entry");
  });
  it("Back of a clearing agent's own login leads only to a page it may open", () => {
    expect(allowedParent("/dashboard/clearing-agent/list", true)).toBe("/dashboard/clearing-agent/list");
    expect(allowedParent("/dashboard/clearing-agent/list", false)).toBe("/dashboard/clearing-agent/journal");
  });
  it("one old order with odd data does not stop the register", () => {
    const land = { loading_country_name: "UAE", receiving_country_name: "Iran" };
    for (const o of [{}, { goods_items: null, intermediate_stages: null, progress: null, expense_bills: null, transport_mode: null }, { ...land, transport_mode: "road" }, { ...land, goods_items: [null, { goodsName: "A", warehouseName: "W" }], intermediate_stages: [null] }, { ...land, goods_items: "[]", intermediate_stages: "no" }, { goods_items: {}, intermediate_stages: {} }]) {
      const row = orderRow(withFlow({ id: "1", order_no: null, ...o }) as never);
      render(<div>{orderCells("ur", row, true)}</div>); orderText(row); orderEvents(row.o); cleanup();
    }
  });
  it("on a phone a press opens the details and the next one closes them", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<Tip rows={[["Phone", "123"]]}>Name</Tip>); const b = screen.getByTestId("tip"), tap = () => { fireEvent.mouseEnter(b); fireEvent.focus(b); fireEvent.click(b); };
    tap(); expect(screen.getByRole("tooltip").textContent).toContain("123"); fireEvent.click(b); expect(screen.queryByRole("tooltip")).toBeNull();
  });
  it("the master form keeps its fields when Refresh fails, and its list prints what is chosen", async () => {
    let fail = false; const setup = { import: { rules: { hsCode: { off: true } }, own: [{ key: "x_ticket1", name: "Ticket No.", type: "text", group: "declaration" }] } };
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(fail ? { ok: false, error: { message: "no" } } : { ok: true, data: { setup, canChange: true } }), { status: fail ? 500 : 200 }));
    render(<><EntryMasterForm lang="en" /><Menu /></>); expect(await screen.findByTestId("names-master")).toBeTruthy(); // the numbers by country stand first
    fireEvent.click(screen.getByText("Fields: Import Customs Entry")); await screen.findByText("Ticket No.");
    expect(printDomFragmentViaModal("entry-master-table", "T")).toBe(true);
    expect(printStore.getState().htmlContent).toContain("✓"); printStore.setState({ isOpen: false });
    fail = true; fireEvent.click(screen.getByText("Refresh")); await waitFor(() => screen.getByRole("alert"));
    expect(screen.getByText("Ticket No.")).toBeTruthy(); expect((screen.getByTestId("em-save") as HTMLButtonElement).disabled).toBe(true);
  });
});
