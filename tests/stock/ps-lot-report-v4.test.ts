import { describe, expect, it } from "vitest";
import {
  buildPsLotDetailView,
  summarizeLotQuantityFlow,
  type PsLoadingDetail,
  type PsSaleItem,
  type PsStockChunk,
} from "@/lib/stock/ps-journal-model";
import {
  lotBillLines,
  lotTopCards,
  purchaseLoadingEntries,
  saleLoadState,
  saleLoadingEntries,
} from "@/lib/stock/ps-lot-report-view";
import { renderPsLotReportHtml } from "@/lib/stock/ps-lot-report-print";

function loading(over: Partial<PsLoadingDetail> = {}): PsLoadingDetail {
  return {
    loadingId: "plr-1",
    loadingNo: "PLR-00000001",
    loadingStatus: "loaded",
    loadingDate: "2026-12-23",
    loadingPlace: "Shanghai Port",
    receivingPlace: "Jebel Ali Port (Dubai)",
    departureDate: null,
    expectedArrivalDate: null,
    receivedDate: null,
    blNo: "BL-SHA-0009",
    vesselName: "MSC Aurora",
    containerNo: "MSKU1000011",
    sealNo: "SL480464",
    containerSize: "40 FT",
    ...over,
  };
}

function sale(over: Partial<PsSaleItem>): PsSaleItem {
  return {
    id: "s1",
    salesOrderId: "so-1",
    salesBillNo: "SO-1",
    manualBillNo: "",
    saleType: "Sales Booking",
    date: "2026-12-26",
    accountNo: "C-1",
    accountName: "Customer",
    blNo: "",
    containerNo: "",
    goodsName: "Walnut",
    brand: "",
    size: "",
    origin: "",
    unit: "BAG",
    qty: 0,
    grossKg: 0,
    netKg: 0,
    ...over,
  };
}

function chunk(over: Partial<PsStockChunk>): PsStockChunk {
  return {
    chunkId: "po:1:load:plr-1:l0",
    sourceKind: "purchase_booking",
    purchaseBillId: "po-1",
    purchaseBillNo: "AE-001-0009",
    manualBillNo: "",
    purchaseDate: "2026-12-23",
    entryRef: "AE-001-0009",
    entryTypeLabel: "Purchase Booking",
    countryId: "c",
    countryName: "UAE",
    countryCode: "AE",
    countryBranchId: "cb",
    cityBranchId: null,
    branchId: "cb",
    branchName: "Dubai",
    warehouseId: null,
    warehouseName: "",
    lotKey: "LOT:AE-001-0009:ALT-00000002",
    lotName: "ALT-00000002",
    blNo: "BL-SHA-0009",
    containerNo: "MSKU1000011",
    supplierAccountNo: "S-1",
    supplierAccountName: "Supplier",
    goodsId: "g",
    goodsName: "Walnut",
    brand: "",
    size: "",
    origin: "",
    unit: "BAG",
    purchasedQty: 0,
    purchasedGrossKg: 0,
    purchasedNetKg: 0,
    transferredQty: 0,
    transferredGrossKg: 0,
    transferredNetKg: 0,
    adjustedQty: 0,
    adjustedGrossKg: 0,
    adjustedNetKg: 0,
    inTransitQty: 0,
    notLoaded: false,
    sales: [],
    ...over,
  };
}

const bill = {
  billNo: "AE-001-0009",
  manualBillNo: "",
  date: "2026-12-20",
  serials: { global: "SA-1", country: "AE-1", branch: "AEDU-1", bill: "AE-001-0009" },
  currency: "USD",
  amount: 116400,
  finalCurrency: "AED",
  finalAmount: 427770,
};

