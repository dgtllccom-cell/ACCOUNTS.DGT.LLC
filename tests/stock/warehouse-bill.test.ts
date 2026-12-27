import { describe, expect, it } from "vitest";
import { roznamchaPostingSchema } from "@/lib/api/erp-validation";
import { chargeLinesToPrintLines, computeWarehouseBillChargeLine, totalWarehouseBillChargeLines, warehouseBillLinesBlocker, warehouseBillLinesFromCalc } from "@/lib/stock/warehouse-bill";
import { slimWarehouseRegisterHtml } from "@/lib/reports/warehouse-print-style";
import { warehouseBillLotAmounts, warehouseBillMakeBlocker } from "@/lib/stock/warehouse-bill";
import { applyWarehouseBillTemplate, DEFAULT_WAREHOUSE_BILL_TEMPLATE, renderWarehouseBillHtml, WAREHOUSE_BILL_TEMPLATE_KEYS } from "@/lib/reports/warehouse-bill-print";
import {
  allocateWarehouseBillPayments,
  buildWarehouseBillRoznamchaPayload,
  calculateWarehouseBill,
  decideWarehouseBillPosting,
  defaultWarehouseBillPeriod,
  formatWarehouseBillNo,
  roznamchaTypeForLedgers,
  resolveWarehouseBillCurrency,
  sumWarehouseBillsByCurrency,
  buildWarehouseBillPaymentPayload,
  warehouseBillPaymentVoucher,
  WAREHOUSE_BILL_PAYMENT_SOURCE_TYPE,
  WAREHOUSE_BILL_SOURCE_MODULE,
  WAREHOUSE_BILL_SOURCE_TYPE,
  type WarehouseBillLot,
  type WarehouseBillMovement,
} from "@/lib/stock/warehouse-bill";

// The owner's demo (Dec 2026, DAMAAN Warehouse) as real-shaped input.
const lots: WarehouseBillLot[] = [
  { lotId: "l13", lotRef: "LOT-AE-0013", goodsName: "Black Pepper", detail: "550 GL", unit: "CARTON", purchaseBillNo: "PLR-33", cbmPerUnit: 0.045 },
  { lotId: "l12", lotRef: "LOT-AE-0012", goodsName: "CASHEW KERNEL", detail: "W320", unit: "BAG", purchaseBillNo: "PLR-29", cbmPerUnit: 0.06 },
  { lotId: "l14", lotRef: "LOT-AE-0014", goodsName: "Walnut In Shell", detail: "185", unit: "BAG", purchaseBillNo: "LP-18", cbmPerUnit: 0.08 },
  { lotId: "l16", lotRef: "LOT-AE-0016", goodsName: "Almond Kernel", detail: "27/30", unit: "CARTON", purchaseBillNo: "PLR-36", cbmPerUnit: 0.04 },
  { lotId: "old", lotRef: "LOT-AE-0001", goodsName: "Gone", detail: "", unit: "BAG", purchaseBillNo: "X", cbmPerUnit: null },
];
const mv: WarehouseBillMovement[] = [
  { lotId: "l13", date: "2026-11-23", qty: 1800, direction: "in", entryNo: "PLR-33" },
  { lotId: "l12", date: "2026-12-06", qty: 1000, direction: "in", entryNo: "RC-14" },
  { lotId: "l14", date: "2026-12-12", qty: 2200, direction: "in", entryNo: "LP-18" },
  { lotId: "l13", date: "2026-12-18", qty: 300, direction: "out", entryNo: "LS-31" },
  { lotId: "l14", date: "2026-12-21", qty: 2200, direction: "out", entryNo: "SB-24" },
  { lotId: "l13", date: "2026-12-24", qty: 250, direction: "out", entryNo: "LS-34" },
  { lotId: "l16", date: "2026-12-26", qty: 900, direction: "in", entryNo: "RC-17" },
  { lotId: "old", date: "2026-10-01", qty: 50, direction: "in", entryNo: "A" },
  { lotId: "old", date: "2026-10-20", qty: 50, direction: "out", entryNo: "B" },
];
const base = { periodType: "monthly" as const, dateFrom: "2026-12-01", dateTo: "2026-12-31", basis: "piece" as const, rate: 1.5, includeHandling: true, handlingInRate: 0.25, handlingOutRate: 0.25 };

