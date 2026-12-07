import { describe, expect, it } from "vitest";
import {
  computeChronologicalStockAfterSales,
  computePaymentSchedule,
  formatStatementDate,
  redactLotStockStatementFinancials,
  type LotStockStatementPayload,
} from "@/lib/services/lot-stock-statement-service";
import { renderLotStockStatementHtml } from "@/lib/stock/lot-stock-statement-html";
import { buildPsLotDetailView, type PsStockChunk } from "@/lib/stock/ps-journal-model";

function makeSampleStatement(saleCount: number): LotStockStatementPayload {
  const initialPurchase = 2500;
  const salesDraft = Array.from({ length: saleCount }, (_, idx) => ({
    salesOrderId: `00000000-0000-0000-0000-00000000001${idx}`,
    billNo: `SO-00010${idx + 1}`,
    saleType: "Sales Booking",
    date: `2026-11-1${idx + 1}`,
    currencyCode: "USD",
    exchangeRate: 3.675,
    fxOperator: "*" as const,
    finalCurrencyCode: "AED",
    invoiceType: idx % 2 === 0 ? "Sales Invoice" : "Commercial Invoice",
    loadingNo: `LE-00000${idx + 1}`,
    blNo: `BL-S-${idx + 1}`,
    containerCount: 1,
    customerAccount: `CUST-00${idx + 1} — Customer ${idx + 1}`,
    customerAddress: "Deira, Dubai",
    notifyParty: `Notify ${idx + 1}`,
    sourcePurchaseNo: "AE-001-0099",
    sourcePurchaseAccount: "AE-PS-001 — Purchase Account",
    paymentCondition: "Credit",
    branchCondition: "Dubai Branch → Jebel Ali",
    soldQty: 400,
    soldUnit: "BOX",
    soldGrossKg: 4080,
    soldNetKg: 4000,
    goodsLines: [
      {
        no: 1,
        goodsName: "Walnut Kernels",
        brandSize: "Extra Light / 10kg",
        origin: "China",
        qty: 400,
        unit: "BOX",
        grossKg: 4080,
        netKg: 4000,
        unitPrice: 50,
        amount: 20000,
        finalAmount: 73500,
      },
    ],
    payments: computePaymentSchedule({
      totalOriginal: 20000,
      billRate: 3.675,
      billOp: "*",
      billCurrency: "USD",
      finalCurrency: "AED",
      vouchers:
        idx === 0
          ? [
              {
                date: "2026-11-12",
                voucherNo: "RV-001",
                mode: "Bank Transfer",
                accountRef: "ENBD-AED",
                currencyCode: "USD",
                amount: 10000,
              },
            ]
          : [],
    }),
    containers: [
      {
        no: 1,
        containerNo: `MSCU100000${idx + 1}`,
        seal: `SL-${idx + 1}`,
        size: "40HC",
        qty: 400,
        unit: "BOX",
        grossKg: 4080,
        netKg: 4000,
      },
    ],
  }));

  const chronological = computeChronologicalStockAfterSales({ BOX: initialPurchase }, salesDraft).map((s) => ({
    ...s,
    date: formatStatementDate(s.date),
  }));

  const soldTotal = saleCount * 400;
  const balQty = initialPurchase - soldTotal;
  const totalPurchaseFinal = 551250; // e.g. PKR / USD converted at saved bill rate
  const totalSalesFinal = saleCount * 73500;

  return {
    canViewFinancials: true,
    company: {
      companyName: "Test Trading Entity L.L.C",
      legalName: "Test Trading Entity L.L.C",
      branchName: "Dubai City Branch",
      countryName: "United Arab Emirates",
      address: "Al Ras, Deira, Dubai",
      phone: "+971 4 000 0000",
      email: "ops@example.com",
      website: "www.example.com",
      logoUrl: null,
      baseCurrency: "AED",
    },
    lot: {
      lotKey: "LOT:AE-001-0099:LOT-99",
      lotNo: "LOT-99",
      dateFrom: "10-11-2026",
      dateTo: "20-11-2026",
      goodsName: "Walnut Kernels",
      status: balQty === 0 ? "sold_out" : "in_stock",
      origin: "China",
      brand: "Extra Light",
      size: "10kg",
      warehouseName: "Al Ras Warehouse",
      branchName: "Dubai City Branch",
      countryName: "United Arab Emirates",
    },
    purchaseBills: [
      {
        billId: "00000000-0000-0000-0000-000000000001",
        sourceKind: "purchase_booking",
        billNo: "AE-001-0099",
        billType: "Purchase Booking",
        date: "10-11-2026",
        currencyCode: "PKR",
        exchangeRate: 77.2,
        fxOperator: "/",
        finalCurrencyCode: "AED",
        loadingNo: "PLR-000099",
        blNo: "BL-P-0099",
        containerCount: 2,
        purchaseAccount: "AE-PS-001 — Purchase Account",
        supplierCompany: "Overseas Supplier Co.",
        supplierAddress: "Kashgar",
        paymentCondition: "Advance 20%",
        branchCondition: "Dubai City Branch → Jebel Ali",
        salesAccounts: chronological.map((c) => c.customerAccount),
        notifyParty: "Dubai Clearing Office",
        goodsLines: [
          {
            no: 1,
            goodsName: "Walnut Kernels",
            brandSize: "Extra Light / 10kg",
            origin: "China",
            qty: initialPurchase,
            unit: "BOX",
            grossKg: 25500,
            netKg: 25000,
            unitPrice: 17022.6,
            amount: 42556500,
            finalAmount: totalPurchaseFinal,
          },
        ],
        payments: computePaymentSchedule({
          totalOriginal: 42556500,
          billRate: 77.2,
          billOp: "/",
          billCurrency: "PKR",
          finalCurrency: "AED",
          vouchers: [],
        }),
        containers: [
          { no: 1, containerNo: "CONT-P-1", seal: "SP-1", size: "40HC", qty: 1250, unit: "BOX", grossKg: 12750, netKg: 12500 },
          { no: 2, containerNo: "CONT-P-2", seal: "SP-2", size: "40HC", qty: 1250, unit: "BOX", grossKg: 12750, netKg: 12500 },
        ],
      },
    ],
    salesBills: chronological,
    allSalesTable: {
      rows: chronological.map((sb) => ({
        no: sb.saleIndex,
        billNo: sb.billNo,
        date: sb.date,
        customer: sb.customerAccount,
        notifyParty: sb.notifyParty,
        invoiceType: sb.invoiceType,
        loadingBl: `${sb.loadingNo} · B/L ${sb.blNo}`,
        qtyOut: sb.soldQty,
        unit: sb.soldUnit,
        grossKg: sb.soldGrossKg,
        netKg: sb.soldNetKg,
        stockAfterSaleLabel: sb.stockAfterSaleLabel,
        currencyCode: sb.currencyCode,
        totalSale: 20000,
        totalSaleFinal: 73500,
        receivedFinal: sb.payments?.paidAmountFinal ?? 0,
        remainingFinal: sb.payments?.remainingAmountFinal ?? 73500,
      })),
      totals: {
        qtyByUnit: soldTotal > 0 ? { BOX: soldTotal } : {},
        qtyLabel: soldTotal > 0 ? `${soldTotal.toLocaleString("en-US")} BOX` : "0",
        grossKg: saleCount * 4080,
        netKg: saleCount * 4000,
        finalCurrencyCode: "AED",
        totalSalesFinal,
        receivedFinal: saleCount > 0 ? 36750 : 0,
        remainingFinal: Math.max(0, totalSalesFinal - (saleCount > 0 ? 36750 : 0)),
      },
    },
    result: {
      purchaseQtyByUnit: { BOX: initialPurchase },
      purchaseQtyLabel: "2,500 BOX",
      purchaseGrossKg: 25500,
      purchaseNetKg: 25000,
      salesQtyByUnit: soldTotal > 0 ? { BOX: soldTotal } : {},
      salesQtyLabel: soldTotal > 0 ? `${soldTotal.toLocaleString("en-US")} BOX` : "0",
      salesGrossKg: saleCount * 4080,
      salesNetKg: saleCount * 4000,
      balanceQtyByUnit: { BOX: balQty },
      balanceQtyLabel: `${balQty.toLocaleString("en-US")} BOX`,
      balanceGrossKg: 25500 - saleCount * 4080,
      balanceNetKg: 25000 - saleCount * 4000,
      finalCurrencyCode: "AED",
      totalPurchaseFinal,
      totalSalesFinal,
      grossMarginFinal: totalSalesFinal - totalPurchaseFinal,
    },
    remarks: "Test lot verification remark",
    printedBy: "Super Admin",
    printedAtIso: "2026-12-05T08:30:00.000Z",
  };
}

