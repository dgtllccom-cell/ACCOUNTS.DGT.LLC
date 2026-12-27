import { describe, expect, it } from "vitest";
import { DAMAN_SIDEBAR_ITEMS, visibleMenuHrefsFor } from "@/components/layout/digital-dock-premium-sidebar";
import { parentPathFor } from "@/components/layout/erp-page-actions";
import { sidebarTree } from "@/lib/navigation/sidebar";
import { enterpriseRolePermissions } from "@/lib/permissions/enterprise-roles";
import { evaluateRouteAccess } from "@/lib/navigation/route-policy";
import { translateHeader } from "@/lib/i18n/table-headers";
import { t } from "@/lib/i18n/ui";
import { keepHiddenMoney, redactFinancialFields } from "@/lib/purchases/loading-redaction";
import { canTouchEntry, ownersForWrite } from "@/lib/shipping/entry-access";
import { calculateBlGoodsItem } from "@/lib/shipping/entry-goods";
import { ENTRY_MODES, ENTRY_STATUSES, MODES, bodyFromForm, byWork, emptyEntryForm, formFromOrder, formFromRecord, goodsFromOrder, modeFilter, modeOf, orderParts, problemOf, statusWord, toneOf, wayFields, type EntryMode } from "@/lib/shipping/transport-entries";
import { shippingBlRecordCreateSchema, shippingBlRecordUpdateSchema } from "@/lib/api/erp-validation";

const REMOVED = ["Shipping Account Access", "Shipping Account Approvals", "Shipping Accounts Setup"];
const walk = (nodes: any[]): any[] => nodes.flatMap((n) => [n, ...walk(n.children ?? [])]);

describe("Shipping & Clearing menu", () => {
  const all = walk(DAMAN_SIDEBAR_ITEMS as any[]), section = all.find((n) => n.key === "sub-shipping-line");
  it("has no account entries: accounts are made in New Entry > New Account", () => {
    expect(all.filter((n) => REMOVED.includes(n.label))).toEqual([]);
    for (const list of [all, walk(sidebarTree as any[])]) {
      const hrefs = list.map((n) => String(n.href ?? ""));
      expect(hrefs.filter((h) => /shipping-line\/account-(access|approvals)/.test(h))).toEqual([]);
    }
    expect(section.children.filter((c: any) => /account/i.test(`${c.label} ${c.href}`))).toEqual([]);
    const newEntry = all.find((n) => n.key === "new-entry");
    expect(walk(newEntry.children).some((n) => n.href === "/dashboard/accounts/setup")).toBe(true);
  });
  it("no role gets the removed entries back in the menu it is shown", () => {
    for (const role of ["super_admin", "country_admin", "city_branch_admin", "shipping_line_admin", "shipping_line_user", "country_operations_admin"]) {
      const hrefs = visibleMenuHrefsFor([role], (enterpriseRolePermissions as any)[role] ?? ["*:*"], { operationalDomains: ["shipping"], canViewFinancials: true });
      expect(hrefs.filter((h) => /shipping-line\/account-/.test(h)), role).toEqual([]);
    }
  });
  it("lists the four entries, in both menus, translated, and the gate opens them to whoever opens BL Entry", () => {
    expect(section.children.map((c: any) => c.label).slice(1, 5)).toEqual(["BL Entry", "Truck Entry", "Air Entry", "Train Entry"]);
    expect(section.children.map((c: any) => c.href).slice(1, 5)).toEqual(ENTRY_MODES.map((m) => MODES[m].href));
    const old = walk(sidebarTree as any[]).map((n) => n.href);
    for (const m of ENTRY_MODES) expect(old).toContain(MODES[m].href);
    for (const lang of ["ur", "ar", "fa", "ps"]) for (const c of section.children.slice(1, 5)) expect(translateHeader(lang, c.label)).not.toBe(c.label);
    for (const role of ["shipping_line_user", "shipping_line_admin", "city_branch_admin", "accountant", "staff_user"]) {
      const permissions = (enterpriseRolePermissions as any)[role] ?? [], can = (pathname: string, domain: string) => evaluateRouteAccess({ pathname, permissions, roles: [role], operationalDomains: [domain], canViewFinancials: true }).allowed;
      for (const m of ENTRY_MODES) { expect(can(MODES[m].href, "shipping"), `${role} ${m}`).toBe(can(MODES.sea.href, "shipping")); expect(can(MODES[m].href, "business")).toBe(false); }
    }
  });
});

it("Back goes to the Shipping Line page, not to the dashboard", () => {
  for (const m of ENTRY_MODES) expect(parentPathFor(MODES[m].href)).toBe("/dashboard/shipping-line");
});