describe("warehouse bill rent", () => {
  it("splits a lot into stretches when part of it is sold, monthly per piece (matches the demo)", () => {
    const r = calculateWarehouseBill(lots, mv, base);
    expect(r.periodDays).toBe(31);
    const pepper = r.rentLines.filter((l) => l.lotId === "l13");
    expect(pepper.map((l) => [l.from, l.to, l.days, l.qty])).toEqual([
      ["2026-12-01", "2026-12-17", 17, 1800],
      ["2026-12-18", "2026-12-23", 6, 1500],
      ["2026-12-24", null, 8, 1250],
    ]);
    expect(pepper[0].amount).toBeCloseTo((1800 * 1.5 * 17) / 31, 2);
    const walnut = r.rentLines.filter((l) => l.lotId === "l14");
    expect(walnut).toHaveLength(1);
    expect(walnut[0]).toMatchObject({ from: "2026-12-12", to: "2026-12-20", days: 9 });
    expect(r.rentLines.some((l) => l.lotId === "old")).toBe(false); // left before the period
    expect(r.rentAmount).toBeCloseTo(4877.42, 1);
  });

  it("charges loading / unloading for every movement inside the period and only when asked", () => {
    const r = calculateWarehouseBill(lots, mv, base);
    expect(r.handlingLines).toHaveLength(6);
    expect(r.handlingAmount).toBe(1712.5);
    expect(r.totalAmount).toBeCloseTo(r.rentAmount + 1712.5, 2);
    const none = calculateWarehouseBill(lots, mv, { ...base, includeHandling: false });
    expect(none.handlingLines).toHaveLength(0);
    expect(none.totalAmount).toBe(none.rentAmount);
  });

  it("uses 10 as the period days for a 10-day bill", () => {
    const p = defaultWarehouseBillPeriod("ten_days", "2026-12-11");
    expect(p).toEqual({ dateFrom: "2026-12-11", dateTo: "2026-12-20" });
    const r = calculateWarehouseBill(lots, mv, { ...base, periodType: "ten_days", ...p, includeHandling: false });
    expect(r.periodDays).toBe(10);
    const cashew = r.rentLines.find((l) => l.lotId === "l12")!;
    expect(cashew.days).toBe(10);
    expect(cashew.amount).toBe(1500); // 1000 × 1.5 × 10 / 10
  });

  it("charges by CBM and reports lots without CBM data", () => {
    const r = calculateWarehouseBill(lots, mv, { ...base, basis: "cbm", rate: 10, includeHandling: false });
    const cashew = r.rentLines.find((l) => l.lotId === "l12")!;
    expect(cashew.units).toBeCloseTo(60, 4);
    expect(cashew.amount).toBeCloseTo((60 * 10 * 26) / 31, 2);
    const noCbm = calculateWarehouseBill([{ ...lots[1], cbmPerUnit: null }], mv, { ...base, basis: "cbm", rate: 10 });
    expect(noCbm.lotsMissingCbm).toEqual(["l12"]);
    expect(noCbm.totalAmount).toBe(0);
    const typed = calculateWarehouseBill([{ ...lots[1], cbmPerUnit: null }], mv, { ...base, basis: "cbm", rate: 10, includeHandling: false, cbmOverrides: { l12: 0.06 } });
    expect(typed.lotsMissingCbm).toEqual([]);
    expect(typed.totalAmount).toBeCloseTo((60 * 10 * 26) / 31, 2);
  });

  it("builds the stock statement opening · in · out · closing", () => {
    const r = calculateWarehouseBill(lots, mv, base);
    expect(r.stockLines.find((s) => s.lotId === "l13")).toMatchObject({ opening: 1800, qtyIn: 0, qtyOut: 550, closing: 1250, closingCbm: 56.25 });
    expect(r.stockLines.find((s) => s.lotId === "l14")).toMatchObject({ opening: 0, qtyIn: 2200, qtyOut: 2200, closing: 0 });
  });

  it("refuses an invalid period", () => {
    expect(() => calculateWarehouseBill(lots, mv, { ...base, dateFrom: "2026-12-31", dateTo: "2026-12-01" })).toThrow("INVALID_PERIOD");
  });

  it("numbers the bills per country", () => {
    expect(formatWarehouseBillNo("AE", 4)).toBe("WHB-AE-0004");
    expect(formatWarehouseBillNo("pk", 1)).toBe("WHB-PK-0001");
  });
});

