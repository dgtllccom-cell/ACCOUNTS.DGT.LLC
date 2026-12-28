import { describe, expect, it } from "vitest";
import { dayOf, localDay, narrationLine, shortSerial, transferKind } from "@/lib/reports/narration";

const BANK = "Purchase Bill: DUBAI-0006 | Goods: Pistachio Kernel | Qty: 6,000 BAGS | Gross WT: 300,000 KG | Net WT: 300,000 KG | Purchase Price: 2,550,000 USD | Bank: bank | Transfer Type: Bank | No: 2555 | Date: 2026-12-25 | Notes: sample | System Bill: AE-001-0006 | Manual Bill: DUBAI-0006 | Party: Sample Party | Country: United Arab Emirates | Branch: Dubai City Branch | Payment Currency: AED | Exchange Rate: 3.675 | Paid Amount: 1344976.5";
describe("the posting text in the ledger tables", () => {
  it("keeps what the entry is and leaves out what has its own column", () => {
    expect(narrationLine(BANK)).toBe("Purchase Bill: DUBAI-0006 · Goods: Pistachio Kernel · Qty: 6,000 BAGS · Net WT: 300,000 KG · Purchase Price: 2,550,000 USD · Notes: sample · System Bill: AE-001-0006 · Party: Sample Party");
    expect(narrationLine("Paid to the driver: 500 for diesel")).toBe("Paid to the driver: 500 for diesel");
    expect(narrationLine(null)).toBe("");
  });
  it("names the way it was paid and its number", () => {
    expect(transferKind(BANK)).toEqual({ type: "Bank", no: "2555" });
    expect(transferKind("Purchase Bill: A | Goods: B | Qty: 1 | Business | Customer: inv | Reference: 1213 | Paid Amount: 1")).toEqual({ type: "Business", no: "1213" });
    expect(transferKind("Cash received")).toEqual({ type: "", no: "" });
  });
  it("reads days and serials", () => {
    expect([dayOf("2026-12-24T00:00:00.000Z"), dayOf("2026-12-24"), dayOf(null)]).toEqual(["2026-12-24", "2026-12-24", ""]);
    expect(localDay(new Date(2026, 0, 1))).toBe("2026-01-01");
    expect([shortSerial("AE-00000288"), shortSerial("AREAEDU001-00000055"), shortSerial("AE-001-0055"), shortSerial(null)]).toEqual(["AE-288", "AREAEDU001-55", "AE-001-55", ""]);
  });
});

describe("the journal register on paper", () => {
  it("prints amounts, keeps a number in one piece and shows no empty account box", async () => {
    const { buildUniversalPrintHtml } = await import("@/lib/reports/universal-print-engine");
    const input = { title: "Journal", lang: "en", moduleType: "journal", columns: [{ key: "no", label: "No." }, { key: "debit", label: "DR", format: "currency" }], rows: [{ no: "DRV-00000058\nBUS-00000510", debit: 489510 }] };
    const html = buildUniversalPrintHtml(input as never);
    expect(html).toContain('<span style="white-space: nowrap;">DRV-00000058</span><br /><span style="white-space: nowrap;">BUS-00000510</span>');
    expect(html).toContain("489,510.00"); expect(html).not.toContain("NaN"); expect(html).not.toContain('<div class="account-meta-box">');
    expect(buildUniversalPrintHtml({ ...input, moduleType: "ledger" } as never)).toContain('<div class="account-meta-box">');
  });
});
