import { describe, expect, it } from "vitest";
import { leftOf, oneLoading, runningBalance, shareOut, sumQty, type BillCheck, type CheckGoods } from "@/lib/bill-check/model";
import { documentColumns, documentsOf, freshConfig, renderDocument } from "@/lib/bill-check/documents";
import { renderBillCheckPrintHtml } from "@/lib/bill-check/print-html";
import { sayIn } from "@/lib/bill-check/say";
import { paidOf, sectionsOf } from "@/lib/bill-check/sections";
import { brief } from "@/lib/bill-check/service";
import { goodsPosition, type BoardKind, type BoardRow } from "@/lib/transfer-board/model";

const q = (qty: number, unit = "Bags", gross = qty * 51, net = qty * 50) => ({ qty, unit, gross, net });
const goods = (name: string, qty: number): CheckGoods => ({ name, brand: "", size: "", hs: "080231", origin: "", lot: "", q: q(qty), price: 2, perUnit: false, currency: "USD", amount: qty * 100, final: null, rate: "", loaded: null, sold: null });
const party = { name: "Supplier", code: "C-1", company: "", country: "", currency: "AED", taxNo: "", person: "", contact: "", address: "" };
const bill = (kind: BoardKind, over: Partial<BillCheck> = {}): BillCheck => ({
  row: { id: "b1", kind, bookingNo: "AE-1", billNo: "", superSerial: "", countrySerial: "", branchSerial: "", date: "2026-12-14", countryId: "", countryName: "UAE", branchId: "", branchName: "Dubai", userId: "", userName: "", purchaseAccount: party, salesAccount: party,
    goodsName: "Walnut", unit: "Bags", qty: 100, grossKg: 0, netKg: 0, transport: null, bill: { currency: "USD", total: 10000, advance: 0, paid: 0, remaining: 10000 }, goods: goodsPosition({ billQty: 100, entered: 0, goneOut: 0 }), payments: [], editHref: "/edit" } as BoardRow,
  company: "DGT", notify: "", dr: party, cr: party, goods: [goods("Walnut", 100)], loads: [], entries: [], transfers: [], sales: null, soldTotal: null,
  payments: [
    { id: "p1", serial: "PAYM-1", date: "2026-12-14", user: "A", kind: "advance", method: "", details: "TT", dr: party, cr: { name: "Bank", code: "B-1" }, roznamcha: "SA-1", amount: 3675, currency: "AED", rate: 3.675, applied: 1000 },
    { id: "p2", serial: "PAYM-2", date: "2026-12-15", user: "A", kind: "remaining", method: "", details: "TT", dr: party, cr: { name: "Bank", code: "B-1" }, roznamcha: "SA-4", amount: 2000, currency: "USD", rate: 1, applied: 2000 },
  ], ...over,
});
const en = sayIn("en");