describe("warehouse bill paid / due", () => {
  it("applies Daily Payments to the oldest bill first", () => {
    const res = allocateWarehouseBillPayments(
      [{ id: "b3", billDate: "2026-12-31", billNo: "3", totalAmount: 500 }, { id: "b1", billDate: "2026-10-31", billNo: "1", totalAmount: 300 }, { id: "b2", billDate: "2026-11-30", billNo: "2", totalAmount: 300 }],
      [{ date: "2026-11-05", amount: 300 }, { date: "2026-12-05", amount: 100 }],
    );
    expect(res.get("b1")).toEqual({ paid: 300, due: 0, status: "paid" });
    expect(res.get("b2")).toEqual({ paid: 100, due: 200, status: "part" });
    expect(res.get("b3")).toEqual({ paid: 0, due: 500, status: "due" });
  });

  it("gives a payment made against a bill (WHP-<bill no>-NN) to that bill first", () => {
    const res = allocateWarehouseBillPayments(
      [{ id: "b1", billDate: "2026-10-31", billNo: "WHB-AE-0001", totalAmount: 300 }, { id: "b2", billDate: "2026-11-30", billNo: "WHB-AE-0002", totalAmount: 300 }],
      [{ date: "2026-12-01", amount: 200, reference: warehouseBillPaymentVoucher("WHB-AE-0002", 1) }],
    );
    expect(res.get("b2")).toEqual({ paid: 200, due: 100, status: "part" });
    expect(res.get("b1")).toEqual({ paid: 0, due: 300, status: "due" });
  });

  it("never pays a bill with money of another currency, and never adds totals across currencies", () => {
    const res = allocateWarehouseBillPayments(
      [{ id: "pk", billDate: "2026-12-31", billNo: "WHB-PK-0001", totalAmount: 50000, currency: "PKR" }, { id: "ae", billDate: "2026-12-31", billNo: "WHB-AE-0001", totalAmount: 500, currency: "AED" }],
      [{ date: "2026-12-31", amount: 20000, currency: "PKR" }],
    );
    expect(res.get("pk")).toEqual({ paid: 20000, due: 30000, status: "part" });
    expect(res.get("ae")).toEqual({ paid: 0, due: 500, status: "due" });
    expect(sumWarehouseBillsByCurrency([
      { currency: "PKR", totalAmount: 50000, paid: 20000, due: 30000 }, { currency: "AED", totalAmount: 500, paid: 0, due: 500 },
    ])).toEqual([{ currency: "PKR", count: 1, total: 50000, paid: 20000, due: 30000 }, { currency: "AED", count: 1, total: 500, paid: 0, due: 500 }]);
  });
});

