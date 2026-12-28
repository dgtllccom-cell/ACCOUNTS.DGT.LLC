import { expect, it } from "vitest";
import { RECEIPT_KINDS, renderBillReceipt, type ReceiptInput } from "@/lib/reports/purchase-bill/build-bill-receipt";

const pay = { on: "2026-12-16", serial: "B-11", kind: "Credit", debit: "Supplier", credit: "Cash Dubai", amount: 2747500, final: 35000, balance: 7850000, note: "<script>x</script>" };
const base: ReceiptInput = { lang: "en", kind: "receipt", sale: false, billNo: "AE-7", debit: { code: "D1", name: "Purchase" }, credit: { code: "C1", name: "Supplier" }, currency: "PKR", finalCurrency: "AED", total: 10597500, finalTotal: 135000, paid: 2747500, paidFinal: 35000, left: 7850000, leftFinal: 100000, rate: "÷ 78.5",
  goods: [{ name: "Black Matpe", quantity: 1080, unit: "BAGS", gross: 54270, net: 54000, amount: 10597500, final: 135000 }], payments: [pay], payment: pay, loadings: [{ no: "L1", container: "C-9", on: "2026-12-15", quantity: 540, received: false, receivedOn: null }], branding: null };

it("the four papers carry what their name says and the same figures", () => {
  const html = Object.fromEntries(RECEIPT_KINDS.map((kind) => [kind, renderBillReceipt({ ...base, kind })]));
  for (const k of ["receipt", "summary", "with_bill"]) { expect(html[k]).toContain("2,747,500.00 PKR = 35,000.00 AED"); expect(html[k]).toContain("Cash Dubai"); expect(html[k]).not.toContain("<script>x"); }
  expect(html.receipt).not.toContain("7,850,000.00"); expect(html.summary).toContain("7,850,000.00 PKR"); expect(html.summary).not.toContain("Black Matpe");
  for (const k of ["with_bill", "statement"]) { expect(html[k]).toContain("Black Matpe"); expect(html[k]).toContain("C-9"); expect(html[k]).toContain("100,000.00 AED"); }
  // every payment on the statement names the account it came from; no single payment stands out
  expect(html.statement).toContain("Cash Dubai"); expect(html.statement).not.toContain("2,747,500.00 PKR = 35,000.00 AED");
  expect(html.receipt).toMatch(/DR[\s\S]*Supplier[\s\S]*CR[\s\S]*Cash Dubai/);
  for (const lang of ["ur", "ar", "fa", "ps"] as const) for (const kind of RECEIPT_KINDS) expect(renderBillReceipt({ ...base, lang, kind })).not.toMatch(/fbill\.|btr\.|undefined/);
});