describe("Journal Bill Checking", () => {
  it("never adds different units and keeps an unknown figure unknown", () => {
    expect(sumQty([q(10), q(5), q(3, "Cartons")]).map((x) => [x.unit, x.qty])).toEqual([["Bags", 15], ["Cartons", 3]]);
    expect(sumQty([q(10), { qty: null, unit: "bags", gross: 1, net: 1 }])[0].qty).toBeNull();
    expect(leftOf([q(100)], [q(40)])[0]).toMatchObject({ qty: 60, net: 3000 });
    expect(leftOf([q(100)], [])[0].qty).toBe(100);
  });
  it("gives loadings to the goods line with that name, and does not guess between two lines of one name", () => {
    expect(shareOut([{ name: "Walnut", unit: "Bags" }, { name: "Cumin", unit: "Bags" }], [{ name: "cumin", q: q(7) }]).map((x) => x?.qty)).toEqual([0, 7]);
    expect(shareOut([{ name: "Walnut", unit: "Bags" }, { name: "Walnut", unit: "Bags" }], [{ name: "Walnut", q: q(7) }])).toEqual([null, null]);
  });
  it("counts the balance in the bill's currency after every payment, and stops when a share is not known", () => {
    expect(runningBalance(10000, bill("purchase_booking").payments)).toEqual([9000, 7000]);
    expect(runningBalance(10000, [{ applied: null }, { applied: 5 }])).toEqual([null, null]);
    expect(paidOf(bill("purchase_booking"))).toEqual({ paid: 3000, balance: 7000, pct: 30 });
  });
  it("shows the purchase without sales, the entry CR first and the payments below the loadings; sales only on the warehouse bill", () => {
    const entries = [{ type: "CR" as const, serial: "SA-2", account: party, details: "", amount: 1, currency: "AED", date: "" }, { type: "DR" as const, serial: "SA-1", account: party, details: "", amount: 1, currency: "AED", date: "" }];
    const s = sectionsOf(bill("purchase_booking", { entries }), en);
    expect(s.map((x) => x.id)).toEqual(["goods", "loads", "entry", "payments"]);
    expect(s[2].rows.map((r) => r.cells[0][0].tag)).toEqual(["CR", "DR"]);
    expect(sectionsOf(bill("local_purchase", { sales: [], soldTotal: [] }), en).map((x) => x.id)).toEqual(["goods", "loads", "sales"]);
    for (const x of s) for (const r of x.rows) expect(r.cells).toHaveLength(x.columns.length);
  });
  it("offers each page its own papers; a packing list carries no price", () => {
    expect(documentsOf(bill("purchase_booking"))).toContain("import"); expect(documentsOf(bill("sales_booking"))).toContain("export");
    expect(documentsOf(bill("local_sales"))).not.toContain("export"); expect(documentsOf(bill("local_purchase"))[0]).toBe("invoice");
    const pack = renderDocument(bill("sales_booking"), "packing", en, freshConfig("packing"), {}), sale = renderDocument(bill("sales_booking"), "export", en, freshConfig("export"), { notify: "Gulf <b>Clearing" });
    expect(pack).not.toContain("USD 10,000.00"); expect(sale).toContain("USD 10,000.00"); expect(sale).toContain("Gulf &lt;b&gt;Clearing");
    expect(documentColumns(bill("sales_booking"), true, en).map((c) => c.key)).not.toContain("price");
  });
  it("prints in the chosen language and hides what the settings take out", () => {
    const cfg = { ...freshConfig("export"), on: { g_hs: false, sign: false } }, html = renderDocument(bill("sales_booking"), "export", sayIn("ur"), cfg, {});
    expect(html).toContain('dir="rtl"'); expect(html).not.toContain("080231"); expect(html).not.toContain('class="sg"');
    expect(renderBillCheckPrintHtml(bill("purchase_booking"), en, { orientation: "landscape", printedAt: "" })).toContain("PAYM-2");
  });
  it("leaves out of a posting text what the bill already shows", () => {
    expect(brief("Purchase Bill: A | Goods: Walnut | Qty: 1 | Gross WT: 1 KG | Bank: TT | No: TT-1 | Date: 2026-12-26")).toBe("Bank: TT | No: TT-1");
    expect(brief("CR: Payable - Local Vendor")).toBe("CR: Payable - Local Vendor");
  });
});

describe("what a loading page prints", () => {
  const load = (id: string, qty: number, container: string) => ({ id, no: "L-1", goods: "Rice", container, bl: "BL1", seal: "", truck: "", driver: "", q: { qty, unit: "BAGS", gross: qty * 2, net: qty } });
  const bill = { loads: [load("a", 10, "C1"), load("b", 20, "C2"), load("c", 5, "C3")] } as never;
  it("one loading, several containers as one, or the whole bill", () => {
    expect(oneLoading(bill, ["b"])?.load).toBe(1);
    const both = oneLoading(bill, ["a", "b"])!;
    expect(both.load).toBe(0); expect(both.check.loads).toHaveLength(2); expect(both.check.loads[0]).toMatchObject({ container: "C1, C2", q: { qty: 30, gross: 60, net: 30 } });
    expect(oneLoading(bill, [])).toMatchObject({ check: bill });
    expect(oneLoading(bill, ["old"], 2)?.load).toBe(2);
  });
  it("never shows another loading instead of the asked one", () => {
    expect(oneLoading(bill, ["x"])).toBeNull(); expect(oneLoading(bill, ["a", "x"])).toBeNull(); expect(oneLoading(bill, ["x"], 9)).toBeNull();
  });
});