describe("warehouse bill currency (each country in its own currency)", () => {
  it("uses the warehouse country currency, never a default, and refuses accounts kept in another currency", () => {
    expect(resolveWarehouseBillCurrency("pkr", ["PKR", null])).toEqual({ currency: "PKR" });
    expect(resolveWarehouseBillCurrency(null, ["AED"])).toEqual({ error: "NO_CURRENCY" });
    expect(resolveWarehouseBillCurrency("PKR", ["PKR", "AED"])).toEqual({ error: "CURRENCY_MISMATCH", currency: "PKR" });
  });

  it("bills a Pakistan warehouse in PKR end to end (rent, posting, payment)", () => {
    const r = calculateWarehouseBill(lots, mv, { ...base, rate: 40, handlingInRate: 5, handlingOutRate: 5 });
    const posting = buildWarehouseBillRoznamchaPayload({ ...postingBase, billNo: formatWarehouseBillNo("PK", 1), totalAmount: r.totalAmount, currency: "PKR", warehouseName: "Quetta Warehouse 02" });
    expect(posting.voucherNo).toBe("WHB-PK-0001");
    expect(posting.lines.every((l) => l.currency === "PKR" && l.exchangeRate === 1)).toBe(true);
    expect(posting.lines[0].debit).toBe(r.totalAmount);
    const payment = buildWarehouseBillPaymentPayload({
      paymentId: "1f0f3a52-8f8e-4d55-9a53-6a3a5f2c1a11", billNo: "WHB-PK-0001", voucherNo: warehouseBillPaymentVoucher("WHB-PK-0001", 1), paymentDate: "2026-12-31",
      amount: 1000, due: r.totalAmount, currency: "PKR", warehouseName: "Quetta Warehouse 02",
      warehouseLedger: postingBase.creditLedger, paidFromLedger: { id: "2a1b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d", scope: "city_branch" },
      countryId: null, countryBranchId: null, cityBranchId: postingBase.cityBranchId,
    });
    expect(payment.lines[0]).toMatchObject({ ledgerId: postingBase.creditLedger.id, debit: 1000, currency: "PKR" });
    expect(payment.lines[1]).toMatchObject({ credit: 1000, currency: "PKR" });
    expect(payment.voucherNo).toBe("WHP-WHB-PK-0001-01");
    expect(payment.sourceTransactionType).toBe(WAREHOUSE_BILL_PAYMENT_SOURCE_TYPE);
    expect(() => roznamchaPostingSchema.parse(payment)).not.toThrow();
    expect(() => buildWarehouseBillPaymentPayload({ paymentId: "x", billNo: "WHB-PK-0001", voucherNo: "v", paymentDate: "2026-12-31", amount: r.totalAmount + 1, due: r.totalAmount, currency: "PKR", warehouseName: "Q", warehouseLedger: postingBase.creditLedger, paidFromLedger: { id: "p", scope: "city_branch" }, countryId: null, countryBranchId: null, cityBranchId: null })).toThrow("OVER_DUE");
  });
});

const postingBase = {
    billId: "8b0f3a52-8f8e-4d55-9a53-6a3a5f2c1a11", billNo: "WHB-AE-0004", billDate: "2026-12-31", dateFrom: "2026-12-01", dateTo: "2026-12-31",
    totalAmount: 6589.92, currency: "AED", warehouseName: "DAMAAN Warehouse",
    debitLedger: { id: "5b6d2f0e-2b8a-4a2b-9d0c-1e2f3a4b5c6d", scope: "city_branch" }, creditLedger: { id: "6c7e3f1a-3c9b-4b3c-8e1d-2f3a4b5c6d7e", scope: "city_branch" },
    countryId: "7d8f4a2b-4d0c-4c4d-9f2e-3a4b5c6d7e8f", countryBranchId: null, cityBranchId: "9e0a5b3c-5e1d-4d5e-8a3f-4b5c6d7e8f90",
};

describe("warehouse bill Business Roznamcha posting", () => {
  const input = {
    billId: "8b0f3a52-8f8e-4d55-9a53-6a3a5f2c1a11", billNo: "WHB-AE-0004", billDate: "2026-12-31", dateFrom: "2026-12-01", dateTo: "2026-12-31",
    totalAmount: 6589.92, currency: "AED", warehouseName: "DAMAAN Warehouse",
    debitLedger: { id: "5b6d2f0e-2b8a-4a2b-9d0c-1e2f3a4b5c6d", scope: "city_branch" }, creditLedger: { id: "6c7e3f1a-3c9b-4b3c-8e1d-2f3a4b5c6d7e", scope: "city_branch" },
    countryId: "7d8f4a2b-4d0c-4c4d-9f2e-3a4b5c6d7e8f", countryBranchId: null, cityBranchId: "9e0a5b3c-5e1d-4d5e-8a3f-4b5c6d7e8f90",
  };

  it("posts DR = selected account and CR = warehouse own account for the bill total, as a Warehouse Expenses Bill", () => {
    const p = buildWarehouseBillRoznamchaPayload(input);
    expect(p.lines[0]).toMatchObject({ ledgerId: input.debitLedger.id, debit: 6589.92, credit: 0, currency: "AED" });
    expect(p.lines[1]).toMatchObject({ ledgerId: input.creditLedger.id, debit: 0, credit: 6589.92 });
    expect(p.roznamchaCategory).toBe("business");
    expect(p.paymentDetails).toMatchObject({ invoiceName: "Warehouse Expenses Bill", invoiceNumber: "WHB-AE-0004" });
    expect(p.sourceModule).toBe(WAREHOUSE_BILL_SOURCE_MODULE);
    expect(p.sourceTransactionType).toBe(WAREHOUSE_BILL_SOURCE_TYPE);
    expect(p.sourceTransactionId).toBe(input.billId);
    expect(p.narration).toBe("Warehouse rent + handling · DAMAAN Warehouse · 01/12/2026 – 31/12/2026");
    expect(p.type).toBe("branch");
    // the shared posting service accepts it
    expect(() => roznamchaPostingSchema.parse(p)).not.toThrow();
  });

  it("refuses zero amounts and the same account on both sides", () => {
    expect(() => buildWarehouseBillRoznamchaPayload({ ...input, totalAmount: 0 })).toThrow("ZERO_AMOUNT");
    expect(() => buildWarehouseBillRoznamchaPayload({ ...input, creditLedger: input.debitLedger })).toThrow("SAME_ACCOUNT");
  });

  it("picks a roznamcha type both ledgers can post under", () => {
    expect(roznamchaTypeForLedgers(["city_branch", "country"])).toBe("country");
    expect(roznamchaTypeForLedgers(["super_admin", "branch"])).toBe("super_admin");
  });

  it("is idempotent: one bill → one entry", () => {
    expect(decideWarehouseBillPosting({ roznamchaEntryId: "e1" }, null)).toEqual({ action: "already_posted", entryId: "e1" });
    expect(decideWarehouseBillPosting({ roznamchaEntryId: null }, "e2")).toEqual({ action: "link_existing", entryId: "e2" });
    expect(decideWarehouseBillPosting({ roznamchaEntryId: null }, null)).toEqual({ action: "post", entryId: null });
  });
});


