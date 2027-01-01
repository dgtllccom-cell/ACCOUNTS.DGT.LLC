import { describe, expect, it } from "vitest";
import { autoLocalSalesReports, reportOrAuto } from "@/lib/sales/local-sales-auto-reports";
import { localTransferReadiness } from "@/lib/sales/local-transfer-readiness";

const facts = {
  billNo: "SO-00000003", billDate: "2027-01-01",
  customerName: "Asad Ke Kha Warehouse Account", customerCode: "AE-AEDU-WH-002",
  salesName: "Dubai Purchase and Sales Account", salesCode: "AE-AEDU-PS-001",
  goods: [{ name: "Walnut Kernel", qty: 2500, unit: "CARTONS", lotNo: "LOT-2612-000002" }],
  netKg: 25000, grossKg: 25625, total: 450018, currency: "AED",
  deliveryType: "Warehouse transfer", deliveryDate: "2027-01-01", deliverTo: "Customer warehouse", costPaidBy: "Customer",
  paymentCondition: "Credit pay", payBy: "Cheque", creditDays: 30, payByDate: "2027-01-31", advanceAmount: 0, remainingAmount: 450018,
};
const en = (_k: string, fallback: string) => fallback;

describe("Local Sales automatic reports", () => {
  it("writes all four reports from the bill's own data", () => {
    const r = autoLocalSalesReports(facts, en);
    expect(r.delivery).toContain("2,500 CARTONS Walnut Kernel (lot LOT-2612-000002)");
    expect(r.delivery).toContain("Asad Ke Kha Warehouse Account");
    expect(r.payment).toContain("450,018.00 AED");
    expect(r.payment).toContain("2027-01-31 (30 days)");
    expect(r.goods).toContain("gross 25,625 KG, net 25,000 KG");
    expect(r.bill).toContain("Dr AE-AEDU-WH-002 Asad Ke Kha Warehouse Account / Cr AE-AEDU-PS-001 Dubai Purchase and Sales Account");
  });

  it("writes nothing before goods are entered, and a written report always wins", () => {
    expect(autoLocalSalesReports({ ...facts, goods: [] }, en)).toEqual({ delivery: "", payment: "", goods: "", bill: "" });
    expect(reportOrAuto("as ok", "auto text")).toBe("as ok");
    expect(reportOrAuto("  ", "auto text")).toBe("auto text");
  });
});

describe("Local Sales transfer: customer and sales account must differ", () => {
  const order = (customer: string, sales: string) => ({
    customer_account_id: customer, order_total: 450018,
    form_data: { form: { customerAccountId: customer, salesAccountId: sales, billReport: "ok" }, goodsEntries: [{ qtyNo: 1 }] },
  });

  it("is not ready when DR and CR are the same account", () => {
    const r = localTransferReadiness(order("ps-1", "ps-1"));
    expect(r.sameAccount).toBe(true);
    expect(r.accounts).toBe(false);
    expect(r.ready).toBe(false);
  });

  it("is ready with two different accounts", () => {
    const r = localTransferReadiness(order("wh-2", "ps-1"));
    expect(r.sameAccount).toBe(false);
    expect(r.ready).toBe(true);
  });
});
