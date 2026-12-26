import { describe, expect, it } from "vitest";
import { saleDetailMoney, saleEntryKey, saleShareAmounts } from "@/lib/sales/loading-bill-detail";
import { groupLoadingEntries } from "@/lib/purchases/loading-bill-detail";
import { buildLoadingPrint } from "@/lib/reports/loading-advice-prints";

const fx = { finalCurrency: "AED", originalCurrency: "USD", rate: 3.6724, operator: "*" as const, billFinal: 1000, billOriginal: 272.3, received: 400, advance: 300, remaining: 600 };
const local = { ...fx, originalCurrency: null, rate: null, billOriginal: null };

describe("saleDetailMoney / saleShareAmounts", () => {
  it("shows the bill in the sale currency with the final below, from the existing LoadingFinance", () => {
    const m = saleDetailMoney(fx, 1300);
    expect(m.purchaseCurrency).toBe("USD");
    expect(m.finalCurrency).toBe("AED");
    expect(m.total).toBe(272.3);
    expect(m.final).toBe(1000);
    expect(m.paidFinal).toBe(300);
    expect(m.billRemainingFinal).toBe(600);
    expect(m.rateLabel).toBe("× 3.6724");
    expect(m.single).toBeUndefined();
    const a = saleShareAmounts(m, 650);
    expect(a.final).toBe(500);
    expect(a.paidFinal).toBe(150);
    expect(a.remainingFinal).toBe(300); // 500 − received share 200
  });
  it("one currency when the viewer may not see FX; all — without finance", () => {
    const m = saleDetailMoney(local, 1300);
    expect(m.single).toBe(true);
    expect(m.purchaseCurrency).toBe("AED");
    expect(m.total).toBe(1000);
    expect(saleShareAmounts(m, 650).purchase).toBe(500);
    const none = saleDetailMoney(null, 1300);
    expect(none.total).toBeNull();
    expect(saleShareAmounts(none, 650).purchase).toBeNull();
  });
});

describe("saleEntryKey", () => {
  it("groups the containers of one New Loading (same B/L, date, vessel)", () => {
    const r = (id: string, bl: string, date = "2026-12-04") => ({ id, loading_date: date, details: { bl, vessel: "MSC" } });
    const g = groupLoadingEntries([r("a", "BL-1"), r("b", "BL-1"), r("c", "BL-2"), r("d", "")], saleEntryKey);
    expect(g.map((x) => x.rows.map((y) => y.id))).toEqual([["a", "b"], ["c"], ["d"]]);
  });
});

describe("sale loading print", () => {
  it("uses the sales words and drops the Final column for a one-currency bill", () => {
    const html = buildLoadingPrint({
      lang: "en", dir: "ltr", say: (_k, fb) => fb, kind: "loading", side: "sale",
      company: { name: "DGT", branchLine: "Dubai", contact: "", logoUrl: "" }, serial: "LE-000001", billNo: "SO-1", bl: "BL-1",
      parties: { shipper: { name: "A", address: "" }, consignee: { name: "B", address: "" }, notify: { name: "", address: "" }, deliveryAgent: "" },
      places: { receipt: "", loadingPort: "Cat Lai", loadingCountry: "Vietnam", dischargePort: "Karachi", dischargeCountry: "Pakistan", delivery: "" },
      vessel: "MSC", voyage: "", loadingDate: "2026-12-04", expectedArrival: "", unit: "CARTONS",
      containers: [{ no: "C1", size: "40 FT", seal: "S1", lines: [{ goods: "Cashew", hs: "", origin: "" }], qty: 500, gross: 10950, net: 10000 }],
      amounts: { purchase: 384.62, final: null, paid: 115.38, remaining: 230.77 }, currency: "AED", finalCurrency: "", rateLabel: "—", remarks: "", issue: "",
    });
    expect(html).toContain("Sale amount");
    expect(html).toContain("Advance received");
    expect(html).toContain("Sales booking");
    expect(html).not.toContain("Purchase booking");
    expect(html).not.toContain(">Final (");
  });
});