describe("Make bill — why it 'did not generate' (owner 27-Dec-2026)", () => {
  // Production, read-only (DAMAAN Warehouse ACC-000069, AED, own ledger a9c8…): one lot in on 22-Dec, sold out on 24-Dec.
  const dLots: WarehouseBillLot[] = [{ lotId: "w", lotRef: "LOT-2612-000002", goodsName: "Walnut Kernel", detail: "", unit: "UNIT", purchaseBillNo: "", cbmPerUnit: null }];
  const dMoves: WarehouseBillMovement[] = [
    { lotId: "w", date: "2026-12-22", qty: 2100, direction: "in", entryNo: "GT-2026-000001" },
    { lotId: "w", date: "2026-12-24", qty: 2100, direction: "out", entryNo: "SO-00000002" },
  ];
  const base = { hasData: true, currency: "AED", ownLedgerId: "own", basis: "piece" as const, lotsMissingCbm: 0, debitLedgerId: "dr" };

  it("the page opened with rate 0, so the bill amount was 0 and the server refused it (ZERO_AMOUNT) — now the reason is shown", () => {
    const calc = calculateWarehouseBill(dLots, dMoves, { periodType: "monthly", dateFrom: "2026-12-01", dateTo: "2026-12-31", basis: "piece", rate: 0, includeHandling: true, handlingInRate: 0, handlingOutRate: 0 });
    expect(calc.rentLines).toHaveLength(1);
    expect(calc.totalAmount).toBe(0);
    expect(warehouseBillMakeBlocker({ ...base, rentLineCount: calc.rentLines.length, stockLineCount: calc.stockLines.length, rate: 0, includeHandling: true, totalAmount: calc.totalAmount })).toBe("NO_RATE");
  });

  it("an empty warehouse (the first by alphabet) gives NO_GOODS, never a silent disabled button", () => {
    const calc = calculateWarehouseBill([], [], { periodType: "monthly", dateFrom: "2026-12-01", dateTo: "2026-12-31", basis: "piece", rate: 5, includeHandling: false, handlingInRate: 0, handlingOutRate: 0 });
    expect(warehouseBillMakeBlocker({ ...base, rentLineCount: calc.rentLines.length, stockLineCount: calc.stockLines.length, rate: 5, totalAmount: calc.totalAmount })).toBe("NO_GOODS");
  });

  it("with a rate and a DR account the Super Admin can make the DAMAAN bill (2 days × 2,100 × rate ÷ 31)", () => {
    const calc = calculateWarehouseBill(dLots, dMoves, { periodType: "monthly", dateFrom: "2026-12-01", dateTo: "2026-12-31", basis: "piece", rate: 1, includeHandling: true, handlingInRate: 0.1, handlingOutRate: 0.1 });
    expect(calc.rentAmount).toBe(135.48);
    expect(calc.handlingAmount).toBe(420);
    const blocker = warehouseBillMakeBlocker({ ...base, rentLineCount: calc.rentLines.length, stockLineCount: calc.stockLines.length, rate: 1, includeHandling: true, handlingInRate: 0.1, handlingOutRate: 0.1, totalAmount: calc.totalAmount });
    expect(blocker).toBeNull();
    expect(warehouseBillMakeBlocker({ ...base, debitLedgerId: "", rentLineCount: 1, stockLineCount: 1, rate: 1, totalAmount: 10 })).toBe("NO_DEBIT_ACCOUNT");
    expect(warehouseBillMakeBlocker({ ...base, debitLedgerId: "own", rentLineCount: 1, stockLineCount: 1, rate: 1, totalAmount: 10 })).toBe("SAME_ACCOUNT");
    expect(warehouseBillMakeBlocker({ ...base, alreadyPosted: true, rentLineCount: 1, stockLineCount: 1, rate: 1, totalAmount: 10 })).toBe("ALREADY_POSTED");
    expect(warehouseBillMakeBlocker({ ...base, ownLedgerId: null, rentLineCount: 1, stockLineCount: 1, rate: 1, totalAmount: 10 })).toBe("NO_WAREHOUSE_ACCOUNT");
    expect(warehouseBillMakeBlocker({ ...base, currency: "", rentLineCount: 1, stockLineCount: 1, rate: 1, totalAmount: 10 })).toBe("NO_CURRENCY");
  });

  it("per-lot amounts of a saved bill come from its rent + handling lines (also from string-encoded JSON)", () => {
    const lines = { rentLines: [{ lotRef: "A", amount: 10.5 }, { lotRef: "B", amount: 4 }], handlingLines: [{ lotRef: "A", amount: 2 }] };
    expect(warehouseBillLotAmounts(lines)).toEqual({ A: 12.5, B: 4 });
    expect(warehouseBillLotAmounts(JSON.stringify(lines))).toEqual({ A: 12.5, B: 4 });
    expect(warehouseBillLotAmounts(null)).toEqual({});
  });
});