describe("the four ways stay apart", () => {
  const rec = (shippingType?: string) => ({ report_payload: shippingType === undefined ? {} : { shippingType } });
  it("reads the way from the value the BL form always wrote; anything else is a sea BL", () => {
    expect([rec(), rec(""), rec("By Sea"), rec("By Road"), rec("By Air"), rec("By Rail"), rec("by_rail"), {}].map(modeOf)).toEqual(["sea", "sea", "sea", "road", "air", "rail", "rail", "sea"]);
    for (const m of ENTRY_MODES) expect(modeOf(rec(MODES[m].stored))).toBe(m);
  });
  it("asks the database for one way only", () => {
    expect(modeFilter("road")).toBe('report_payload->>shippingType.in.("By Road","by_road")');
    expect(modeFilter("sea")).toBe('report_payload->>shippingType.is.null,report_payload->>shippingType.not.in.("By Road","by_road","By Air","by_air","By Rail","by_rail")');
  });
  it("shows not started first (red), running (yellow), complete at the bottom", () => {
    expect(ENTRY_STATUSES.map(toneOf)).toEqual(["red", "red", "yellow", "yellow", "yellow", "done", "done"]);
    expect(byWork(["delivered", "in_transit", "draft", "arrived", null].map((shipment_status) => ({ shipment_status }))).map((r) => r.shipment_status)).toEqual(["draft", null, "in_transit", "arrived", "delivered"]);
  });
  it("every word exists in all five languages", () => {
    const words = ENTRY_MODES.flatMap((m) => { const c = MODES[m]; return [c.title, c.formTitle, c.newEntry, c.search, c.empty, c.step, c.vehicle, ...wayFields(c).flatMap((f) => [f.word, ...(f.options ?? []).map((o) => o.word)])]; }).concat(ENTRY_STATUSES.map(statusWord));
    for (const [key] of words) for (const lang of ["en", "ur", "ar", "fa", "ps"]) expect(t(lang as any, key as any, "MISSING"), `${lang} ${key}`).not.toBe("MISSING");
    for (const [key] of words) expect(t("ur", key as any), key).not.toBe(t("en", key as any));
  });
});

const line = { id: "a", goodsName: "Walnuts", goodsSize: "", goodsBrand: "", goodsOrigin: "", hsCode: "", allotName: "", warehouse: "", wAcc: "", qtyName: "BAGS", qtyNo: 10, qtyKgs: 50, emptyPerBag: 1, priceType: "P/KGs", divideType: "D/KGs", currency1: "USD", rate1: 2, op: "*", currency2: "AED", rate2: 3.67, qualityReportStatus: "", ...calculateBlGoodsItem({ qtyNo: 10, qtyKgs: 50, emptyPerBag: 1, priceType: "P/KGs", divideType: "D/KGs", currency1: "USD", rate1: 2, op: "*", currency2: "AED", rate2: 3.67 }) };
const filled = (mode: EntryMode) => {
  const f: any = { ...emptyEntryForm(mode), importer: "Buyer", exporter: "Seller", eta: "2026-12-20", etd: "2026-12-10", routeCountry: "UAE / Pakistan", carrierRemarks: "Handle dry", sealNumber: "S-1" };
  for (const x of wayFields(MODES[mode])) if (!x.type || x.type === "carrier" || x.type === "tel") f[x.key] = `${x.key}-1`; else if (x.type === "number") f[x.key] = "12"; else if (x.options) f[x.key] = x.options[0].value;
  return f as ReturnType<typeof emptyEntryForm>;
};
/** what the API keeps of a create body */
const stored = (b: any) => ({ id: "r1", bl_number: b.blNumber, shipping_line_name: b.shippingLineName, shipping_line_id: b.shippingLineId, container_number: b.containerNumber, vessel_name: b.vesselName, voyage_number: b.voyageNumber, loading_port: b.loadingPort, discharge_port: b.dischargePort, eta: b.eta, etd: b.etd, shipment_status: b.shipmentStatus, debit: b.debit, credit: b.credit, currency_code: b.currencyCode, report_payload: { ...b.reportPayload, importer: b.importer, exporter: b.exporter, notifyParty: b.notifyParty, carrierRemarks: b.remarks } });

