import { describe, expect, it } from "vitest";
import { balanceText, renderStatement, sideOf, statementColumns, statementParts, type StatementData } from "@/lib/reports/ledger-paper";
import { usdOf } from "@/lib/reports/ledger-list";

const line = { date: "2026-12-01", serial: "AE-1", user: "U-1", branch: "B-1", book: "B/R", bookNo: "7", type: "Purchase Booking", number: "PB-9", details: ["Walnut <x>", "Gross 10 KG"], debit: 100, credit: 0, balance: 100, rate: 3.675, drUsd: 27.21, crUsd: 0, balanceUsd: 27.21 };
const data: StatementData = { company: { name: "Test Company", logo: "/l.png", address: "Street", phone: "1", email: "a@b" }, branch: "Test Branch", account: { name: "Holder", code: "ACC-1", manualNo: "M-1", type: "Bank", branch: "Test Branch", country: "UAE", currency: "AED", mobile: "", whatsapp: "", email: "" }, creditNormal: false, from: "2026-01-01", to: "2026-12-31", opening: 0, debit: 100, credit: 0, closing: 100, usd: { debit: 27.21, credit: 0, closing: 27.21 }, lines: [line], filter: "", printedBy: "Owner", printedAt: "x" };
const all = { landscape: true, z: 1, shows: () => true };

describe("ledger statement paper", () => {
  it("prints every column of the table, the summary and always the company signature", () => {
    const html = renderStatement(data, "en", all);
    for (const c of statementColumns("en", true)) expect(html).toContain(`>${c.label}</th>`);
    expect(html).toContain("Statement summary"); expect(html).toContain("Walnut &lt;x&gt;");
    const bare = renderStatement(data, "en", { ...all, shows: () => false });
    expect(bare).toContain("Company signature"); expect(bare).toContain("Company stamp"); expect(bare).not.toContain("Statement summary"); expect(bare).not.toContain("<th style");
  });
  it("each part and column can be switched off on its own", () => {
    const full = renderStatement(data, "en", all).length;
    for (const k of [...statementParts("en").map((x) => x.key), ...statementColumns("en", true).map((c) => `c_${c.key}`)]) expect(renderStatement(data, "en", { ...all, shows: (x) => x !== k }).length, k).toBeLessThan(full);
  });
  it("has no dollar column or figure for a country or branch user", () => { const html = renderStatement({ ...data, usd: null }, "en", all); expect(html).not.toContain("USD"); expect(html).not.toContain("27.21"); });
  it("writes a balance with the side it stands on", () => {
    expect([sideOf(5, false), sideOf(-5, false), sideOf(5, true), sideOf(-5, true), sideOf(0, true)]).toEqual(["DR", "CR", "CR", "DR", ""]);
    expect(balanceText(-1234.5, false)).toBe("1,234.50 CR");
  });
  it("turns to dollars only with a known rate", () => { expect(usdOf(367.5, "AED", { AED: 3.675 })).toBe(100); expect(usdOf(5, "USD", {})).toBe(5); expect(usdOf(5, "PKR", {})).toBeNull(); });
});
