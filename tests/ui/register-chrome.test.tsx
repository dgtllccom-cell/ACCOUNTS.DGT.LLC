// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  RegisterBreakdownCard, RegisterStatusCard, RegisterSummaryCard,
  registerBreakdown, registerLevelOf, registerMoney, registerStatus, registerViewLevel, usdTotals, type RegLine,
} from "@/components/registers/register-chrome";

const lines: RegLine[] = [
  { country: "UAE", branch: "Dubai", group: "Credit", currency: "AED", amount: 1000, paid: 1000, isPaid: true },
  { country: "UAE", branch: "Sharjah", group: "Cash", currency: "AED", amount: 500, paid: 100, isPaid: false },
  { country: "Pakistan", branch: "Karachi", group: "Credit", currency: "PKR", amount: 28000, paid: 0, isPaid: false },
];

describe("register level (owner design 18-Dec-2026)", () => {
  it("reads the viewer's level like the Transfer Board", () => {
    expect(registerLevelOf({ isSuperAdmin: true })).toBe("super");
    expect(registerLevelOf({ isGlobalScope: true })).toBe("super");
    expect(registerLevelOf({ roles: ["country_admin"] })).toBe("country");
    expect(registerLevelOf({ roles: ["city_branch_admin"] })).toBe("branch");
    expect(registerLevelOf(null)).toBe("branch");
  });

  it("drills down: country opens the country view, branch opens the branch view", () => {
    expect(registerViewLevel("super", "all", "all")).toBe("super");
    expect(registerViewLevel("super", "UAE", "all")).toBe("country");
    expect(registerViewLevel("super", "UAE", "Dubai")).toBe("branch");
    expect(registerViewLevel("country", "all", "all")).toBe("country");
    expect(registerViewLevel("country", "all", "Dubai")).toBe("branch");
    expect(registerViewLevel("branch", "all", "all")).toBe("branch");
  });
});

describe("register figures — never add different currencies", () => {
  it("groups by country / branch / payment type and keeps currencies apart", () => {
    const byCountry = registerBreakdown(lines, "super");
    expect(byCountry.map((r) => [r.key, r.bills])).toEqual([["UAE", 2], ["Pakistan", 1]]);
    expect(byCountry[0].lines).toEqual([{ currency: "AED", amount: 1500, paid: 1100, balance: 400 }]);
    expect(registerBreakdown(lines, "country").map((r) => r.key).sort()).toEqual(["Dubai", "Karachi", "Sharjah"]);
    expect(registerBreakdown(lines, "branch").map((r) => [r.key, r.bills])).toEqual([["Credit", 2], ["Cash", 1]]);
    expect(registerMoney(lines).map((l) => l.currency)).toEqual(["PKR", "AED"]);
  });

  it("counts bills: total, fully paid, with a balance", () => {
    expect(registerStatus(lines)).toEqual({ total: 3, paid: 1, balance: 2 });
  });

  it("USD totals use the daily rate and leave out a currency with no rate", () => {
    const usd = usdTotals(registerMoney(lines), { USD: 1, AED: 3.675 });
    expect(usd.missing).toEqual(["PKR"]);
    expect(usd.line?.amount).toBeCloseTo(1500 / 3.675, 6);
    expect(usdTotals(registerMoney(lines), null).line).toBeNull();
  });
});

describe("register cards", () => {
  it("shows bills total / paid / balance", () => {
    render(<RegisterStatusCard lang="en" view="super" total={3} paid={1} balance={2} />);
    expect(screen.getByTestId("reg-status-total").textContent).toContain("3");
    expect(screen.getByTestId("reg-status-paid").textContent).toContain("1");
    expect(screen.getByTestId("reg-status-balance").textContent).toContain("2");
  });

  it("Super Admin summary is one USD figure with the rate note", () => {
    render(<RegisterSummaryCard lang="en" view="super" title="Summary" amountLabel="Total Purchase"
      lines={[{ currency: "USD", amount: 100, paid: 40, balance: 60 }]} missing={["PKR"]} />);
    expect(screen.getByTestId("reg-summary-amount-USD").textContent).toBe("USD 100.00");
    expect(screen.getByTestId("reg-summary-rate-note").textContent).toContain("PKR");
  });

  it("a country row opens that country's view; Back returns", () => {
    const onPick = vi.fn();
    const onBack = vi.fn();
    render(<RegisterBreakdownCard lang="ur" view="super" title="x" rows={registerBreakdown(lines, "super")} onPick={onPick} onBack={onBack} backLabel="All" />);
    const rows = screen.getAllByTestId("reg-breakdown-row");
    fireEvent.click(rows.find((r) => r.getAttribute("data-key") === "Pakistan")!);
    expect(onPick).toHaveBeenCalledWith("Pakistan");
    fireEvent.click(screen.getByTestId("reg-breakdown-back"));
    expect(onBack).toHaveBeenCalled();
    expect((screen.getByTestId("reg-breakdown-search") as HTMLInputElement).placeholder).toContain("ملک");
  });
});
