import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Boxes } from "lucide-react";
import { StockSummaryCard, UnitQtyChips } from "@/components/reports/stock-summary-card";
import { hoverDetailsTarget } from "@/components/ui/global-hover-details";

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Stock summary cards", () => {
  it("shows one wrapping chip per unit (no sideways scroll), negative quantities in red", () => {
    const { container } = render(<UnitQtyChips tone="blue" qtyByUnit={{ BAG: 1300, BOX: 3450, CARTON: -20, UNIT: 5 }} unitLabel={(u) => (u === "BAG" ? "بیگ" : u)} />);
    const wrap = container.firstElementChild as HTMLElement;
    expect(wrap.className).toContain("flex-wrap");
    const chips = Array.from(wrap.children).map((c) => c.textContent);
    expect(chips).toEqual(["1,300بیگ", "3,450BOX", "-20CARTON", "5"]);
    expect((wrap.children[2] as HTMLElement).className).toContain("text-rose-700");
    render(<UnitQtyChips tone="blue" qtyByUnit={{}} zero="0" />);
  });

  it("renders title, badge, qty and 'Label: value' lines that the ERP hover bubble reads in full", () => {
    render(
      <StockSummaryCard tone="emerald" icon={Boxes} title="Total Purchase Bills" badge="Bills: 8" qtyLabel="Qty"
        qty={<UnitQtyChips tone="emerald" qtyByUnit={{ BAG: 1300 }} />}
        lines={[{ label: "Gross Wt (Kg)", value: "392,897.00" }, { label: "Net Wt (Kg)", value: "-1.00", negative: true }]}
        testId="card" />
    );
    expect(screen.getByRole("heading", { name: "Total Purchase Bills" })).toBeTruthy();
    expect(screen.getByText("Bills: 8")).toBeTruthy();
    expect(hoverDetailsTarget(screen.getByText("392,897.00"))?.text).toBe("Gross Wt (Kg): 392,897.00");
    expect(screen.getByText("-1.00").className).toContain("text-rose-600");
  });
});
