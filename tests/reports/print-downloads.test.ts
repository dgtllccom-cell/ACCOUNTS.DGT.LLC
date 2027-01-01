import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { numberOf, type Block } from "@/lib/reports/document-blocks";
import { excelOf, shares } from "@/lib/reports/document-excel";
import { wordOf } from "@/lib/reports/document-word";
import { documentQrSlot, fillDocumentQr, hasDocumentQr, publicPaper } from "@/lib/reports/document-link";
import { actualPayments, inOrder, paymentAccounts, settleBill } from "@/lib/purchases/full-bill";
import { isSalesTransferEntry, purchaseNoOf, salesBillFacts } from "@/lib/sales/bill-facts";

const text = (t: string, more = {}) => ({ kind: "text" as const, align: "start" as const, runs: [{ text: t, size: 9 }], ...more });
const cell = (t: string, more = {}) => ({ blocks: [text(t)], span: 1, rows: 1, width: 80, border: true, ...more });
const table: Block = { kind: "table", border: true, headRows: 1, widths: [80, 80, 80], rows: [[cell("Goods", { head: true }), cell("Amount", { head: true })], [cell("بادام"), cell("1,250.50 AED"), cell("LP-JRN-00000001")]] };

describe("Excel and Word from a printed page", () => {
  it("reads money as a number and leaves codes alone", () => {
    expect(numberOf("1,250.50 AED")).toEqual({ value: 1250.5, format: '#,##0.00 "AED"' });
    expect(numberOf("489,510.00 Cr")?.value).toBe(489510);
    for (const code of ["080232", "LP-JRN-00000001", "+971500000001", "123456789012", "12%"]) expect(numberOf(code)).toBeNull();
  });
  it("shares columns so that every cell gets one", () => { expect(shares([10, 500, 10], 6).every((n) => n >= 1)).toBe(true); expect(shares([1, 1, 1], 7).reduce((a, b) => a + b)).toBe(7); });
  it("makes a workbook with real numbers, right to left", async () => {
    const ExcelJS = (await import("exceljs")).default, book = new ExcelJS.Workbook();
    await book.xlsx.load((await excelOf([text("بل"), table], { title: "بل / 7", rtl: true, landscape: false })) as never);
    const sheet = book.worksheets[0], all: unknown[] = []; sheet.eachRow((r) => r.eachCell((c) => all.push(c.value)));
    expect(all).toContain(1250.5); expect(all).toContain("LP-JRN-00000001"); expect(sheet.views[0].rightToLeft).toBe(true);
  });
  it("makes a Word file whose repeated heading and direction are set, with escaped text", () => {
    const raw = new TextDecoder().decode(wordOf([text("A & B <x>"), table], { title: "t", rtl: true, landscape: false }));
    expect(raw.startsWith("PK")).toBe(true); expect(raw).toContain("A &amp; B &lt;x&gt;"); expect(raw).toContain("<w:tblHeader/>"); expect(raw).toContain("<w:bidiVisual/>");
  });
});

describe("the code on a paper", () => {
  const url = "https://api.dgt.llc/i/" + "a".repeat(32);
  it("is empty until the paper is saved, then holds its link, and can be filled again", () => {
    const html = `<html><head></head><body>${documentQrSlot(76)}</body></html>`;
    expect(hasDocumentQr(html)).toBe(true); expect(html).not.toContain("<rect");
    const once = fillDocumentQr(html, url); expect(once).toContain(`QR code ${url}`); expect(fillDocumentQr(once, url)).toBe(once);
  });
  it("opens on a phone without anything that can run", () => {
    const page = publicPaper(`<html><head><script>x()</script></head><body>${documentQrSlot(76)}<script>window.print()</script></body></html>`, url);
    expect(page).not.toContain("<script"); expect(page).toContain("viewport"); expect(page).toContain(url);
  });
});

