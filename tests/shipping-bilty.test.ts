import { expect, it } from "vitest";
import { biltyHtml } from "@/lib/reports/bilty-print";
import { biltyFacts, biltyOf, emptyBilty, lastHead } from "@/lib/shipping/bilty";
import { bodyFromForm, emptyEntryForm } from "@/lib/shipping/transport-entries";

const goods = [{ id: "g1", goodsName: "بادام", goodsBrand: "A", goodsSize: "", qtyNo: 500, qtyName: "بوری", warehouse: "گودام 1" }, { id: "g2", goodsName: "کشمش", goodsBrand: "", goodsSize: "", qtyNo: 100, qtyName: "بوری", warehouse: "گودام 1" }] as never[];
const form = { ...emptyEntryForm("road"), blNumber: "TRK-1", containerNumber: "TLK-901", driverName: "Driver", importer: "Buyer", exporter: "Seller", loadingPort: "Chaman", dischargePort: "Quetta", etd: "2026-12-28" };
const bilty = { ...emptyBilty(), advance: "20000", fares: { g1: "120", g2: "90.5" }, owners: { g2: "Second Owner" }, expenses: [{ name: "مزدوری", amount: "3500" }] };

it("adds up the freight and takes what is not written from the entry", () => {
  const x = biltyFacts(bilty, form, goods);
  expect(x).toMatchObject({ routeNo: "TRK-1", freight: 69050, paid: 20000, left: 49050, quantity: 600, spent: 3500, sender: "Seller", receiver: "Buyer", warehouse: "گودام 1", from: "Chaman", to: "Quetta" });
  expect(x.lines.map((l) => [l.owner, l.total])).toEqual([["Buyer", 60000], ["Second Owner", 9050]]);
});
it("prints both papers in all five languages, with no missing word and nothing that can run", () => {
  const x = biltyFacts({ ...bilty, remarks: "<img src=x onerror=1>" }, form, goods);
  for (const lang of ["en", "ur", "ar", "fa", "ps"] as const) for (const kind of ["route", "freight"] as const) { const h = biltyHtml(kind, lang, x); expect(h).not.toMatch(/bilty\.[a-z]|undefined|NaN|<img/); expect(h).toContain("TLK-901"); expect(h.includes("Truck No.")).toBe(lang === "en"); expect(h.includes("ٹرک نمبر")).toBe(lang === "ur"); } // only the chosen language stands on the paper
  // no company of our own is written: each branch has its own
  expect(biltyHtml("route", "ur", x)).not.toMatch(/Asmatullah|عصمت/);
  expect(biltyHtml("route", "ur", x)).toContain("راستہ بلٹی"); expect(biltyHtml("freight", "ur", x)).toContain("49,050 PKR"); expect(biltyHtml("route", "ur", x)).toContain("A4 landscape");
});
it("shows the logo of the branch, no picture of our own, and the number under the code", () => {
  const head = { ...bilty.head, logo: "/logos/branch.png" }, h = biltyHtml("freight", "ur", biltyFacts(bilty, form, goods)), r = biltyHtml("route", "ur", biltyFacts({ ...bilty, head }, form, goods));
  expect(h).toMatch(/data-document-qr="76"[\s\S]{0,200}سمری نمبر[\s\S]{0,80}TRK-1/);
  expect(r).toContain('src="/logos/branch.png"'); expect(biltyHtml("route", "ur", biltyFacts({ ...bilty, head: { ...head, logo: "javascript:alert(1)" } }, form, goods))).not.toContain("javascript");
  expect(r.replace(/<svg data-document-qr[^>]*><\/svg>/, "")).not.toContain("<svg");
});
it("is kept with a truck entry only, and its letterhead comes back on the next one", () => {
  const body = bodyFromForm("road", form, goods, null, { bilty });
  expect(biltyOf(body.reportPayload.bilty)).toEqual(bilty);
  expect(bodyFromForm("sea", form, goods, null, { bilty }).reportPayload.bilty).toBeUndefined();
  expect(lastHead([{ city_branch_id: "other", report_payload: { bilty: { head: { name: "Another company" } } } }, { city_branch_id: "b1", report_payload: {} }, { city_branch_id: "b1", report_payload: { bilty: { head: { ...bilty.head, phones: "081-0000000" } } } }], "b1")?.phones).toBe("081-0000000");
  expect(lastHead([{ report_payload: { bilty } }])).toBeUndefined();
  // no number written: the server gives the next serial of the branch; a written number stays
  expect(bodyFromForm("road", { ...form, blNumber: "" }, goods).autoNumber).toBe(true); expect(body.autoNumber).toBeUndefined();
});
