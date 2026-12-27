import { describe, expect, it } from "vitest";
import { buildQualityLots, type LotRow, type Place } from "@/lib/stock-journal/lot-reports";
import { buildLotDocumentHtml, buildLotTableHtml, billSerialsTitle, esc } from "@/lib/stock-journal/lot-print";

/** Lot × Warehouse print documents: A4, slim, everything inside the page, labels through t(). */
const t = (_k: string, f: string) => f;
const base: Partial<LotRow> = {
  sourceType: "purchase_booking", sourceId: "po1", lineKey: "0", billNumber: "AE-001-0015", systemBillNumber: "AE-001-0015", date: "2026-12-10",
  productName: "CASHEW KERNEL", brand: "Royal", size: "W320", origin: "India", unit: "CARTONS", bookedQuantity: 3000, grossWeight: 30300, netWeight: 30000,
  truckOrContainer: "", blNumber: "", loadingRecordId: null, loadingRecordNo: null, warehouseName: null, transferId: null, transferNo: null, destinationType: null,
  customerName: null, salesOrderNo: null, documentRef: null, confirmedAt: null, issuedAt: null, countryName: "UAE", branchName: "Dubai", supplierName: "Najeeb",
  cityBranchId: "b1", serials: { superAdmin: "G-77", country: "AE-12", branch: "DXB-5", entry: "PB-0015" },
};
const ld = { receivingPlace: "Jebel Ali", loadingPlace: "Mundra", loadedAt: "2026-12-14", receivedAt: "2026-12-19", arrivalDate: null } as LotRow["loadingDetail"];
const rows = [
  { ...base, id: "CF1", stage: "available", quantity: 1000, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU1", blNumber: "BL-15", loadingDetail: ld, transferId: "t1", transferNo: "SJ-1", warehouseName: "Al Quoz", confirmedAt: "2026-12-20" },
  { ...base, id: "CF2", stage: "sold", quantity: 400, loadingRecordId: "L1", loadingRecordNo: "PLR-29", truckOrContainer: "TGHU1", blNumber: "BL-15", loadingDetail: ld, transferId: "t2", transferNo: "SJ-2", warehouseName: "Al Quoz", destinationType: "local_sales", customerName: "Al Baraka", salesOrderNo: "SO-00000002", issuedAt: "2026-12-23" },
  { ...base, id: "TR2", stage: "transit", quantity: 1600, loadingRecordId: "L2", loadingRecordNo: "PLR-30", truckOrContainer: "MSKU3", blNumber: "BL-16", loadingDetail: { ...ld, receivedAt: null } },
] as LotRow[];
const lot = buildQualityLots(rows)[0];
const placeName = (p: Place | null | undefined) => (p ? (p.kind === "transit" ? "On the way" : p.name || "Store") : "—");

describe("lot document", () => {
  const html = buildLotDocumentHtml({ t, lang: "en", dir: "ltr", lot, focus: { kind: "lot" }, placeName, unit: "CARTONS", printedAt: "27/12/2026 21:00" });

  it("is an A4 portrait document with slim grid lines and repeating headers", () => {
    expect(html).toContain("size:A4 portrait");
    expect(html).toContain("border:.5pt solid");
    expect(html).toContain("thead{display:table-header-group}");
    expect(html).toContain("table-layout:fixed");
    expect(html).toContain('"Arial Narrow"');
  });

  it("has the sections: how it came (B/L, container, received date / on the way) and how it was sold (serial, customer, type)", () => {
    for (const x of ["Where is this lot now", "How it came", "How it was sold", "BL-15", "TGHU1", "MSKU3", "19/12/2026", "Not yet arrived", "SO-00000002", "Al Baraka", "Local sale", "Najeeb"]) expect(html).toContain(x);
    expect(html).toContain("IN 3,000 − OUT 400 = balance 2,600");
  });

  it("shows the bill's four serials + date on hover", () => {
    expect(html).toContain(esc(billSerialsTitle(t, { serials: { global: "G-77", country: "AE-12", branch: "DXB-5", code: "PB-0015" }, date: "2026-12-10" })));
  });

  it("RTL languages get dir=rtl; a place focus adds up to that place", () => {
    const rtl = buildLotDocumentHtml({ t, lang: "ur", dir: "rtl", lot, focus: { kind: "place", placeKey: "transit" }, placeName, unit: "", printedAt: "" });
    expect(rtl).toContain('dir="rtl"');
    expect(rtl).toContain("= balance 1,600");
  });

  it("escapes business text", () => {
    const evil = buildQualityLots(rows.map((r) => ({ ...r, productName: "<script>x</script>" })))[0];
    expect(buildLotDocumentHtml({ t, lang: "en", dir: "ltr", lot: evil, focus: { kind: "lot" }, placeName, unit: "", printedAt: "" })).not.toContain("<script>x");
  });
});

describe("lot table print", () => {
  it("A4 landscape, numbers right-aligned, header repeats, dense font for wide tables", () => {
    const head = Array.from({ length: 16 }, (_, i) => `H${i}`);
    const html = buildLotTableHtml({ t, lang: "en", dir: "ltr", title: "Lot × Warehouse balance", printedAt: "", filters: ["Super Admin"], head, numeric: [6], widths: head.map(() => 1), body: [head.map((_, i) => (i === 6 ? "1,000" : "a\nb"))], totals: head.map(() => "") });
    expect(html).toContain("size:A4 landscape");
    expect(html).toContain('<td class="n"><span dir="ltr">1,000</span></td>');
    expect(html).toContain("a<br>b");
    expect(html).toContain("font-size:7pt");
    expect(html).toContain("<thead>");
  });
});
