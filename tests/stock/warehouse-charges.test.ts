import { describe, expect, it } from "vitest";
import {
  DEFAULT_WAREHOUSE_INVOICE_TEMPLATE,
  WAREHOUSE_INVOICE_PLACEHOLDERS,
  calculateMonthlyWarehouseCharges,
  computeReceiptAllocations,
  formatWarehouseInvoiceNo,
  renderWarehouseInvoiceHtml,
  type WarehouseInvoiceTemplateData,
} from "@/lib/stock/warehouse-charges";

describe("warehouse charges & invoice engine", () => {
  it("formats invoice serial numbers as WHI-YYMM-XXXX", () => {
    expect(formatWarehouseInvoiceNo("2026-12", 1)).toBe("WHI-2612-0001");
    expect(formatWarehouseInvoiceNo("2026-08", 42)).toBe("WHI-2608-0042");
    expect(formatWarehouseInvoiceNo("2026-01", 0)).toBe("WHI-2601-0001");
  });

  it("calculates monthly storage box-days, handling in/out, and payments accurately", () => {
    const summary = calculateMonthlyWarehouseCharges({
      movements: [
        {
          id: "m-in-1",
          date: "2026-11-01",
          type: "STOCK_IN",
          qty: 100,
          unit: "Cartons",
          documentNo: "LP-001",
          containerOrTruck: "CONT-100",
          goodsName: "Walnut Kernel",
          lotNo: "LOT-001",
          partyName: "Supplier A",
        },
        {
          id: "m-out-1",
          date: "2026-12-01",
          type: "STOCK_OUT",
          qty: 40,
          unit: "Cartons",
          documentNo: "SL-001",
          containerOrTruck: "TRK-22",
          goodsName: "Walnut Kernel",
          lotNo: "LOT-001",
          partyName: "Buyer B",
        },
      ],
      rates: {
        currency: "AED",
        storageRatePerUnitMonth: 3,
        goodsInRate: 0.5,
        goodsOutRate: 0.25,
        freeDays: 0,
      },
      payments: [
        {
          id: "pay-1",
          date: "2026-11-28",
          reference: "RV-100",
          billingMonth: "2026-11",
          amount: 150,
        },
      ],
      dateFrom: "2026-11-01",
      dateTo: "2026-12-10",
      currentDate: "2026-12-10",
    });

    expect(summary.currency).toBe("AED");
    expect(summary.months).toHaveLength(2);

    const nov = summary.months[0];
    expect(nov.month).toBe("2026-11");
    expect(nov.storageBoxDays).toBe(3000); // 100 * 30 days
    expect(nov.storageAmount).toBe(300); // 3000 * (3 / 30)
    expect(nov.goodsInQty).toBe(100);
    expect(nov.goodsInAmount).toBe(50);
    expect(nov.totalAmount).toBe(350);
    expect(nov.paidAmount).toBe(150);
    expect(nov.dueAmount).toBe(200);
    expect(nov.closingQty).toBe(100);

    const dec = summary.months[1];
    expect(dec.month).toBe("2026-12");
    expect(dec.storageBoxDays).toBe(600); // 60 units remaining * 10 days (Dec 1..10)
    expect(dec.storageAmount).toBe(60);
    expect(dec.goodsOutQty).toBe(40);
    expect(dec.goodsOutAmount).toBe(10);
    expect(dec.totalAmount).toBe(70);
    expect(dec.closingQty).toBe(60);

    expect(summary.earlierMonthsTotalCharged).toBe(350);
    expect(summary.earlierMonthsTotalPaid).toBe(150);
    expect(summary.earlierMonthsTotalDue).toBe(200);
    expect(summary.allMonthsTotalCharged).toBe(420);
    expect(summary.allMonthsTotalPaid).toBe(150);
    expect(summary.allMonthsTotalDue).toBe(270);
  });

  it("applies configured freeDays before accruing storage box-days", () => {
    const noFree = calculateMonthlyWarehouseCharges({
      movements: [
        {
          id: "m1",
          date: "2026-12-01",
          type: "STOCK_IN",
          qty: 50,
          documentNo: "LP-1",
          containerOrTruck: "T-1",
          goodsName: "Almonds",
          partyName: "Party A",
        },
      ],
      rates: {
        currency: "AED",
        storageRatePerUnitMonth: 3,
        goodsInRate: 0,
        goodsOutRate: 0,
        freeDays: 0,
      },
      dateFrom: "2026-12-01",
      dateTo: "2026-12-10",
      currentDate: "2026-12-10",
    });

    const withFree = calculateMonthlyWarehouseCharges({
      movements: [
        {
          id: "m1",
          date: "2026-12-01",
          type: "STOCK_IN",
          qty: 50,
          documentNo: "LP-1",
          containerOrTruck: "T-1",
          goodsName: "Almonds",
          partyName: "Party A",
        },
      ],
      rates: {
        currency: "AED",
        storageRatePerUnitMonth: 3,
        goodsInRate: 0,
        goodsOutRate: 0,
        freeDays: 5,
      },
      dateFrom: "2026-12-01",
      dateTo: "2026-12-10",
      currentDate: "2026-12-10",
    });

    expect(noFree.thisMonth.storageBoxDays).toBe(500);
    expect(withFree.thisMonth.storageBoxDays).toBeLessThan(noFree.thisMonth.storageBoxDays);
    expect(withFree.thisMonth.storageAmount).toBeLessThan(noFree.thisMonth.storageAmount);
  });

  it("traces FIFO and explicit linkedReceiptId allocations between receipts and loadings", () => {
    const { receiptsById, loadingsById } = computeReceiptAllocations([
      {
        id: "in-1",
        date: "2026-11-02",
        type: "STOCK_IN",
        qty: 60,
        documentNo: "LP-01",
        containerOrTruck: "CONT-A",
        goodsName: "Walnut Kernel",
        partyName: "Sup A",
      },
      {
        id: "in-2",
        date: "2026-11-05",
        type: "STOCK_IN",
        qty: 80,
        documentNo: "LP-02",
        containerOrTruck: "CONT-B",
        goodsName: "Walnut Kernel",
        partyName: "Sup B",
      },
      {
        id: "out-1",
        date: "2026-11-10",
        type: "STOCK_OUT",
        qty: 70,
        documentNo: "SL-01",
        containerOrTruck: "TRK-1",
        goodsName: "Walnut Kernel",
        partyName: "Buyer X",
      },
      {
        id: "out-2",
        date: "2026-11-12",
        type: "STOCK_OUT",
        qty: 20,
        documentNo: "SL-02",
        containerOrTruck: "TRK-2",
        goodsName: "Walnut Kernel",
        partyName: "Buyer Y",
        linkedReceiptId: "in-2",
      },
    ]);

    const r1 = receiptsById.get("in-1")!;
    const r2 = receiptsById.get("in-2")!;
    expect(r1.cameIn).toBe(60);
    expect(r1.wentOut).toBe(60);
    expect(r1.balance).toBe(0);

    expect(r2.cameIn).toBe(80);
    expect(r2.wentOut).toBe(30); // 10 overflow from out-1 + 20 explicit from out-2
    expect(r2.balance).toBe(50);

    const out1Trace = loadingsById.get("out-1")!;
    expect(out1Trace.qtyOut).toBe(70);
    expect(out1Trace.receiptLinks).toHaveLength(2);
    expect(out1Trace.receiptLinks[0].takenQty).toBe(60);
    expect(out1Trace.receiptLinks[1].takenQty).toBe(10);

    const out2Trace = loadingsById.get("out-2")!;
    expect(out2Trace.receiptLinks).toHaveLength(1);
    expect(out2Trace.receiptLinks[0].receiptId).toBe("in-2");
    expect(out2Trace.receiptLinks[0].takenQty).toBe(20);
  });

  it("renders DEFAULT_WAREHOUSE_INVOICE_TEMPLATE with all placeholders, RTL direction, and XSS escaping", () => {
    expect(WAREHOUSE_INVOICE_PLACEHOLDERS.length).toBeGreaterThanOrEqual(20);

    const data: WarehouseInvoiceTemplateData = {
      logo: "https://api.dgt.llc/logo.png",
      warehouse_name: "DAMAAN Warehouse",
      warehouse_full_name: "Damaan Cold Storage LLC",
      warehouse_account_no: "AE-AEDU-WH-001",
      warehouse_branch: "Dubai Main Branch",
      invoice_no: "WHI-2612-0001",
      invoice_date: "07 Dec 2026",
      invoice_month: "December 2026",
      bill_to_name: "Al Noor Trading <script>alert(1)</script>",
      bill_to_account: "AE-AEDU-PS-009",
      goods_name: "Walnut Kernel",
      lot_no: "LOT-2026-01",
      closing_qty: "2,250",
      unit: "Cartons",
      currency: "AED",
      total: "1,250.00",
      paid: "250.00",
      amount_due: "1,000.00",
      prepared_by: "Super Admin",
      checked_by: "Accounts Lead",
      keeper: "Tariq",
      lines: [
        { no: "1", description: "Storage (3,000 box-days)", qty: "3,000", rate: "0.10", amount: "300.00" },
        { no: "2", description: "Goods In Handling", qty: "2,250", rate: "0.42", amount: "950.00" },
      ],
      movements: [
        { date: "2026-12-01", movement: "Goods Receipt", document: "LP-001", vehicle: "CONT-88", qty: "2,250" },
      ],
    };

    const htmlEn = renderWarehouseInvoiceHtml(DEFAULT_WAREHOUSE_INVOICE_TEMPLATE, data, "en");
    expect(htmlEn).toContain('lang="en" dir="ltr"');
    expect(htmlEn).toContain("WHI-2612-0001");
    expect(htmlEn).toContain("DAMAAN Warehouse");
    expect(htmlEn).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(htmlEn).not.toContain("<script>alert(1)</script>");
    expect(htmlEn).toContain('<img src="https://api.dgt.llc/logo.png"');
    expect(htmlEn).toContain("Storage (3,000 box-days)");
    expect(htmlEn).toContain("CONT-88");
    expect(htmlEn).not.toMatch(/\{\{[a-zA-Z0-9_#/]+\}\}/);

    const htmlUr = renderWarehouseInvoiceHtml(DEFAULT_WAREHOUSE_INVOICE_TEMPLATE, data, "ur");
    expect(htmlUr).toContain('lang="ur" dir="rtl"');

    const htmlPs = renderWarehouseInvoiceHtml(DEFAULT_WAREHOUSE_INVOICE_TEMPLATE, data, "ps");
    expect(htmlPs).toContain('lang="ps" dir="rtl"');
  });
});
