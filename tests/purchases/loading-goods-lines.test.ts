import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { accountCompanies } from "@/lib/accounts/account-companies";
import { goodsEntriesPayload, linesWeights, loadedByGoods, overloadedGoods, type LoadingGoodsLine } from "@/lib/purchases/loading-goods-lines";
import { contractLines, loadingGoodsValue } from "@/lib/purchases/loading-value";
import { applyLoadingOverride, loadingGoodsOf, loadingPartiesOf } from "@/lib/reports/trade-documents/loading-documents";
import { purchaseOrderToTradeInput } from "@/lib/reports/trade-documents/from-transaction";
import { validatePurchaseLoadingEntries } from "@/lib/services/purchase-calculation-service";
import { allocateLoadings, loadingFactFromRow } from "@/lib/stock-journal/model";

const line = (goodsName: string, quantityNo: string, gross = "10", empty = "1"): LoadingGoodsLine => ({ goodsName, quantityNo, qtyName: "BAGS", oneQtyKgs: gross, oneEmptyKgs: empty, divideType: "D/KGs", divideWeightValue: "1", qualityReportRef: "", originCountry: "", hsCode: "", allotName: "", brand: "", sizeSpec: "" });
const goods = [{ goodsName: "Almond", qtyNo: 100, totalAmount: 1000, grossWeight: 1000, netWeight: 900 }, { goodsName: "Walnut", qtyNo: 50, totalAmount: 5000, grossWeight: 500, netWeight: 450 }];

describe("several goods in one loading", () => {
  const lines = [line("Almond", "40"), line("Walnut", "10"), line("Almond", "20")];
  const entries = goodsEntriesPayload(lines, goods);

  it("the server accepts them and adds the quantities", () => {
    expect(validatePurchaseLoadingEntries({ entryCount: 3, entries, totalQuantity: 150, previousLoadedQuantity: 0 }).loadedQuantity).toBe(70);
    expect(() => validatePurchaseLoadingEntries({ entryCount: 3, entries, totalQuantity: 60, previousLoadedQuantity: 0 })).toThrow(/exceeds/);
    expect(() => validatePurchaseLoadingEntries({ entryCount: 2, entries, totalQuantity: 150 })).toThrow();
    expect(() => validatePurchaseLoadingEntries({ entryCount: 0, entries: [], totalQuantity: 150 })).toThrow();
  });
  it("weights add up, and one unknown weight never gives a partial total", () => {
    expect(linesWeights(lines, goods, {})).toEqual({ gross: 700, net: 630, tare: 70 });
    expect(linesWeights([line("Almond", "40"), line("Other", "5", "", "")], goods, {}).gross).toBeNull();
  });
  it("each goods is held to its own booked quantity", () => {
    const saved = [{ id: "a", report_payload: { goodsEntries: entries } }, { id: "b", loaded_quantity: 30, report_payload: { goodsName: "Almond", quantityNo: "30" } }];
    expect(loadedByGoods(saved)).toEqual({ Almond: 90, Walnut: 10 });
    expect(loadedByGoods(saved, "a")).toEqual({ Almond: 30 });
    expect(overloadedGoods([line("Almond", "11")], goods, loadedByGoods(saved))).toEqual({ name: "Almond", left: 10 });
    expect(overloadedGoods([line("Almond", "10"), line("Walnut", "40")], goods, loadedByGoods(saved))).toBeNull();
  });
  it("the loading is worth its own goods at their own share of the bill", () => {
    expect(loadingGoodsValue(contractLines(goods), { loaded_quantity: 70, report_payload: { goodsEntries: entries } })).toBe(1600);
  });
  it("stock goes to the goods that were loaded, not first-in-first-out", () => {
    const fact = loadingFactFromRow({ id: "l", loaded_quantity: 70, received_quantity: 0, created_at: "2026-12-16", loading_status: "loaded", report_payload: { goodsEntries: entries } });
    const booked = goods.map((g, i) => ({ lineKey: String(i), goodsName: g.goodsName, goodsId: null, booked: g.qtyNo })) as any;
    const by: Record<string, number> = {};
    for (const c of allocateLoadings(booked, [fact]).chunks as any[]) by[c.lineKey] = (by[c.lineKey] ?? 0) + (c.loaded ?? c.qty);
    expect(by).toEqual({ 0: 60, 1: 10 });
  });
  it("a goods name booked twice is left to the stock rules instead of being guessed", () => {
    expect(goodsEntriesPayload([line("Almond", "5")], [goods[0], goods[0]])[0]).not.toHaveProperty("quantity");
  });
});