describe("Lot Stock Report & Lot Stock Statement", () => {
  it("computes payment schedules with running balanceAfter, saved FX operators, and progress %", () => {
    // Division operator ("/" e.g. PKR -> AED at 77.2)
    const sched = computePaymentSchedule({
      totalOriginal: 20250000,
      billRate: 77.2,
      billOp: "/",
      billCurrency: "PKR",
      finalCurrency: "AED",
      vouchers: [
        {
          date: "2026-11-05",
          voucherNo: "PV-001",
          mode: "TT",
          accountRef: "Bank Alfalah",
          currencyCode: "PKR",
          amount: 5000000,
        },
        {
          date: "2026-11-12",
          voucherNo: "PV-002",
          mode: "Cheque",
          accountRef: "Bank Alfalah",
          currencyCode: "PKR",
          amount: 5125000,
        },
      ],
    });

    expect(sched.status).toBe("part_paid");
    expect(sched.totalBillFinal).toBeCloseTo(262305.7, 2);
    expect(sched.vouchers).toHaveLength(2);
    expect(sched.vouchers[0].balanceAfter).toBe(15250000);
    expect(sched.vouchers[1].balanceAfter).toBe(10125000);
    expect(sched.paidAmount).toBe(10125000);
    expect(sched.remainingAmount).toBe(10125000);
    expect(sched.progressPct).toBe(50);
  });

  it("orders sales chronologically and tracks running stockAfterSale accurately", () => {
    const ordered = computeChronologicalStockAfterSales(
      { BAG: 2200 },
      [
        { date: "2026-11-18", billNo: "SO-002", soldUnit: "BAG", soldQty: 900 },
        { date: "2026-11-12", billNo: "SO-001", soldUnit: "BAG", soldQty: 800 },
      ],
    );

    expect(ordered[0].billNo).toBe("SO-001");
    expect(ordered[0].stockAfterSaleByUnit.BAG).toBe(1400);
    expect(ordered[0].stockAfterSaleLabel).toBe("1,400 BAG");

    expect(ordered[1].billNo).toBe("SO-002");
    expect(ordered[1].stockAfterSaleByUnit.BAG).toBe(500);
    expect(ordered[1].stockAfterSaleLabel).toBe("500 BAG");
  });

  it("redacts all prices, FX rates, payment vouchers, and gross margin on the server when canViewFinancials is false", () => {
    const full = makeSampleStatement(2);
    const redacted = redactLotStockStatementFinancials(full, false);

    expect(redacted.canViewFinancials).toBe(false);
    expect(redacted.result.grossMarginFinal).toBeNull();
    expect(redacted.result.totalPurchaseFinal).toBeNull();
    expect(redacted.result.totalSalesFinal).toBeNull();
    expect(redacted.purchaseBills[0].payments).toBeNull();
    expect(redacted.purchaseBills[0].goodsLines[0].unitPrice).toBeNull();
    expect(redacted.salesBills[0].payments).toBeNull();
    expect(redacted.salesBills[0].goodsLines[0].amount).toBeNull();

    const html = renderLotStockStatementHtml(redacted, { lang: "en", orientation: "portrait" });
    expect(html).not.toContain('data-testid="lss-gross-margin"');
    expect(html).not.toContain("Payments made (purchase)");
    expect(html).not.toContain("Payments received");
    expect(html).not.toContain("73,500.00");
  });

  it("renders valid paginated A4 HTML for 0 sales, 2 sales, and 5 sales in Portrait, Landscape, and RTL languages", () => {
    // 0 sales: omits SALES BILL and ALL SALES sections, shows "No paid yet"
    const zeroSales = makeSampleStatement(0);
    const htmlZero = renderLotStockStatementHtml(zeroSales, { lang: "en", orientation: "portrait" });
    expect(htmlZero).toContain('data-erp-paginate="true"');
    expect(htmlZero).toContain("PURCHASE BILL");
    expect(htmlZero).toContain("No paid yet");
    expect(htmlZero).not.toContain('data-bill-kind="sale"');
    expect(htmlZero).not.toContain('data-section="all-sales"');

    // 2 sales in Landscape
    const twoSales = makeSampleStatement(2);
    const htmlTwo = renderLotStockStatementHtml(twoSales, { lang: "en", orientation: "landscape" });
    expect(htmlTwo).toContain("cols-6");
    expect(htmlTwo).toContain("SALES BILL 1");
    expect(htmlTwo).toContain("SALES BILL 2");
    expect(htmlTwo).toContain("ALL SALES — ONE TABLE");
    expect(htmlTwo).toContain('data-testid="lss-gross-margin"');

    // 5 sales in Urdu RTL
    const fiveSales = makeSampleStatement(5);
    const htmlFiveUr = renderLotStockStatementHtml(fiveSales, { lang: "ur", orientation: "portrait" });
    expect(htmlFiveUr).toContain('dir="rtl"');
    expect(htmlFiveUr).toContain("لاٹ اسٹاک اسٹیٹمنٹ");
    expect(htmlFiveUr).toContain("SO-000105");
    expect(htmlFiveUr).toContain("500 BOX"); // 2500 - (5 * 400) = 500 BOX remaining
  });

  it("consolidates multi-container chunks on the same purchase bill in buildPsLotDetailView while preserving totals", () => {
    const baseChunk: PsStockChunk = {
      chunkId: "po:1:load:L1:0",
      sourceKind: "purchase_booking",
      purchaseBillId: "00000000-0000-0000-0000-000000000001",
      purchaseBillNo: "AE-001-0010",
      manualBillNo: "",
      purchaseDate: "2026-11-20",
      entryRef: "AE-001-0010",
      entryTypeLabel: "Purchase Booking",
      countryId: "c1",
      countryName: "UAE",
      countryCode: "AE",
      countryBranchId: "cb1",
      cityBranchId: "cib1",
      branchId: "cib1",
      branchName: "Dubai Branch",
      warehouseId: "w1",
      warehouseName: "Main WH",
      lotKey: "LOT:AE-001-0010:L-10",
      lotName: "L-10",
      loadingId: "L1",
      loadingNo: "PLR-000010",
      blNo: "BL-10",
      containerNo: "CONT-1",
      containers: [{ no: 1, containerNo: "CONT-1", seal: "S1", size: "40HC", qty: 1000, unit: "BAG", grossKg: 50500, netKg: 50000 }],
      purchaseAccountNo: "AE-PS-001",
      purchaseAccountName: "Purchase Account",
      supplierAccountNo: "SUP-001",
      supplierAccountName: "Supplier A",
      supplierShipperName: "Shipper A",
      goodsId: "g1",
      goodsName: "Black Mafta",
      brand: "ND",
      size: "50%",
      origin: "Afghanistan",
      unit: "BAG",
      purchasedQty: 1000,
      purchasedGrossKg: 50500,
      purchasedNetKg: 50000,
      transferredQty: 0,
      transferredGrossKg: 0,
      transferredNetKg: 0,
      adjustedQty: 0,
      adjustedGrossKg: 0,
      adjustedNetKg: 0,
      inTransitQty: 0,
      notLoaded: false,
      sales: [],
    };

    const secondContainerChunk: PsStockChunk = {
      ...baseChunk,
      chunkId: "po:1:load:L2:0",
      loadingId: "L2",
      containerNo: "CONT-2",
      containers: [{ no: 1, containerNo: "CONT-2", seal: "S2", size: "40HC", qty: 1160, unit: "BAG", grossKg: 58040, netKg: 58000 }],
      purchasedQty: 1160,
      purchasedGrossKg: 58040,
      purchasedNetKg: 58000,
    };

    const detail = buildPsLotDetailView([baseChunk, secondContainerChunk], "LOT:AE-001-0010:L-10");
    expect(detail).not.toBeNull();
    expect(detail!.purchasedItems).toHaveLength(1);
    expect(detail!.purchasedItems[0].qty).toBe(2160);
    expect(detail!.purchasedItems[0].containers).toHaveLength(2);
    expect(detail!.purchasedItems[0].containers[0].containerNo).toBe("CONT-1");
    expect(detail!.purchasedItems[0].containers[1].containerNo).toBe("CONT-2");
    expect(detail!.lot.pQtyByUnit.BAG).toBe(2160);
  });
});