/** A booking of 4800 bags: 480 received, 480 on the way, 3840 not loaded (with a planned loading); 300 sold. */
function lotChunks(): PsStockChunk[] {
  return [
    chunk({
      chunkId: "c1",
      loadingId: "plr-1",
      loadingNo: "PLR-00000001",
      purchasedQty: 480,
      purchasedGrossKg: 24000,
      purchasedNetKg: 24000,
      inTransitQty: 0,
      containers: [{ no: 1, containerNo: "MSKU1000011", seal: "SL480464", size: "40 FT", qty: 480, unit: "BAG", grossKg: 24000, netKg: 24000 }],
      loading: loading({ receivedDate: "2026-12-26" }),
      bill,
      sales: [
        sale({ id: "s-booked", salesOrderId: "so-b", salesBillNo: "SO-B", qty: 100, customerStage: "not_dispatched" }),
        sale({
          id: "s-loaded",
          salesOrderId: "so-l",
          salesBillNo: "SO-L",
          qty: 200,
          customerStage: "on_way_to_customer",
          loadingId: "slr-1",
          loadingNo: "LE-000001",
          containers: [{ no: 1, containerNo: "TGHU9", seal: "S9", size: "20 FT", qty: 200, unit: "BAG", grossKg: 10000, netKg: 10000, loadingNo: "LE-000001", loadingDate: "2026-12-27" }],
        }),
      ],
    }),
    chunk({
      chunkId: "c2",
      loadingId: "plr-2",
      loadingNo: "PLR-00000002",
      containerNo: "TGHU2000107",
      purchasedQty: 480,
      purchasedGrossKg: 24000,
      purchasedNetKg: 24000,
      inTransitQty: 480,
      containers: [{ no: 1, containerNo: "TGHU2000107", seal: "SL2", size: "40 FT", qty: 480, unit: "BAG", grossKg: 24000, netKg: 24000 }],
      loading: loading({ loadingId: "plr-2", loadingNo: "PLR-00000002", containerNo: "TGHU2000107", expectedArrivalDate: "2027-01-10" }),
      bill,
    }),
    chunk({
      chunkId: "c3",
      blNo: "",
      containerNo: "",
      purchasedQty: 3840,
      purchasedGrossKg: 192000,
      purchasedNetKg: 192000,
      notLoaded: true,
      plannedLoadings: [
        loading({
          loadingId: "plr-9",
          loadingNo: "PLR-MY3HRVYA",
          loadingStatus: "pending",
          loadingDate: "2027-03-07",
          loadingPlace: "Shenzhen Port",
          blNo: "",
          containerNo: "",
          vesselName: "",
          sealNo: "",
          containerName: "CNCU-5015",
          containerCount: 10,
          expectedArrivalDate: "2027-04-08",
        }),
      ],
      bill,
    }),
  ];
}

describe("P/S lot report v4 — 4 compact cards reconcile", () => {
  const detail = buildPsLotDetailView(lotChunks(), "LOT:AE-001-0009:ALT-00000002")!;
  const flow = summarizeLotQuantityFlow(detail);
  const cards = lotTopCards(flow);

  it("total = received + on the way + not loaded", () => {
    expect(cards.total.qty.BAG).toBe(4800);
    expect(cards.received.qty.BAG).toBe(480);
    expect(cards.onTheWay.qty.BAG).toBe(480);
    expect(cards.notLoaded.qty.BAG).toBe(3840);
    expect(cards.received.qty.BAG + cards.onTheWay.qty.BAG + cards.notLoaded.qty.BAG).toBe(cards.total.qty.BAG);
  });

  it("balance = total purchased − sold, and sold is unchanged (issued / linked sales)", () => {
    expect(cards.sold.qty.BAG).toBe(300);
    expect(cards.balance.qty.BAG).toBe(4500);
    expect(cards.balance.qty.BAG).toBe(detail.lot.balQtyByUnit.BAG);
  });

  it("bill strip shows one line per bill with the four serials, currency and amount", () => {
    const lines = lotBillLines(detail.purchasedItems);
    expect(lines).toHaveLength(1);
    expect(lines[0].serials).toEqual(bill.serials);
    expect(lines[0].currency).toBe("USD");
    expect(lines[0].amount).toBe(116400);
  });
});

