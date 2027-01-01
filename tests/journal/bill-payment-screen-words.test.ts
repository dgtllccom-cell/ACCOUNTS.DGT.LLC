import { expect, it } from "vitest";
import { originalLoadedQuantity } from "@/lib/purchases/loaded-quantity";
import { billGoodsLine, billPlaces, loadedGoodsLines, withBalances, type BillPaymentRow } from "@/lib/payments/bill-payment-model";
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

it("keeps what was loaded payable after the goods are sold (loaded_quantity is then the stock left)", () => {
  expect(originalLoadedQuantity({ loaded_quantity: "0.0000", report_payload: { loadedQuantity: "2500" } })).toBe(2500);
  expect(originalLoadedQuantity({ loaded_quantity: "1000.0000", report_payload: JSON.stringify({ loadedQuantity: 2500 }) })).toBe(2500);
  expect(originalLoadedQuantity({ loaded_quantity: "0.0000", report_payload: {} })).toBe(0);
});

it("counts the balance of two payments of one day in the order of their serials", () => {
  const rows = withBalances([{ amount: 75000, date: "2026-12-31", serial: "PAYM/DXB/00000002" }, { amount: 23250, date: "2026-12-31", serial: "PAYM/DXB/00000001" }], 116250);
  expect(rows.map((x) => [x.serial.slice(-1), x.balance])).toEqual([["1", 93000], ["2", 18000]]);
});

it("shows the goods of a loading with the brand, size, packing and price of the bill", () => {
  const line = billGoodsLine({ goodsName: "Walnut Kernel", brand: "YUNNAN", size: "Extra Light Halves", origin: "China", qtyNo: 5000, qtyName: "CARTONS", netWeight: 50000, grossWeight: 51250, coursePrice: 4650, priceType: "P/MT", divideType: "D/Ton", divideWeight: 1000, totalAmount: 232500 }, 3.675);
  expect(loadedGoodsLines([line], { quantity: 2500, gross: 25625, net: 25000, value: 116250 }, 3.675)[0]).toMatchObject({ brand: "YUNNAN", size: "Extra Light Halves", origin: "China", qtyName: "CARTONS", price: 4650, divideType: "D/Ton", quantity: 2500, net: 25000, amount: 116250 });
});
