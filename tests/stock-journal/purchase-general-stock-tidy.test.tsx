import React from "react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import type { StockJournalRow } from "@/lib/services/stock-journal-service";
import { buildPurchaseLife, splitContainers } from "@/lib/stock-journal/purchase-life";
import { stockJournalPlaceQuantities } from "@/lib/stock-journal/country-quantities";
import { PurchaseLifePanel } from "@/features/journal/components/purchase-life-panel";
import { t } from "@/lib/i18n/ui";

/**
 * Purchase General Stock tidy (owner, 27 Dec 2026): one top bar, compact role-wise cards, the side menu stays put,
 * row click → the full life of the purchase. Display only — no stock formula changes.
 */

const base = {
  sourceType: "purchase_booking", sourceId: "po-1", billNumber: "AE-001-0067", systemBillNumber: "AE-001-0067", manualBillNumber: "-",
  date: "2026-12-01", countryId: "c1", countryName: "UAE", countryCode: "AE", countryBranchId: "b1", cityBranchId: null, branchName: "Dubai",
  supplierName: "Shipper LLC", salesAccountNo: "S-9", purchaseAccountName: "Purchases", purchaseAccountNo: "P-1",
  serials: { superAdmin: "G-77", country: "AE-12", branch: "DXB-3", entry: "E-1" },
  productName: "Walnut In Shell", goodsId: null, brand: "Gold", size: "32+", unit: "Bags", currencyCode: "USD", lineKey: "L1",
  bookedQuantity: 1000, loadedQuantity: 0, receivedQuantity: 0, damagedQuantity: 0, shortageQuantity: 0, outstandingQuantity: 0,
  origin: "Chile", grossWeight: 50500, netWeight: 50000, bookingNo: "#B1", invoiceNo: "#I1", shipDetails: "", bookingStatus: "confirmed",
  invoiceStatus: "posted", paymentStatus: "partial", customsStatus: "cleared", truckOrContainer: "", loadingRecordId: null, loadingRecordNo: null,
  blNumber: "", warehouseId: null, warehouseName: null, transferId: null, transferNo: null, destinationType: null, customerName: null,
  salesOrderNo: null, documentRef: null, issueType: null, confirmedAt: null, issuedAt: null, quantityNotEntered: false, legacyReceived: false,
  overLoaded: false, canConfirm: false, canIssue: false, canReverse: false, payment: null, paymentHold: false, goodsTransferHref: null,
} as unknown as StockJournalRow;
const row = (over: Partial<StockJournalRow>) => ({ ...base, ...over }) as StockJournalRow;
const detail = (over: Record<string, unknown> = {}) => ({
  createdAt: "2026-12-02T00:00:00Z", loadedAt: "2026-12-03T00:00:00Z", transportMode: "sea", loadingPlace: "San Antonio", departureDate: null,
  receivingPlace: "Jebel Ali", arrivalDate: null, arrivalExpected: false, receivedAt: null, grossWeight: 30300, netWeight: 30000, loadingStatus: "loaded", ...over,
});

const rows: StockJournalRow[] = [
  row({ id: "BK-1", stage: "booking", quantity: 400, loadedQuantity: 600 }),
  // loading 1: 600 loaded, 500 received; part confirmed and part issued to a customer
  row({ id: "RV-1", stage: "ready", quantity: 100, loadingRecordId: "lr-1", loadingRecordNo: "LR-1", blNumber: "BL-1", truckOrContainer: "MSCU111, MSCU222", loadedQuantity: 600, receivedQuantity: 500, damagedQuantity: 10, shortageQuantity: 5, outstandingQuantity: 85, warehouseName: "WH Jebel Ali", loadingDetail: detail({ receivedAt: "2026-12-20T00:00:00Z" }) as never }),
  row({ id: "CF-1", stage: "available", quantity: 300, loadingRecordId: "lr-1", loadingRecordNo: "LR-1", blNumber: "BL-1", truckOrContainer: "MSCU111, MSCU222", loadedQuantity: 600, receivedQuantity: 500, damagedQuantity: 10, shortageQuantity: 5, outstandingQuantity: 85, transferId: "t1", transferNo: "JST-1", destinationType: "warehouse", warehouseName: "WH Jebel Ali", confirmedAt: "2026-12-21T00:00:00Z", loadingDetail: detail() as never }),
  row({ id: "CF-2", stage: "sold", quantity: 100, loadingRecordId: "lr-1", loadingRecordNo: "LR-1", loadedQuantity: 600, receivedQuantity: 500, damagedQuantity: 10, shortageQuantity: 5, outstandingQuantity: 85, transferId: "t2", transferNo: "JST-2", destinationType: "direct_sale", customerName: "Buyer Co", salesOrderNo: "SO-9", issueType: "delivery", issuedAt: "2026-12-24T00:00:00Z", loadingDetail: detail() as never }),
  // another bill — must never leak into this purchase
  row({ id: "BK-X", sourceId: "po-2", billNumber: "AE-001-0068", stage: "booking", quantity: 5 }),
];