describe("fields of an entry", () => {
  it.each(ENTRY_MODES)("%s: everything written on the form is valid, saved and read back", (mode) => {
    const f = filled(mode), body = bodyFromForm(mode, f, [line] as any), parsed = shippingBlRecordCreateSchema.parse(JSON.parse(JSON.stringify(body)));
    expect(problemOf(mode, f)).toBeNull();
    expect(parsed.transportMode).toBe(mode);
    expect(body.debit).toBe(line.finalAmount);
    const back = formFromRecord(stored(parsed));
    for (const x of wayFields(MODES[mode])) expect(back[x.key], x.key).toBe(f[x.key]);
    expect(back).toMatchObject({ importer: "Buyer", exporter: "Seller", routeCountry: "UAE / Pakistan", carrierRemarks: "Handle dry", eta: "2026-12-20", etd: "2026-12-10" });
    expect(modeOf(stored(parsed))).toBe(mode);
  });
  it("keeps each way's own fields and none of another way", () => {
    const own = (m: EntryMode) => bodyFromForm(m, { ...filled(m), vesselName: "Ghost", driverName: "Ali", hawbNo: "H-1" }, []);
    expect(own("road")).toMatchObject({ vesselName: null, voyageNumber: null, containerNumber: "containerNumber-1", reportPayload: { shippingType: "By Road", transport: { driverName: "Ali", driverPhone: "driverPhone-1", trailerNo: "trailerNo-1" } } });
    expect(own("air")).toMatchObject({ vesselName: null, containerNumber: null, voyageNumber: "voyageNumber-1", reportPayload: { shippingType: "By Air", transport: { hawbNo: "H-1", pieces: "12", chargeableWeight: "12" } } });
    expect(own("rail")).toMatchObject({ vesselName: null, containerNumber: "containerNumber-1", voyageNumber: "voyageNumber-1", reportPayload: { shippingType: "By Rail" } });
    expect(own("sea")).toMatchObject({ vesselName: "Ghost", reportPayload: { shippingType: "By Sea", transport: {} } });
  });
  it("invents nothing: no date, no status and no sample goods that nobody wrote", () => {
    expect(emptyEntryForm("sea")).toMatchObject({ eta: "", etd: "", bookingDate: "", shipmentStatus: "draft" });
    expect(formFromRecord({ id: "x", eta: null, etd: null, report_payload: {} })).toMatchObject({ eta: "", etd: "", issueDate: "", bookingDate: "", containerType: "" });
  });
  it("names what is missing, with its step", () => {
    expect(problemOf("sea", emptyEntryForm("sea"))).toMatchObject({ step: 1 });
    expect(problemOf("road", { ...filled("road"), containerNumber: " " })).toMatchObject({ step: 2, name: ["tent.truck_no", "Truck No."] });
    expect(problemOf("sea", { ...filled("sea"), shippingLineName: "" })).toMatchObject({ step: 2, name: ["bler.col_shipping_line", "Shipping Line"] });
    expect(problemOf("sea", { ...filled("sea"), eta: "2026-12-01" })?.word[0]).toBe("ble.err_eta_etd");
  });
  it("a change does not send back translated names or an old status it did not touch, and passes the update rules", () => {
    const before = { ...stored(bodyFromForm("sea", filled("sea"), [line] as any)), shipping_line_name: "میرسک", vessel_name: "ایم ایس سی", shipment_status: "sailing" };
    const f = formFromRecord(before), sent = JSON.parse(JSON.stringify(bodyFromForm("sea", { ...f, importer: "New Buyer" }, [], before)));
    expect(sent).not.toHaveProperty("shippingLineName"); expect(sent).not.toHaveProperty("vesselName"); expect(sent).not.toHaveProperty("shipmentStatus");
    expect(sent).toMatchObject({ importer: "New Buyer", debit: 0 }); // its goods were taken out, so their value goes too
    expect(shippingBlRecordUpdateSchema.parse(sent)).toMatchObject({ importer: "New Buyer" });
    expect(bodyFromForm("sea", { ...f, shippingLineName: "MSC" }, [], before).shippingLineName).toBe("MSC");
  });
});

