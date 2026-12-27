import { describe, expect, it } from "vitest";
import {
  buildPsLotDetailView,
  classifySaleCustomerStage,
  classifySaleSource,
  collectPurchaseArrivalLines,
  summarizeLotQuantityFlow,
  type PsLoadingDetail,
  type PsSaleItem,
  type PsStockChunk,
} from "@/lib/stock/ps-journal-model";

function loading(over: Partial<PsLoadingDetail> = {}): PsLoadingDetail {
  return {
    loadingId: "plr-1",
    loadingNo: "PLR-00000010",
    loadingStatus: "loaded",
    loadingDate: "2026-11-01",
    loadingPlace: "Shenzhen",
    receivingPlace: "Jebel Ali",
    departureDate: null,
    expectedArrivalDate: "2026-12-20",
    receivedDate: null,
    blNo: "BL-SZX-12",
    vesselName: "",
    containerNo: "TGHU2000163",
    ...over,
  };
}

function sale(over: Partial<PsSaleItem>): PsSaleItem {
  return {
    id: "s1",
    salesOrderId: "so-1",
    salesBillNo: "SO-1",
    manualBillNo: "",
    saleType: "Local Sale",
    date: "2026-12-05",
    accountNo: "C-1",
    accountName: "Customer",
    blNo: "",
    containerNo: "",
    goodsName: "Walnut",
    brand: "",
    size: "",
    origin: "",
    unit: "CARTON",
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
    purchaseBillNo: "AE-001-0067",
    manualBillNo: "",
    purchaseDate: "2026-11-01",
    entryRef: "AE-001-0067",
    entryTypeLabel: "Purchase Booking",
    countryId: "c",
    countryName: "UAE",
    countryCode: "AE",
    countryBranchId: "cb",
    cityBranchId: null,
    branchId: "cb",
    branchName: "Dubai",
    warehouseId: "wh-1",
    warehouseName: "Al Ras",
    lotKey: "LOT:AE-001-0067:ALT-00000060",
    lotName: "ALT-00000060",
    blNo: "BL-SZX-12",
    containerNo: "TGHU2000163",
    supplierAccountNo: "S-1",
    supplierAccountName: "Supplier",
    goodsId: "g",
    goodsName: "Walnut",
    brand: "",
    size: "",
    origin: "",
    unit: "CARTON",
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

describe("Lot Stock Report — where each sale came from", () => {
  it("Stock Journal / goods transfer sales come from available stock", () => {
    expect(classifySaleSource({ via: "stock_journal" })).toBe("available");
    expect(classifySaleSource({ via: "goods_transfer" })).toBe("available");
  });

  it("sales-order-linked sales are classified from the source chunk and dates", () => {
    const base = { via: "sales_order_link" as const, sourceKind: "purchase_booking" as const };
    expect(classifySaleSource({ ...base, sourceNotLoaded: true })).toBe("booking");
    expect(classifySaleSource({ ...base, sourceLoadedQty: 100, sourceInTransitQty: 100 })).toBe("in_transit");
    expect(
      classifySaleSource({ ...base, sourceLoadedQty: 100, sourceInTransitQty: 0, sourceReceivedDate: "2026-12-10", saleDate: "2026-12-01" }),
    ).toBe("in_transit");
    expect(
      classifySaleSource({ ...base, sourceLoadedQty: 100, sourceInTransitQty: 0, sourceReceivedDate: "2026-12-01", saleDate: "2026-12-05" }),
    ).toBe("available");
    expect(classifySaleSource({ ...base, sourceLoadedQty: 100, sourceInTransitQty: 0 })).toBe("available");
    // partly received and no received date to compare with — cannot be told honestly
    expect(classifySaleSource({ ...base, sourceLoadedQty: 100, sourceInTransitQty: 40 })).toBe("unknown");
    expect(classifySaleSource({ via: "sales_order_link", sourceKind: "local_purchase" })).toBe("available");
    expect(classifySaleSource({ via: "unlinked" })).toBe("unknown");
  });

  it("customer stage follows delivery status, transfer / journal status and sales loading", () => {
    expect(classifySaleCustomerStage({ deliveryStatus: "delivered" })).toBe("delivered");
    expect(classifySaleCustomerStage({ deliveryStatus: "in_transit" })).toBe("on_way_to_customer");
    expect(classifySaleCustomerStage({ transferStatus: "completed" })).toBe("delivered");
    expect(classifySaleCustomerStage({ journalStatus: "issued" })).toBe("on_way_to_customer");
    expect(classifySaleCustomerStage({ deliveryStatus: "pending", hasSalesLoading: true })).toBe("on_way_to_customer");
    expect(classifySaleCustomerStage({ deliveryStatus: "pending" })).toBe("not_dispatched");
    expect(classifySaleCustomerStage({ journalStatus: "confirmed" })).toBe("not_dispatched");
    expect(classifySaleCustomerStage({})).toBe("unknown");
  });
});

describe("Lot Stock Report — quantity flow and arrivals", () => {
  const chunks: PsStockChunk[] = [
    // loading 1: 480 received
    chunk({
      chunkId: "po:1:load:plr-1:l0",
      purchasedQty: 480,
      purchasedGrossKg: 4900,
      purchasedNetKg: 4800,
      loadingId: "plr-1",
      loadingNo: "PLR-00000010",
      loading: loading({ receivedDate: "2026-11-25" }),
      containers: [{ no: 1, containerNo: "TGHU2000163", seal: "S1", size: "40HC", qty: 480, unit: "CARTON", grossKg: 4900, netKg: 4800 }],
      sales: [sale({ id: "s1", qty: 100, grossKg: 1020, netKg: 1000, sourceStage: "available", customerStage: "delivered" })],
    }),
    // loading 2: 440 still on the way, other B/L
    chunk({
      chunkId: "po:1:load:plr-2:l0",
      purchasedQty: 440,
      purchasedGrossKg: 4500,
      purchasedNetKg: 4400,
      inTransitQty: 440,
      warehouseId: null,
      warehouseName: "",
      blNo: "BL-MUN-15",
      containerNo: "TGHU2000268",
      loadingId: "plr-2",
      loadingNo: "PLR-00000025",
      loading: loading({ loadingId: "plr-2", loadingNo: "PLR-00000025", blNo: "BL-MUN-15", containerNo: "TGHU2000268" }),
      sales: [sale({ id: "s2", salesOrderId: "so-2", salesBillNo: "SO-2", qty: 40, grossKg: 410, netKg: 400, sourceStage: "in_transit", customerStage: "not_dispatched" })],
    }),
    // not loaded remainder 80 with a pending loading record
    chunk({
      chunkId: "po:1:book:l0",
      purchasedQty: 80,
      purchasedGrossKg: 820,
      purchasedNetKg: 800,
      notLoaded: true,
      warehouseId: null,
      warehouseName: "",
      blNo: "",
      containerNo: "",
      plannedLoadings: [loading({ loadingId: "plr-3", loadingNo: "PLR-MY3HRVYA", loadingStatus: "pending", blNo: "", containerNo: "" })],
    }),
  ];

  it("reconciles booked = loaded + not loaded, loaded = received + on the way, balance = received + on the way − sold", () => {
    const detail = buildPsLotDetailView(chunks, "LOT:AE-001-0067:ALT-00000060")!;
    const flow = summarizeLotQuantityFlow(detail);
    expect(flow.booked.qty.CARTON).toBe(1000);
    expect(flow.loaded.qty.CARTON).toBe(920);
    expect(flow.notLoaded.qty.CARTON).toBe(80);
    expect(flow.received.qty.CARTON).toBe(480);
    expect(flow.inTransit.qty.CARTON).toBe(440);
    expect(flow.sold.qty.CARTON).toBe(140);
    expect(flow.balance.qty.CARTON).toBe(780);
    expect(flow.balanceInHand.qty.CARTON).toBe(340);
    expect(flow.balanceOnWay.qty.CARTON).toBe(440);
    expect(flow.soldByCustomerStage.delivered.qty.CARTON).toBe(100);
    expect(flow.soldByCustomerStage.not_dispatched.qty.CARTON).toBe(40);
    expect(flow.soldBySource.in_transit.qty.CARTON).toBe(40);
    expect(flow.booked.netKg).toBe(10000);
    expect(flow.inTransit.netKg).toBe(4400);
  });

  it("the purchase panel lists every loading of the bill (all B/Ls), each with its containers, plus the pending loading", () => {
    const detail = buildPsLotDetailView(chunks, "LOT:AE-001-0067:ALT-00000060")!;
    // the bill is split over 3 rows of the purchased table (two B/Ls + not loaded); clicking ANY of them shows all loadings
    expect(detail.purchasedItems.length).toBe(3);
    const notLoadedRow = detail.purchasedItems.find((p) => p.notLoaded)!;
    const lines = collectPurchaseArrivalLines(detail.purchasedItems, notLoadedRow);
    expect(lines.map((l) => l.status)).toEqual(["received", "on_the_way", "planned", "not_loaded"]);
    const received = lines[0];
    expect(received.blNo).toBe("BL-SZX-12");
    expect(received.containers.map((c) => c.containerNo)).toEqual(["TGHU2000163"]);
    expect(received.receivedDate).toBe("2026-11-25");
    expect(received.loadingPlace).toBe("Shenzhen");
    const onWay = lines[1];
    expect(onWay.blNo).toBe("BL-MUN-15");
    expect(onWay.containers.map((c) => c.containerNo)).toEqual(["TGHU2000268"]);
    expect(onWay.receivedDate).toBeNull();
    expect(onWay.expectedArrivalDate).toBe("2026-12-20");
    expect(lines[2].loadingNo).toBe("PLR-MY3HRVYA");
    expect(lines[3].qty).toBe(80);
  });
});
