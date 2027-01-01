// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LocalPaymentRegister } from "@/features/journal/components/local-payment-register";
import { localPaymentRow, localPurchaseDueDate, localPurchaseGoods } from "@/lib/journal/local-payment-row";
import { calculatePaymentDueTracking } from "@/lib/services/payment-due-tracking";

vi.mock("@/lib/i18n/use-active-language", () => ({ useActiveLanguage: () => "en" }));
beforeEach(() => { vi.stubGlobal("React", React); vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("no network")))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const sale = { id: "s1", sales_order_no: "SO-1", order_type: "local_sales", currency_code: "AED", order_total: 1000, paid_amount: 700, remaining_amount: 300, created_at: "2026-12-31T00:00:00Z",
  form_data: { form: { customerAccountName: "Sample Customer", customerAccountNo: "C-9", salesAccountName: "Our Sales", salesAccountNo: "PS-1", paymentCondition: "credit", creditDays: 30, creditToDate: "2027-01-30", deliveryType: "warehouse_transfer", deliverTo: "customer_wh", deliveryDate: "2026-12-31" },
    goodsEntries: [{ goodsName: "Walnut", qtyNo: 2100, qtyName: "CARTONS", grossWeight: 21525, netWeight: 21000, stockLotNo: "LOT-1@Purchase location" }] } };
const purchase = { id: "p1", order_type: "local_purchase", purchase_order_no: "LP-1", currency_code: "AED", order_total: 920000, remaining_due: 920000, sales_account_no: "EX-4", sales_account_name: "Sample Supplier", purchase_account_no: "PS-1", purchase_account_name: "Our Purchase", country_name: "United Arab Emirates",
  origin_country_name: "China", loading_date: "2026-12-31", payment_mode: "Credit (Due: 2026-12-08)", form_data: { form: { paymentType: "Credit", dueDate: "2026-12-08" } },
  line_items: [{ goodsName: "Walnut", brand: "DGT", size: "34-36", hsCode: "080232", origin: "China", quantityCount: 2000, quantityName: "Boxes", totalGrossWeight: 20500, netWeight: 20000, finalCost: 920000, purchaseRate: 46 }] };
const posted = new Map<string, any>([["local:s1", { id: "s1", source: "local", area: "sales", billNo: "SO-1", currency: "AED", originalCurrency: "AED", originalTotal: 1000, total: 1000, paid: 700, due: 300, issues: [], vouchers: [], posted: true,
  payments: [{ id: "b", date: "2027-01-02", postedAt: "2027-01-02T10:00:00Z", kind: "credit", voucherNo: "V-2", local: 200, appliedLocal: 200 }, { id: "a", date: "2027-01-01", postedAt: "2027-01-01T10:00:00Z", kind: "credit", voucherNo: "V-1", local: 500, appliedLocal: 500 }] }]]);
const list = (side: "purchase" | "sales", row: any) => render(<LocalPaymentRegister side={side} rows={[row]} lang="en" level="super" mode="credit" postedByKey={posted} branchOf={() => ({ code: "DXB" })} onOpen={vi.fn()} onPay={() => vi.fn()} actions={() => null} />);

it("a local sale shows its real customer, where the goods go, the end of the credit and every receipt with the balance after it", () => {
  list("sales", sale);
  const text = screen.getByTestId("local-payment-row").textContent || "";
  for (const x of ["S#SO-1", "Sample Customer", "C-9", "Our Sales", "2,100", "21,525", "21,000", "1,000.00", "700.00", "300.00", "Warehouse transfer", "LOT-1", "Customer warehouse", "Credit · 30 days", "30/01/2027", "Partly paid"]) expect(text).toContain(x);
  const entries = [...screen.getByTestId("local-payment-entries").querySelectorAll(":scope > tbody > tr")].map((x) => x.textContent || "");
  expect(entries).toHaveLength(2);
  expect(entries[0]).toContain("V-1"); expect(entries[0]).toContain("500.00");
  expect(entries[1]).toContain("V-2"); expect(entries[1]).toContain("300.00");
});

it("a local purchase shows the quantity and weights saved on its lines and the supplier by name", () => {
  list("purchase", purchase);
  const text = screen.getByTestId("local-payment-row").textContent || "";
  for (const x of ["LP-1", "Sample Supplier", "EX-4", "34-36 · DGT", "HS 080232 · China", "2,000", "20,500", "20,000", "920,000.00", "08/12/2026", "Not paid yet"]) expect(text).toContain(x);
  expect(screen.queryByTestId("local-payment-entries")).toBeNull();
});

it("the goods lines of a local purchase always add up to its bill", () => {
  const lines = localPurchaseGoods({ line_items: [{ finalCost: 100 }, { finalCost: 300 }] }, 420);
  expect(lines.map((x) => x.totalAmount)).toEqual([105, 315]);
  expect(localPurchaseGoods({ goods_name: "Walnut", numbers: 5 }, 50)[0]).toMatchObject({ goodsName: "Walnut", qtyNo: 5, totalAmount: 50 });
  expect(localPurchaseDueDate("Credit (Due: 2026-12-08)")).toBe("2026-12-08");
  expect(localPurchaseDueDate("Credit")).toBe("");
});

it("the last day of the credit counts only on a credit bill", () => {
  expect(calculatePaymentDueTracking({ module: "sales", record: sale, referenceDate: new Date("2027-01-01"), preferredKind: "credit" }).agreedDueDate).toBe("2027-01-30");
  const cash = { ...sale, form_data: { form: { ...sale.form_data.form, paymentCondition: "cash" } } };
  expect(calculatePaymentDueTracking({ module: "sales", record: cash, referenceDate: new Date("2027-01-01") }).agreedDueDate).toBeNull();
  expect(localPaymentRow(sale, "sales", [{ sales_order_id: "s1", container_number: "TRK-7", loading_date: "2027-01-03", received_date: "2027-01-05", details: {} } as any])).toMatchObject({ loading: { how: "loading", detail: "TRK-7", date: "2027-01-03" }, receiving: { date: "2027-01-05" } });
});
