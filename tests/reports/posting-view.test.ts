import { describe, expect, it } from "vitest";
import { postingDetailLines, postingTypeLabel, postingView } from "@/lib/roznamcha/posting-view";
import { projectLedgerBill } from "@/lib/reports/detailed-ledger-source";

const TAIL = "System Bill: AE-001-0010 | Manual Bill: AE-001-0010 | Party: Dubai Purchase and Sales Account | Country: United Arab Emirates | Branch: Dubai City Branch | Payment Currency: AED | Exchange Rate: 3.675 | Paid Amount: 36750";
const HEAD = "Purchase Bill: AE-001-0010 | Goods: Peanut In Shell | Qty: 4,400 BAGS | Gross WT: 220,000 KG | Net WT: 220,000 KG | Purchase Price: 275,000 USD";
const pay = (way: string, over = {}) => postingView({ sourceModule: "purchase", sourceType: "purchase_advance_payment", entryCategory: "bank", journalNo: "BNK-00000008", referenceNo: "TT-0010-A2", narration: `${HEAD} | ${way} | ${TAIL}`, ...over });
const AED = { currency: "AED", amount: 36750, usdAmount: 10000, usdRate: 3.675, canSeeUsd: true };

describe("how a posted entry reads in the ledger and the General Roznamcha", () => {
  it("TT payment: bank and TT number stand in their columns, details say only the advance in dollars and its rate", () => {
    const v = pay("Bank: Mashreq Bank | Transfer Type: Bank | No: TT-0010-A2 | Date: 2026-12-25 | Notes: something long");
    expect(v).toMatchObject({ book: "BK/R", bookNo: "BNK-00000008", kind: "payment", way: "tt", bank: "Mashreq Bank", number: "TT-0010-A2", billNo: "AE-001-0010", stage: "advance" });
    expect(postingTypeLabel(v, "en")).toBe("Bank TT");
    expect(postingDetailLines(v, AED, "en")).toEqual(["Purchase Booking AE-001-0010", "Advance payment: 10,000.00 USD · Rate 3.6750"]);
  });
  it("a role without USD sees the account's own currency", () => {
    expect(postingDetailLines(pay("Bank: Mashreq Bank | No: 1"), { ...AED, canSeeUsd: false }, "en")[1]).toBe("Advance payment: 36,750.00 AED");
  });
  it("cheque and cash", () => {
    expect(pay("Bank: bank | Transfer Type: Cheque | No: 1213 | Date: 2026-12-25", { referenceNo: "12" })).toMatchObject({ way: "cheque", bank: null, number: "1213" });
    expect(pay("Cash | Receiver: X", { entryCategory: "cash", journalNo: "BUS-00000353", referenceNo: "CASH-0010-A1" })).toMatchObject({ book: "B/R", way: "cash", bank: null, number: "CASH-0010-A1" });
    expect(pay("Bank: Islamic Bank | Transfer Type: Bank | No: TRF-0009-A2")).toMatchObject({ way: "bank", bank: "Islamic Bank" });
  });
  it("a booking shows goods, quantity, weights and the total in the purchase currency; the bill wins over the saved text", () => {
    const bill = projectLedgerBill("purchase_orders", { purchase_order_no: "AE-001-0009", currency_code: "USD", total_goods_original: "1164000.0000",
      form_data: { form: { goodsName: "", qtyNo: 0 }, totals: { totalQty: 4800, totalGross: 240000, totalNet: 240000 }, goodsEntries: [{ goodsName: "Walnut Kernel", qtyName: "BAGS" }] } });
    const v = postingView({ sourceModule: "purchase", sourceType: "purchase_booking_transfer", entryCategory: "business", journalNo: "BUS-00000103", referenceNo: "AE-001-0009 / AE-001-0009",
      narration: "Purchase Bill: AE-001-0009 | Goods: Purchase Goods | Qty: 0 BAGS | Gross WT: 240000 KG | Net WT: 240000 KG | Purchase Price: 1164000 USD", bill });
    expect(v).toMatchObject({ book: "B/R", bookNo: "BUS-00000103", number: "AE-001-0009", billKind: "purchase_booking" });
    expect(postingDetailLines(v, { currency: "AED", amount: 4277700, canSeeUsd: true }, "en")).toEqual(["Walnut Kernel, 4,800 bags".replace("bags", v.unit!), "Gross 240,000 KG, Net 240,000 KG", "Total 1,164,000.00 USD"]);
    expect(postingDetailLines(v, { currency: "AED", amount: 4277700, canSeeUsd: false }, "en")).toHaveLength(2);
  });
  it("sales booking without the bill reads its saved text; a sale settled in the books is a bill, not a payment", () => {
    const narration = "Sales Bill: DUBAI-00000006 | Goods: Black Matpe | Qty: 580 BAGS | Gross WT: 29,145 KG | Net WT: 29,000 KG | Sales Price: 29,000 USD | Transfer Currency: AED | Exchange Rate: 1 | Amount: 106575";
    const v = postingView({ sourceModule: "sales", sourceType: "sales_transfer_to_payment", entryCategory: "business", journalNo: "SO-20261224-a9416d", referenceNo: "SO-00000006 / DUBAI-00000006", narration });
    expect(v).toMatchObject({ kind: "bill", bookNo: null, number: "SO-00000006", goods: "Black Matpe", quantity: 580, unit: "BAGS", total: 29000, totalCurrency: "USD" });
    expect(postingView({ sourceModule: "sales", sourceType: "sales_payment", entryCategory: "business", referenceNo: "SO-00000005 / DUBAI-00000005", narration }).kind).toBe("bill");
  });
  it("sales receipts, both saved shapes", () => {
    expect(postingView({ sourceModule: "sales", sourceType: "sales_payment", entryCategory: "bank", referenceNo: "DGT-SO24-R2", narration: "Sales Bill: SO-00000024 | Bank: Bank Islami | Transfer Type: bank | No: DGT-SO24-R2 | System Bill: SO-00000024 | Receipt Amount: 739.2" }))
      .toMatchObject({ kind: "payment", stage: "receipt", billNo: "SO-00000024", bank: "Bank Islami", way: "bank" });
    expect(postingView({ sourceModule: "sales", sourceType: "sales_payment", referenceNo: "DGT-SO7-R1", narration: "Daily Payment (ADVANCE via BANK_TRANSFER): S#SO-00000007 | Ref: DGT-SO7-R1 | TT Ref: DGT-SO7-R1 | Paid: 793320.00 AED" }))
      .toMatchObject({ kind: "payment", billNo: "SO-00000007", number: "DGT-SO7-R1" });
  });
  it("local purchase and other entries", () => {
    expect(postingView({ sourceModule: "local_purchase", sourceType: "local_purchase_transfer", entryCategory: "business", referenceNo: "LP-JRN-00000010", narration: "Local Purchase: Walnut Kernel - Local Vendor | AED 54,150.00 [Credit]" }))
      .toMatchObject({ kind: "bill", billKind: "local_purchase", number: "LP-JRN-00000010", goods: "Walnut Kernel" });
    const other = postingView({ sourceModule: "cash_entry", sourceType: "Cash Book No.", entryCategory: "cash", narration: "free text" });
    expect(other).toMatchObject({ kind: "other", book: "C/R" });
    expect(postingDetailLines(other, AED, "en")).toEqual([]);
  });
  it.each(["ur", "ar", "fa", "ps"])("%s: no English words left in the details", (lang) => {
    expect(postingDetailLines(pay("Bank: Mashreq Bank | No: TT-1"), AED, lang).join(" ").replace(/AE-001-0010|USD/g, "")).not.toMatch(/[A-Za-z]/);
  });
});