describe("P/S lot report v4 — loading expander rows", () => {
  const detail = buildPsLotDetailView(lotChunks(), "LOT:AE-001-0009:ALT-00000002")!;

  it("a loaded row lists one entry per loading record with container, B/L, seal, from → to and status", () => {
    const loaded = detail.purchasedItems.find((p) => p.blNo === "BL-SHA-0009")!;
    const rows = purchaseLoadingEntries(loaded);
    expect(rows).toHaveLength(2);
    const received = rows.find((r) => r.loadingNo === "PLR-00000001")!;
    expect(received.containerNos).toEqual(["MSKU1000011"]);
    expect(received.blNo).toBe("BL-SHA-0009");
    expect(received.seals).toContain("SL480464");
    expect(received.from).toBe("Shanghai Port");
    expect(received.to).toBe("Jebel Ali Port (Dubai)");
    expect(received.status).toBe("received");
    expect(received.receivedDate).toBe("2026-12-26");
    const onWay = rows.find((r) => r.loadingNo === "PLR-00000002")!;
    expect(onWay.status).toBe("on_the_way");
    expect(onWay.expectedDate).toBe("2027-01-10");
  });

  it("a not-loaded booking shows its planned loading (place, date, container name × count) and the not-loaded remainder", () => {
    const notLoaded = detail.purchasedItems.find((p) => p.notLoaded)!;
    const rows = purchaseLoadingEntries(notLoaded);
    const planned = rows.find((r) => r.status === "planned")!;
    expect(planned.loadingNo).toBe("PLR-MY3HRVYA");
    expect(planned.loadingDate).toBe("2027-03-07");
    expect(planned.from).toBe("Shenzhen Port");
    expect(planned.truck).toContain("CNCU-5015");
    expect(planned.truck).toContain("× 10");
    expect(planned.qty).toBeNull();
    expect(rows.find((r) => r.status === "not_loaded")?.qty).toBe(3840);
  });
});

describe("P/S lot report v4 — sold rows red / green", () => {
  it("booked sale (no loading) is RED, loaded / dispatched sale is GREEN", () => {
    expect(saleLoadState(sale({ customerStage: "not_dispatched" }))).toBe("booked");
    expect(saleLoadState(sale({ customerStage: "unknown" }))).toBe("booked");
    expect(saleLoadState(sale({ customerStage: "on_way_to_customer" }))).toBe("loaded");
    expect(saleLoadState(sale({ customerStage: "delivered" }))).toBe("loaded");
    expect(saleLoadState(sale({ loadingId: "slr-1" }))).toBe("loaded");
  });

  it("sale expander lists its loading containers; a booked sale has none", () => {
    const detail = buildPsLotDetailView(lotChunks(), "LOT:AE-001-0009:ALT-00000002")!;
    const loaded = detail.soldItems.find((s) => s.salesBillNo === "SO-L")!;
    const rows = saleLoadingEntries(loaded);
    expect(rows).toHaveLength(1);
    expect(rows[0].containerNo).toBe("TGHU9");
    expect(rows[0].loadingNo).toBe("LE-000001");
    const booked = detail.soldItems.find((s) => s.salesBillNo === "SO-B")!;
    expect(saleLoadingEntries(booked).filter((r) => r.loadingNo || r.containerNo)).toHaveLength(0);
  });
});

describe("P/S lot report v4 — slim A4 print", () => {
  const detail = buildPsLotDetailView(lotChunks(), "LOT:AE-001-0009:ALT-00000002")!;

  it("renders a paginated A4 document with full grid, narrow font and repeated headers", () => {
    const html = renderPsLotReportHtml(detail, { lang: "en", orientation: "landscape", showAmounts: true });
    expect(html).toContain('data-erp-paginate="true"');
    expect(html).toContain("size: A4 landscape");
    expect(html).toContain("Arial Narrow");
    expect(html).toContain("0.5pt solid");
    expect(html).toContain("display: table-header-group");
    expect(html).toContain("PLR-MY3HRVYA");
    expect(html).toContain("MSKU1000011");
    expect(html).toContain("116,400.00 USD");
    expect(html).toContain('class="s-red"');
    expect(html).toContain('class="s-green"');
  });

  it("is RTL in Urdu and hides amounts without financial rights", () => {
    const html = renderPsLotReportHtml(detail, { lang: "ur", showAmounts: false });
    expect(html).toContain('dir="rtl"');
    expect(html).not.toContain("116,400.00");
  });
});
