import { expect, it } from "vitest";
import { datesInOrder, emptyRoute, fieldsOfRoute, goodsWithContainers, newTransit, routeFromOrder, routeFromRecord, withContainers } from "@/lib/shipping/entry-route";
import { calculateBlGoodsItem, type BlGoodsItem } from "@/lib/shipping/entry-goods";
import { bodyFromForm, emptyEntryForm, formFromRecord } from "@/lib/shipping/transport-entries";
import { transportDocument } from "@/lib/reports/transport-entry-print";

const line = (x: Partial<BlGoodsItem> = {}) => ({ id: "1", goodsName: "Rice", qtyNo: 10, qtyName: "BAGS", totalGrossWeight: 500, netWeight: 490, finalAmount: 0, ...x }) as BlGoodsItem;
const way = () => { const r = emptyRoute(); r.loading = { countryId: "pk", country: "Pakistan", placeId: "k", place: "Karachi Port", date: "2026-12-01" }; r.transit = [{ ...newTransit(), country: "Afghanistan", entry: "Spin Boldak", exit: "Torghundi", entryDate: "2026-12-05", exitDate: "2026-12-08" }]; r.receiving = { countryId: "tm", country: "Turkmenistan", placeId: "m", place: "Mary", date: "2026-12-12" }; return r; };

it("the way gives the plain fields and comes back from the saved entry", () => {
  const r = way(), f = { ...emptyEntryForm("sea"), ...fieldsOfRoute(r), importer: "A", exporter: "B" };
  expect(f).toMatchObject({ loadingPort: "Karachi Port", dischargePort: "Mary", etd: "2026-12-01", eta: "2026-12-12", routeCountry: "Pakistan / Afghanistan / Turkmenistan" });
  const body = bodyFromForm("sea", f, [], null, { route: r });
  const back = routeFromRecord({ loading_port: body.loadingPort, discharge_port: body.dischargePort, etd: body.etd, eta: body.eta, report_payload: body.reportPayload });
  expect(back.loading).toEqual(r.loading); expect(back.receiving).toEqual(r.receiving); expect(back.transit[0]).toMatchObject({ country: "Afghanistan", entry: "Spin Boldak", exitDate: "2026-12-08" });
});
it("an entry written before the way was kept still shows its ports and countries", () => {
  expect(routeFromRecord({ loading_port: "Karachi", discharge_port: "Jebel Ali", etd: "2026-01-02T00:00:00Z", report_payload: { booking: { routeCountry: "Pakistan / UAE" } } })).toMatchObject({ loading: { country: "Pakistan", place: "Karachi", date: "2026-01-02" }, transit: [], receiving: { country: "UAE", place: "Jebel Ali", date: "" } });
});
it("dates out of order are noticed, open dates are not", () => {
  const r = way(); expect(datesInOrder(r)).toBe(true); r.loading.date = ""; expect(datesInOrder(r)).toBe(true); r.receiving.date = "2026-12-02"; expect(datesInOrder(r)).toBe(false);
});
it("takes the countries of the order part", () => {
  const o = { loading_country_name: "Pakistan", receiving_country_name: "Turkmenistan", intermediate_stages: [{ countryName: "Afghanistan" }] }, f = { loadingPort: "Chaman, Pakistan", dischargePort: "Herat", etd: "", eta: "" };
  const at = (part: any) => { const r = routeFromOrder(o, part, f); return [r.loading.country, r.receiving.country]; };
  expect(at({ key: "leg-0", leg: 0 })).toEqual(["Pakistan", "Afghanistan"]); expect(at({ key: "leg-1", leg: 1 })).toEqual(["Afghanistan", "Turkmenistan"]); expect(at({ key: "x", role: "to_port" })).toEqual(["Pakistan", "Pakistan"]);
  expect(routeFromOrder(o, { key: "leg-0", leg: 0 } as any, f).loading.place).toBe("Chaman");
});
it("many containers stand on the goods and together on the entry", () => {
  const f = emptyEntryForm("sea"), goods = [line({ containerNo: "MSCU1", sealNo: "S1", containerType: "Dry" }), line({ containerNo: "MSCU2", sealNo: "S2", containerType: "Dry" }), line({ containerNo: "MSCU2", sealNo: "S2" })];
  expect(withContainers("sea", f, goods)).toMatchObject({ containerNumber: "MSCU1, MSCU2", sealNumber: "S1, S2", containerType: "Dry" });
  expect(withContainers("road", { ...f, containerNumber: "TKR-1", containerType: "Trailer" }, goods)).toMatchObject({ containerNumber: "TKR-1", carriedContainer: "MSCU1, MSCU2", containerType: "Trailer" });
  expect(withContainers("air", f, goods)).toBe(f);
});
it("an old entry's one container goes on its goods, several stay where they were", () => {
  const f = { ...emptyEntryForm("sea"), containerNumber: "MSCU1", sealNumber: "S1" };
  expect(goodsWithContainers("sea", f, [line()])[0]).toMatchObject({ containerNo: "MSCU1", sealNo: "S1" });
  const many = { ...f, containerNumber: "MSCU1, MSCU2" }, goods = goodsWithContainers("sea", many, [line()]);
  expect(goods[0].containerNo).toBeUndefined(); expect(withContainers("sea", many, goods).containerNumber).toBe("MSCU1, MSCU2");
  // taken off the last line: the entry has none either
  expect(withContainers("sea", f, [line({ containerNo: "" })]).containerNumber).toBe("");
});
it("counts every price and divide type of the masters", () => {
  const d = { qtyNo: 10, qtyKgs: 100, emptyPerBag: 0, rate1: 2, op: "*", rate2: 1, currency1: "USD", currency2: "USD" }, amount = (priceType: string, divideType = "D/KGs", divideKg?: number) => calculateBlGoodsItem({ ...d, priceType, divideType, divideKg } as any).finalAmount;
  expect(amount("P/KGs")).toBe(2000); expect(amount("P/TON")).toBe(2); expect(amount("P/MT")).toBe(2); expect(amount("P/BAG")).toBe(20); expect(amount("P/KGs", "D/TON")).toBe(2); expect(amount("P/KGs", "D/Maund")).toBe(50); expect(amount("P/KGs", "Bori", 80)).toBe(25);
});
it("the paper names the transit and the container of each line", () => {
  const f = formFromRecord({ bl_number: "BL-1", container_number: "MSCU1", loading_port: "Karachi Port", discharge_port: "Mary", report_payload: {} });
  const doc = transportDocument("en", { mode: "sea", form: f, goods: [line({ containerNo: "MSCU1", sealNo: "S1", containerSize: "40 FT" })], route: way() }, null) as any;
  expect(doc.fields.find((x: any) => x.label.startsWith("Transit")).value).toContain("Spin Boldak → Torghundi"); expect(doc.fields[0].value).toBe("Karachi Port, Pakistan");
  expect(doc.rows[0].c).toContain("MSCU1"); expect(doc.rows[0].c).toContain("40 FT"); expect(doc.fields.some((x: any) => x.value === "MSCU1")).toBe(false);
});