describe("buildPurchaseLife — the full life of one purchase (display only)", () => {
  const life = buildPurchaseLife(rows, "po-1");

  it("keeps only this bill's rows", () => {
    expect(life.rows.map((r) => r.id)).toEqual(["BK-1", "RV-1", "CF-1", "CF-2"]);
  });

  it("one line per loading with its own B/L, containers, weights, places and status — plus what is not loaded yet", () => {
    expect(life.loadings).toHaveLength(2);
    const [l1, rest] = life.loadings;
    expect(l1).toMatchObject({ loadingNo: "LR-1", blNumber: "BL-1", containers: ["MSCU111", "MSCU222"], quantity: 600, gross: 30300, net: 30000, loadingPlace: "San Antonio", receivingPlace: "Jebel Ali", status: "received" });
    expect(rest).toMatchObject({ status: "not_loaded", quantity: 400 });
  });

  it("stock now adds the quantities the rows already carry (no new formula)", () => {
    expect(life.stock).toMatchObject({ booked: 1000, loaded: 600, received: 500, confirmed: 400, available: 300, damage: 10, shortage: 5, outstanding: 85 });
  });

  it("how it was sold: the confirmation issued to a customer, with its share of the line weight", () => {
    expect(life.sales).toHaveLength(1);
    expect(life.sales[0]).toMatchObject({ customer: "Buyer Co", quantity: 100, kind: "delivery", status: "issued", gross: 5050, net: 5000 });
    expect(life.sales[0].entry).toBe("JST-2 · SO-9");
  });

  it("splits several containers written in one field into their own boxes", () => {
    expect(splitContainers("ABCU1, XYZU2; QQQU3")).toEqual(["ABCU1", "XYZU2", "QQQU3"]);
    expect(splitContainers("—")).toEqual([]);
  });
});

describe("role-wise 3rd card", () => {
  it("groups per-unit totals by branch / warehouse, units kept apart", () => {
    const g = stockJournalPlaceQuantities(
      [
        { unit: "Bags", quantity: 10, wh: "A" },
        { unit: "boxes", quantity: 4, wh: "A" },
        { unit: "bag", quantity: 5, wh: "B" },
        { unit: "Bags", quantity: 1, wh: "" },
      ],
      (r) => r.wh,
    );
    expect(g.map((x) => x.name)).toEqual(["A", "B", ""]);
    expect(g[0].units).toEqual([{ unit: "Bags", quantity: 10 }, { unit: "Boxes", quantity: 4 }]);
    expect(g[1]).toMatchObject({ lines: 1, units: [{ unit: "Bags", quantity: 5 }] });
  });
});

describe("side menu stays fixed (sticky) — globals.css", () => {
  it("html/body hide sideways overflow with `clip`, which (unlike `hidden`) does not turn body into a scroll container that breaks position:sticky", () => {
    const css = readFileSync("app/globals.css", "utf8");
    expect(css).toMatch(/@supports \(overflow-x: clip\)\s*\{\s*html, body\s*\{\s*overflow-x: clip;/);
  });
});

describe("Purchase General Stock screen wiring", () => {
  const src = readFileSync("features/journal/components/journal-booking-stock-dashboard.tsx", "utf8");
  it("uses the ONE global top bar (TopBarTools + the page ⋮), not a second title strip", () => {
    expect(src).toContain("<TopBarTools");
    expect(src).toContain("useErpPageMenu(");
    expect(src).not.toContain("<DemoTopBar");
    expect(src).not.toContain("<PageStripActions");
  });
  it("row click opens the full purchase panel, and the panel never locks the page scroll", () => {
    expect(src).toContain("<PurchaseLifePanel");
    expect(src).not.toContain("function ViewModal");
    const panel = readFileSync("features/journal/components/purchase-life-panel.tsx", "utf8");
    expect(panel).not.toMatch(/body\.style\.overflow|scrollIntoView|scrollTo\(/);
  });
});

describe("PurchaseLifePanel renders the four sections from the scoped list + history", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });
  const s = { lang: "en", dir: "ltr", isRtl: false, textStart: "text-start", textEnd: "text-end", t: (k: string, fb: string) => t("en", `sj.${k}`, fb), tGlobal: (k: string, fb: string) => t("en", k, fb) } as never;

  it("shows loadings, stock and sales of the bill", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true,
      json: async () => ({ ok: true, data: String(url).includes("/history") ? { head: null, events: [] } : { rows } }),
    })));
    render(<PurchaseLifePanel s={s} row={rows[1]} unitLabel={(u) => u} onClose={() => {}} onOpenHistory={() => {}} />);
    await waitFor(() => expect(screen.getAllByTestId("sj-life-loading")).toHaveLength(2));
    for (const id of ["sj-life-purchase", "sj-life-came", "sj-life-stock", "sj-life-sold", "sj-life-serials", "sj-life-sales"]) expect(screen.getByTestId(id)).toBeTruthy();
    expect(screen.getByText("MSCU222")).toBeTruthy();
    expect(screen.getByText("Buyer Co")).toBeTruthy();
    expect(screen.getByText("G-77")).toBeTruthy();
  });
});
