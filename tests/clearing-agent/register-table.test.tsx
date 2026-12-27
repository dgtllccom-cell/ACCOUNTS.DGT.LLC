// @vitest-environment jsdom
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { JournalTable, type WorkTone } from "@/features/clearing-agent/components/journal-table";
import { orderRow } from "@/features/clearing-agent/components/order-cells";
import { parentPathFor } from "@/components/layout/erp-page-actions";
import { DAMAN_SIDEBAR_ITEMS } from "@/components/layout/digital-dock-premium-sidebar";

(globalThis as { React?: typeof React }).React = React;
afterEach(cleanup);
type R = { id: string; tone: WorkTone; country: string; branch: string };
const rows: R[] = [{ id: "done", tone: "done", country: "UAE", branch: "Dubai" }, { id: "red", tone: "red", country: "UAE", branch: "Dubai" }, { id: "yellow", tone: "yellow", country: "PK", branch: "Karachi" }];
const show = (level: "super" | "country" | "branch") => render(<JournalTable lang="en" id="x" title="T" heads={[{ group: "G", label: "A" }]} rows={rows} keyOf={(r) => r.id} cells={(r) => [r.id]} tone={(r) => r.tone} place={(r) => r} level={level} onOpen={() => undefined} />);

describe("register table of Shipping & Clearing", () => {
  it("not started first, running next, finished at the bottom", () => {
    const { getAllByTestId } = show("branch");
    expect(getAllByTestId("journal-row").map((r) => r.dataset.tone)).toEqual(["red", "yellow", "done"]);
  });
  it("groups by country and branch for the Super Admin, by branch for a country, not at all for a branch", () => {
    expect(show("super").getAllByTestId("group-row")).toHaveLength(4); cleanup();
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
});