describe("filled from a customer order", () => {
  const order = {
    id: "o1", order_no: "CO-7", transport_mode: "by_sea", movement_type: "import", loading_country_name: "UAE", receiving_country_name: "Pakistan", loading_place: "Al Ras", receiving_place: "Quetta", loading_port_name: "Jebel Ali", destination_port_name: "Karachi",
    importer_name: "Buyer", exporter_name: "Seller", notify_party_name: "Bank", loading_date: "2026-12-10", receiving_date: "2026-12-28", truck_number: "TKR-1", truck_driver_name: "Ali", truck_driver_mobile: "0300", truck_transport_company: "Fast Trucks",
    carriers: { "leg-0": { containerNo: "MSCU1", sealNo: "S9", blNo: "BL-55", vessel: "MSC DUBAI" }, "from-port": { mode: "hired", truckNumber: "QTA-2", driverName: "Khan", driverMobile: "0333", company: "Road Co" } },
    goods_items: [{ goodsId: "g", goodsName: "Walnuts", unit: "Bags", quantity: "100", kgPerQty: "50", totalKg: "5000", grossWeight: "5000", emptyKgPerUnit: "0.5", rate: "9", currency: "USD" }]
  };
  it("sea takes the container, seal, BL and vessel of the sea part; the trucks are two truck entries", () => {
    const [sea] = orderParts([order], "sea");
    expect(orderParts([order], "sea")).toHaveLength(1); expect(orderParts([order], "air")).toEqual([]); expect(orderParts([order], "rail")).toEqual([]);
    expect(formFromOrder("sea", emptyEntryForm("sea"), order, sea.part)).toMatchObject({ orderId: "o1", orderNo: "CO-7", blNumber: "BL-55", containerNumber: "MSCU1", sealNumber: "S9", vesselName: "MSC DUBAI", loadingPort: "Jebel Ali", dischargePort: "Karachi", importer: "Buyer", exporter: "Seller", notifyParty: "Bank", shipmentType: "Import", routeCountry: "UAE / Pakistan", etd: "", eta: "" });
    const trucks = orderParts([order], "road");
    expect(trucks.map((x) => x.value)).toEqual(["o1|to-port", "o1|from-port"]);
    expect(formFromOrder("road", emptyEntryForm("road"), order, trucks[0].part)).toMatchObject({ containerNumber: "TKR-1", driverName: "Ali", driverPhone: "0300", shippingLineName: "Fast Trucks", carriedContainer: "MSCU1", etd: "2026-12-10", eta: "", blNumber: "" });
    expect(formFromOrder("road", emptyEntryForm("road"), order, trucks[1].part)).toMatchObject({ containerNumber: "QTA-2", driverName: "Khan", shippingLineName: "Road Co", eta: "2026-12-28", etd: "" });
  });
  it("air and rail take their waybill; a field the order does not know keeps what was written", () => {
    const air = { ...order, transport_mode: "by_air", carriers: { "leg-0": { waybillNo: "176-1", carriageNo: "EK600" } } }, rail = { ...order, transport_mode: "by_rail", carriers: { "leg-0": { waybillNo: "RW-1", carriageNo: "W-8" } } };
    expect(formFromOrder("air", { ...emptyEntryForm("air"), shippingLineName: "Emirates" }, air, orderParts([air], "air")[0].part)).toMatchObject({ blNumber: "176-1", voyageNumber: "EK600", shippingLineName: "Emirates" });
    expect(formFromOrder("rail", emptyEntryForm("rail"), rail, orderParts([rail], "rail")[0].part)).toMatchObject({ blNumber: "RW-1", containerNumber: "W-8" });
  });
  it("brings the cargo with its weights and without a price", () => {
    expect(goodsFromOrder(order)[0]).toMatchObject({ goodsName: "Walnuts", qtyName: "Bags", qtyNo: 100, qtyKgs: 50, totalGrossWeight: 5000, totalEmptyWeight: 50, netWeight: 4950, finalAmount: 0 });
  });
});

describe("who may save", () => {
  const session = (x = {}) => ({ isSuperAdmin: false, roles: ["agent_user"], permissions: [], isShippingScoped: false, clearingAgentIds: [], shippingLineIds: [], ...x }) as any;
  it("an entry of a bound login gets its own agent and line, so it stands in its own register", () => {
    expect(ownersForWrite(session({ isShippingScoped: true, clearingAgentIds: ["a1"], shippingLineIds: ["l1"] }), {})).toEqual({ clearingAgentId: "a1", shippingLineId: "l1" });
    expect(() => ownersForWrite(session({ isShippingScoped: true, clearingAgentIds: ["a1"] }), { clearingAgentId: "a2" })).toThrow();
    expect(ownersForWrite(session(), { clearingAgentId: "a2" })).toEqual({ clearingAgentId: "a2", shippingLineId: null });
  });
  it("a bound login cannot change another agent's or line's entry", () => {
    const s = session({ isShippingScoped: true, clearingAgentIds: ["a1"] });
    expect(canTouchEntry(s, { clearing_agent_id: "a1" })).toBe(true); expect(canTouchEntry(s, { clearing_agent_id: "a2" })).toBe(false);
    expect(canTouchEntry(session({ shippingLineIds: ["l1"] }), { shipping_line_id: "l2" })).toBe(false); expect(canTouchEntry(session(), {})).toBe(true);
  });
  it("a save by a login that does not see money keeps the hidden prices", () => {
    const payload = { customerAccountNo: "AC-1", goodsItems: [line], transport: { chargeableWeight: "12" } };
    const [seen] = redactFinancialFields([{ report_payload: payload }], false, [], ["report_payload"]) as any[];
    expect(seen.report_payload.goodsItems[0]).not.toHaveProperty("rate1"); expect(seen.report_payload.transport.chargeableWeight).toBe("12");
    const back = keepHiddenMoney(payload, { ...seen.report_payload, customerAccountNo: "", goodsItems: [{ ...seen.report_payload.goodsItems[0], qtyNo: 20, rate1: 0 }] }) as any;
    expect(back).toMatchObject({ customerAccountNo: "AC-1", goodsItems: [{ qtyNo: 20, rate1: 2, rate2: 3.67, currency2: "AED" }] });
  });
});
