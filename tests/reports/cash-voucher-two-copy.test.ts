import { describe, expect, it } from "vitest";
import { buildCashVoucherHtml, readEntryDetails } from "@/lib/reports/cash-voucher-two-copy";

const co = { name: "DAMAAN GENERAL TRADING L.L.C", address: "Deira, Dubai" };
const base = { voucherNo: "CPV-1", date: "2026-12-25", amount: 50000, currency: "AED", partyName: "GOLDEN RISE" };

describe("cash entry two-copy voucher", () => {
  it("prints a party copy and an office copy on one sheet", () => {
    const html = buildCashVoucherHtml({ ...base, paid: true, kind: "cash", receiverName: "Ali", receiverMobile: "0501" }, co);
    expect(html).toContain("PAYMENT VOUCHER");
    expect(html).toContain("PARTY COPY");
    expect(html).toContain("OFFICE COPY");
    expect(html.match(/grp-watermark-copy/g)?.length).toBeGreaterThanOrEqual(2);
    expect(html).toContain("Ali");
  });
  it("shows receipt wording and bank / cheque rows", () => {
    const bank = buildCashVoucherHtml({ ...base, paid: false, kind: "bank", bankName: "DIB", referenceNo: "TT-9" }, co);
    expect(bank).toContain("RECEIPT VOUCHER");
    expect(bank).toContain("DIB");
    const chq = buildCashVoucherHtml({ ...base, paid: true, kind: "cheque", chequeNo: "000457" }, co);
    expect(chq).toContain("000457");
  });
  it("escapes party text", () => {
    const html = buildCashVoucherHtml({ ...base, paid: true, kind: "cash", partyName: "<script>x</script>" }, co);
    expect(html).not.toContain("<script>x</script>");
  });
  it("reads payment details from the narration", () => {
    const d = readEntryDetails("Paid | Bank Details: Bank: DIB | Transfer: TT | Receipt #: 77 | Date: 01/12/2026");
    expect(d.kind).toBe("bank");
    expect(d.bankName).toBe("DIB");
  });
  it("reads the inline payment-option format and keeps one sheet", () => {
    const d = readEntryDetails("Purchase Bill: AE-001-0012 | Goods: Raisins | Bank: Islamic Bank | Transfer Type: Bank | No: TT-0012-A2 | Date: 2026-12-25 | Country: UAE | Paid Amount: 5");
    expect(d.kind).toBe("bank");
    expect(d.bankName).toBe("Islamic Bank");
    expect(d.referenceNo).toBe("TT-0012-A2");
    expect(d.rest).toBe("Purchase Bill: AE-001-0012 | Goods: Raisins");
    const html = buildCashVoucherHtml({ ...base, paid: true, kind: "bank", ...d }, co);
    expect(html).toContain('data-voucher-portrait="true"');
  });
});
