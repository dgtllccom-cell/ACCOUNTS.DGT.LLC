import { expect, it } from "vitest";
import { billPlaces, type BillPaymentRow } from "@/lib/payments/bill-payment-model";
import { currencySignHtml } from "@/lib/payments/currency-sign";
import { cleanPrintSettings, hiddenAtFirst } from "@/lib/reports/bill-payment-prints";
import { remarkParts, shortBranch, shortRoz } from "@/features/journal/components/bill-payment/bill-payment-screen";

const say = (_key: string, english: string) => english;
const row = (part: Partial<BillPaymentRow>) => ({ kind: "advance", amount: 20, narration: "", entry: null, ...part }) as BillPaymentRow;

it("says what the money was for and to whom", () => {
  const cash = { category: "cash", receiverName: "A Person", receiverMobile: "050", files: [], remarks: "note" } as unknown as BillPaymentRow["entry"];
  expect(remarkParts(say, { side: "purchase", total: 100 }, row({ entry: cash }))).toEqual(["Advance payment 20%", "Cash paid to: A Person", "Mobile number: 050", "note"]);
  expect(remarkParts(say, { side: "sales", total: 100 }, row({ kind: "remaining", entry: cash }))).toEqual(["Remaining receipt", "Cash received from: A Person", "Mobile number: 050", "note"]);
  expect(remarkParts(say, { side: "purchase", total: 100 }, row({ kind: "credit", narration: "old words" }))).toEqual(["Credit payment", "old words"]);
});

it("shortens the branch and the Roznamcha number, and signs only dollar and dirham", () => {
  expect(shortBranch("United Arab Emirates Main Branch")).toBe("UAE Main");
  expect(shortBranch("Branch")).toBe("Branch");
  expect(shortRoz("AE-AEDU-00000007")).toBe("00000007");
  expect(currencySignHtml("USD")).toBe("$");
  expect(currencySignHtml("AED")).toContain("<svg");
  expect(currencySignHtml("AFN")).toBe("AFN");
});

it("reads the places a purchase and a sales bill saved under their own names", () => {
  expect(billPlaces({ originCountry: "China", loadingPort: "Port A", loadingDate: "2026-09-10", destCountry: "UAE", destinationPort: "Port B" })).toEqual({ loading: "China · Port A, 10/09/2026", receiving: "UAE · Port B" });
  expect(billPlaces({})).toEqual({ loading: "", receiving: "" });
});

it("leaves out the party's own account first, on each side", () => {
  expect(hiddenAtFirst("purchase")).toContain("dr");
  expect(hiddenAtFirst("sales")).toContain("cr");
  expect(cleanPrintSettings({}, "sales").hideColumns).toEqual(hiddenAtFirst("sales"));
});