describe("Warehouse bill document templates (cold / dry) — full A4", () => {
  const tr = (_k: string, fb: string) => fb;
  const d = {
    kind: "cold" as const, companyName: "DGT", branchLine: "Dubai", billNo: "WHB-AE-0001", billDate: "2026-12-31", warehouseName: "DAMAAN Warehouse",
    warehouseAccountNo: "ACC-000069", dateFrom: "2026-12-01", dateTo: "2026-12-31", periodType: "monthly" as const, basis: "piece" as const, rate: 1, currency: "AED",
    debitAccount: "DR", creditAccount: "CR", includeHandling: false, includeStock: false, rentLines: [], handlingLines: [], stockLines: [], rentAmount: 10, handlingAmount: 0, paidAmount: 0, totalAmount: 10,
  };
  it("keys live in the document template system and the default fills a full A4 page", () => {
    expect(WAREHOUSE_BILL_TEMPLATE_KEYS).toEqual({ cold: "warehouse_expenses_bill_cold", dry: "warehouse_expenses_bill_dry" });
    const html = renderWarehouseBillHtml(d, tr, "en", "ltr");
    expect(html).toContain("@page{size:A4 portrait;margin:8mm}");
    expect(html).toContain("Arial Narrow");
    expect(html).toContain("border:0.5pt solid");
    expect(html).toContain("thead{display:table-header-group}");
    expect(html).toContain("COLD STORAGE BILL");
    expect(html).not.toContain("{{");
  });
  it("an edited template is used, its scripts / handlers are removed and unknown placeholders are blank", () => {
    const html = renderWarehouseBillHtml(d, tr, "ur", "rtl", `<html dir="{{dir}}"><body onload="x()"><script>alert(1)</script><h1>{{title}}</h1>{{bill_no}} {{nope}}</body></html>`);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("<h1>COLD STORAGE BILL</h1>");
    expect(html).toContain("WHB-AE-0001");
    expect(html).not.toMatch(/script|onload|\{\{/);
    expect(applyWarehouseBillTemplate(DEFAULT_WAREHOUSE_BILL_TEMPLATE, {})).not.toContain("{{");
  });
});


describe("line-by-line bill (entry screen): amounts are recomputed, total = sum of lines", () => {
  const base = { goodsName: "Walnut Kernel", unit: "UNIT", basis: "piece" as const };
  it("rent = qty × rate × days ÷ period days; handling = qty × rate; client amounts are ignored", () => {
    const rent = computeWarehouseBillChargeLine({ ...base, id: "1", kind: "rent", lotRef: "LOT-1", dateFrom: "2026-12-22", dateTo: "2026-12-23", qty: 2100, rate: 1, amount: 999999 }, "monthly");
    expect(rent).toMatchObject({ days: 2, periodDays: 31, amount: 135.48 });
    const ten = computeWarehouseBillChargeLine({ ...base, id: "2", kind: "rent", lotRef: "*", dateFrom: "2026-12-01", dateTo: "2026-12-10", qty: 100, rate: 5 }, "ten_days");
    expect(ten).toMatchObject({ days: 10, periodDays: 10, amount: 500 });
    const out = computeWarehouseBillChargeLine({ ...base, id: "3", kind: "handling_out", lotRef: "LOT-1", dateFrom: "2026-12-24", dateTo: "2026-12-24", qty: 2100, rate: 0.1 }, "monthly");
    expect(out.amount).toBe(210);
    const t = totalWarehouseBillChargeLines([rent, ten, out], "monthly");
    expect(t).toMatchObject({ rentAmount: 135.48 + 161.29, handlingAmount: 210 });
    expect(t.totalAmount).toBe(Math.round((135.48 + 161.29 + 210) * 100) / 100);
  });
  it("lines print in the A4 bill's rent / handling tables and count per lot", () => {
    const t = totalWarehouseBillChargeLines([
      { ...base, id: "1", kind: "rent", lotRef: "LOT-1", dateFrom: "2026-12-01", dateTo: "2026-12-31", qty: 10, rate: 3 },
      { ...base, id: "2", kind: "handling_in", lotRef: "LOT-1", dateFrom: "2026-12-02", dateTo: "2026-12-02", qty: 10, rate: 1 },
    ], "monthly");
    const p = chargeLinesToPrintLines(t.lines);
    expect(p.rentLines).toHaveLength(1);
    expect(p.handlingLines[0]).toMatchObject({ direction: "in", amount: 10 });
    expect(warehouseBillLotAmounts({ chargeLines: t.lines })).toEqual({ "LOT-1": 40 });
  });
  it("Fill lines from stock = one rent line per lot stretch (with the rate typed) + handling lines", () => {
    const calc = calculateWarehouseBill(lots, mv, { periodType: "monthly", dateFrom: "2026-12-01", dateTo: "2026-12-31", basis: "piece", rate: 2, includeHandling: true, handlingInRate: 0.5, handlingOutRate: 0.5 });
    let n = 0;
    const filled = warehouseBillLinesFromCalc(calc, "piece", () => `id${++n}`);
    const t = totalWarehouseBillChargeLines(filled, "monthly");
    expect(filled.filter((l) => l.kind === "rent")).toHaveLength(calc.rentLines.length);
    expect(t.rentAmount).toBeCloseTo(calc.rentAmount, 1);
    expect(t.handlingAmount).toBeCloseTo(calc.handlingAmount, 2);
  });
  it("Save bill says why it cannot post yet", () => {
    const ok = { hasData: true, currency: "AED", ownLedgerId: "own", lineCount: 2, totalAmount: 10, debitLedgerId: "dr" };
    expect(warehouseBillLinesBlocker(ok)).toBeNull();
    expect(warehouseBillLinesBlocker({ ...ok, lineCount: 0 })).toBe("NO_LINES");
    expect(warehouseBillLinesBlocker({ ...ok, totalAmount: 0 })).toBe("ZERO_AMOUNT");
    expect(warehouseBillLinesBlocker({ ...ok, debitLedgerId: "" })).toBe("NO_DEBIT_ACCOUNT");
  });
  it("warehouse registers print slim: narrow font, 0.5pt grid, repeated headers", () => {
    const html = slimWarehouseRegisterHtml("<html><head><title>x</title></head><body></body></html>");
    expect(html).toMatch(/Arial Narrow[\s\S]*<\/head>/);
    expect(html).toContain("border:0.5pt solid");
    expect(html).toContain("thead{display:table-header-group}");
  });
});