describe("payments of a bill", () => {
  const order = { form_data: { workflow: { transferPostedPaymentId: "p0" } }, whole: { customer_ledger_id: "cust", super_admin_serial_number: "SA-9" } };
  const pay = (id: string, amount: number, h: number) => ({ id, kind: "advance", payment_kind: "advance", amount, currency_code: "AED", status: "posted", entry_date: "2026-12-27", created_at: `2026-12-27T0${h}:00:00Z` });
  it("never counts the transfer to the ledger as money received", () => {
    expect(isSalesTransferEntry(order, pay("p0", 1000, 1))).toBe(true);
    expect(isSalesTransferEntry(order, pay("p1", 300, 2))).toBe(false);
    expect(isSalesTransferEntry({ whole: order.whole }, { ...pay("p5", 1000, 1), voucher_lines: [{ ledger_id: "cust", debit: 1000 }, { ledger_id: "sales", credit: 1000 }] })).toBe(true);
    expect(isSalesTransferEntry({ whole: order.whole }, { ...pay("p6", 300, 1), voucher_lines: [{ ledger_id: "bank", debit: 300 }, { ledger_id: "cust", credit: 300 }] })).toBe(false);
    const rows = [pay("p2", 700, 3), pay("p1", 300, 2), pay("p0", 1000, 1)].map((p) => ({ ...p, kind: isSalesTransferEntry(order, p) ? "booking" : p.kind }));
    const s = settleBill(inOrder(actualPayments(rows)), { currency: "AED", finalCurrency: "AED", total: 1000, final: 1000 });
    expect(s.paidFC).toBe(1000); expect(s.rows.map((r) => r.balance)).toEqual([700, 0]);
  });
  it("shows the newest receipt: saving it overwrites the bill's last journal, which must not turn it into the transfer", () => {
    // SO-00000001, 1 Jan 2027: 48,175 received by cheque was posted but its row and the invoice said "no payment"
    const workflow = { lastPaymentId: "r1", lastRoznamchaEntryId: "j1", sourceTransactionType: "sales_payment" };
    const bill = { form_data: { workflow, lastPaymentTrace: { paymentId: "r1", roznamchaEntryId: "j1" }, transferTrace: { paymentId: "t0", roznamchaEntryId: "j0", debitLedgerId: "cust" } }, whole: { customer_ledger_id: null } };
    const receipt = { ...pay("r1", 48175, 2), payment_kind: "credit", roznamcha_entry_id: "j1", voucher_lines: [{ ledger_id: "bank", debit: 48175 }, { ledger_id: "cust", credit: 48175 }] };
    const transfer = { ...pay("t0", 367517.5, 1), payment_kind: "booking", roznamcha_entry_id: "j0", roznamcha_entries: { super_admin_serial_number: "SA-19" } };
    expect(isSalesTransferEntry(bill, receipt)).toBe(false);
    // the same for a user who may not see the accounts of the voucher
    expect(isSalesTransferEntry(bill, { ...receipt, voucher_lines: null })).toBe(false);
    expect(isSalesTransferEntry(bill, transfer)).toBe(true);
    expect(salesBillFacts(bill, [receipt, transfer], []).posting?.superAdminSerial).toBe("SA-19");
    // an old bill without a transfer mark: its last journal is the transfer until a receipt is saved
    const old = { ...pay("t9", 1000, 1), roznamcha_entry_id: "j9" };
    expect(isSalesTransferEntry({ form_data: { workflow: { lastRoznamchaEntryId: "j9" } } }, old)).toBe(true);
    expect(isSalesTransferEntry({ form_data: { workflow: { ...workflow, lastRoznamchaEntryId: "j9" } } }, old)).toBe(false);
  });
  it("finds both accounts whichever way the list names them", () => {
    expect(paymentAccounts({ debit_account: { name: "Bank", code: "1" }, credit_ledger_name: "Buyer", credit_ledger_code: "2" })).toEqual({ debit: { name: "Bank", code: "1" }, credit: { name: "Buyer", code: "2" } });
    expect(paymentAccounts({}).debit).toBeNull();
  });
  it("gives goods saved under a purchase number their real name", () => {
    expect(purchaseNoOf("PO AE-001-0015")).toBe("AE-001-0015"); expect(purchaseNoOf("Polished Rice")).toBeNull();
    const f = salesBillFacts(order, [], [{ purchase_order_no: "AE-001-0015", form_data: { goodsEntries: [{ goodsName: "CASHEW KERNEL", origin: "India" }] } }]);
    expect(f.goods[0]).toMatchObject({ was: "PO AE-001-0015", name: "CASHEW KERNEL" }); expect(f.serials.superAdmin).toBe("SA-9");
  });
});

/** Owner rule 28-Dec-2026: every print goes through the shared window (print, PDF, Excel, Word). Papers of another size keep their own printer. */
it("no page sends a document straight to the printer", () => {
  const allowed = new Set(["components/ui/pdf-preview-modal.tsx", "components/layout/erp-page-actions.tsx", "lib/reports/print-dom-fragment.ts", "app/dashboard/stock/warehouse-register/view/warehouse-entry-view.tsx",
    "features/office-studio/components/print-preview.tsx", "features/stock/components/warehouse-goods-in-receipt.tsx", "lib/reports/open-user-a4-report-window.ts", "lib/reports/open-sales-a4-report-window.ts",
    "features/clearing-agent/components/transit-entry-management.tsx", "features/clearing-agent/components/clearing-band.tsx", "features/sales/components/sales-transfer-erp-report-view.tsx", "features/messages/components/email-management.tsx", "features/shipping/components/tracking-paper.tsx"]);
  // these write a whole page of their own (the print command stands inside its text) and open it in the shared window
  for (const f of ["features/journal/components/purchase-order-payment-journal.tsx", "lib/reports/open-outstanding-recovery-print-report.ts", "lib/reports/universal-print-engine.ts"]) allowed.add(f);
  const found = execFileSync("git", ["grep", "-nE", "window\\.print\\(\\)|\\b(popup|w|win|printWindow|reportWindow|roll|contentWindow\\??)\\.print\\(\\)", "--", "app/**/*.tsx", "components/**/*.tsx", "features/**/*.tsx", "features/**/*.jsx", "lib/**/*.ts"], { encoding: "utf8" }).split("\n").filter(Boolean)
    .filter((l) => !/onclick="window\.print|<script|addEventListener|setTimeout\(\(\)\s*=>\s*window\.print|^\S+:\d+:\s*(\/\/|\*|\/\*)|evidenceRef/.test(l)).map((l) => l.split(":")[0]);
  expect([...new Set(found)].filter((f) => !allowed.has(f) && !/^app\/api\//.test(f))).toEqual([]);
});