describe("loading documents", () => {
  const order = { id: "p", purchase_order_no: "AE-1", currency_code: "USD", created_at: "2026-12-02", form_data: { goodsEntries: goods.map((g) => ({ ...g, qtyName: "Bags", finalAmount: g.totalAmount })) } };
  const payload = { goodsEntries: goodsEntriesPayload([line("Walnut", "10")], goods), partyLinks: {
    importer: { accountId: "00000000-0000-0000-0000-000000000001", accountNo: "ACC-1", accountName: "A", companyId: "00000000-0000-0000-0000-0000000000c1", companyName: "Importer Co" },
    exporter: { accountId: "00000000-0000-0000-0000-000000000002", accountNo: "ACC-2", accountName: "B", companyId: "00000000-0000-0000-0000-0000000000c2", companyName: "Exporter Co" },
    notifyParty: { accountId: "00000000-0000-0000-0000-000000000003", accountNo: "ACC-3", accountName: "C", companyId: "00000000-0000-0000-0000-0000000000c3", companyName: "Notify Co" } } };
  it("print only the loaded goods at their own value, with the chosen parties", () => {
    const base = purchaseOrderToTradeInput(order, { docType: "commercial_invoice", lang: "en", branding: {} as any });
    const out = applyLoadingOverride(base, { quantity: 10, goods: loadingGoodsOf(payload), parties: loadingPartiesOf(payload) });
    expect(out.goods.map((g) => [g.description, g.quantity, g.amount])).toEqual([["Walnut", 10, 1000]]);
    expect(out.totals?.grandTotal).toBe(1000);
    const two = applyLoadingOverride(base, { quantity: 70, goods: [{ name: "Almond", quantity: 60, netWeight: 540, grossWeight: 600 }, { name: "Walnut", quantity: 10, netWeight: 90, grossWeight: 100 }] });
    expect([two.totals?.totalNetWeight, two.totals?.totalGrossWeight, two.totals?.totalQuantity]).toEqual([630, 700, 70]);
    expect([out.seller?.name, out.buyer?.name, out.notifyParty?.name]).toEqual(["Exporter Co", "Importer Co", "Notify Co"]);
    expect(out.seller).not.toHaveProperty("companyId");
  });
  it("a loading without named goods or parties prints as before", () => {
    const base = purchaseOrderToTradeInput(order, { docType: "bilty", lang: "en", branding: {} as any });
    const out = applyLoadingOverride(base, { quantity: 75, goods: loadingGoodsOf({}), parties: loadingPartiesOf({}) });
    expect(out.goods.map((g) => g.quantity)).toEqual([50, 25]);
    expect(out.seller).toEqual(base.seller);
  });
});

it("an account offers every company linked on Account Setup, each once", async () => {
  const id = (n: string) => `00000000-0000-0000-0000-0000000000${n}`;
  const db = new PGlite();
  await db.exec(`
    create table companies (id uuid primary key, name text, legal_name text, country_name text, city_name text, deleted_at timestamptz);
    create table enterprise_accounts (id uuid primary key, company_id uuid, linked_companies jsonb, created_at timestamptz default now());
    create table account_companies (account_id uuid, company_id uuid, created_at timestamptz default now());
    insert into companies (id, name) values ('${id("01")}','One'),('${id("02")}','Two'),('${id("03")}','Three'),('${id("04")}','Gone'),('${id("05")}','Other');
    update companies set deleted_at = now() where name = 'Gone';
    insert into enterprise_accounts values ('${id("a1")}','${id("01")}','[{"id":"${id("01")}"},{"id":"${id("02")}","isPrimary":false},{"companyId":"${id("03")}"},{"id":"${id("04")}"},{"id":"not-an-id"}]'),('${id("a2")}',null,null),('${id("a3")}',null,'{}');
    insert into account_companies values ('${id("a2")}','${id("05")}');`);
  const sql = async (p: TemplateStringsArray, ...v: unknown[]) => (await db.query(p.reduce((q, s, i) => q + s + (i < v.length ? `$${i + 1}` : ""), ""), v)).rows;
  const out = await accountCompanies(sql, [id("a1"), id("a2"), id("a3")]);
  expect(out[id("a1")].map((c) => c.name).sort()).toEqual(["One", "Three", "Two"]);
  expect(out[id("a2")].map((c) => c.name)).toEqual(["Other"]);
  expect(out[id("a3")]).toBeUndefined();
});
