import { describe, expect, it } from "vitest";
import type { ErpSession } from "@/lib/auth/session";
import { ledgerBillMatches, ledgerBillSource, ledgerSerialVisibility, projectLedgerBill, restrictLedgerBillCurrency } from "@/lib/reports/detailed-ledger-source";

describe("detailed ledger linked source", () => {
  it("uses saved packages instead of the derived numbers/weight ratio", () => {
    expect(projectLedgerBill("local_purchases", {
      journal_serial_no: "JV-LP-JRN-1234", manual_bill_no: "LP-DRAFT", goods_name: "Walnuts",
      numbers: 2152.5, quantity_kgs: 2100, quantity_name: "Cartons",
      total_gross_weight: "21525", net_weight: "21000", purchase_cost: 357000, purchase_currency: "AED",
    })).toEqual({ kind: "local_purchase", number: "LP-JRN-1234", goods: "Walnuts", quantity: 2100,
      unit: "Cartons", grossKg: 21525, netKg: 21000, purchaseCurrency: "AED", purchaseAmount: 357000 });
  });

  it("does not show all packages as cartons when packing units differ", () => {
    const bill = projectLedgerBill("local_purchases", { quantity_kgs: 100, quantity_name: "Cartons",
      line_items: [{ quantityName: "Cartons" }, { quantityName: "Bags" }] });
    expect(bill.quantity).toBe(100);
    expect(bill.unit).toBeNull();
  });

  it("recognizes genuine purchase bookings, local sales, and sales bookings", () => {
    expect(ledgerBillSource({ entry_category: "business", source_module: "purchase", source_transaction_type: "purchase_booking_transfer" })).toBe("purchase_orders");
    expect(ledgerBillSource({ entry_category: "business", source_module: "purchase", source_transaction_type: "purchase_advance_payment" })).toBeNull();
    expect(projectLedgerBill("purchase_orders", { purchase_order_no: "PB-12", form_data: { totals: { totalQty: 8 } } })).toMatchObject({ number: "PB-12", quantity: 8 });
    expect(projectLedgerBill("sales_orders", { form_data: { form: { saleSource: "local" } } }).kind).toBe("local_sales");
    expect(projectLedgerBill("sales_orders", { form_data: { form: { saleSource: "booking" } } }).kind).toBe("sales_booking");
  });

  it("requires the explicit original ID and matching country, main and city", () => {
    const entry = { source_transaction_id: "D", country_id: "A", country_branch_id: "B", city_branch_id: "C" };
    expect(ledgerBillMatches(entry, { ...entry, id: "D" })).toBe(true);
    for (const key of ["id", "country_id", "country_branch_id", "city_branch_id"]) {
      expect(ledgerBillMatches(entry, { ...entry, id: "D", [key]: "other" })).toBe(false);
    }
    expect(ledgerBillMatches(entry, undefined)).toBe(false);
  });

  it("does not expose separate foreign-currency purchase totals to restricted roles", () => {
    const bill = projectLedgerBill("local_purchases", { purchase_currency: "USD", purchase_cost: 13, net_weight: 1 });
    expect(restrictLedgerBillCurrency(bill, "AED", false)).toMatchObject({ purchaseCurrency: null, purchaseAmount: null, netKg: 1 });
    expect(restrictLedgerBillCurrency(bill, "USD", false)).toBe(bill);
    expect(restrictLedgerBillCurrency(bill, "AED", true)).toBe(bill);
  });

  it("does not send global/country serials for branch, wrong country, or shipping-only assignments", () => {
    const session = (role: string, countryId: string, operationalDomain = "business", isSuperAdmin = false) =>
      ({ isSuperAdmin, assignments: [{ role, countryId, operationalDomain }] }) as Pick<ErpSession, "isSuperAdmin" | "assignments">;
    expect(ledgerSerialVisibility(session("super_admin", "any", "both", true), "A")).toEqual({ global: true, country: true });
    expect(ledgerSerialVisibility(session("country_admin", "A"), "A")).toEqual({ global: false, country: true });
    expect(ledgerSerialVisibility(session("country_admin", "B"), "A")).toEqual({ global: false, country: false });
    expect(ledgerSerialVisibility(session("main_branch_admin", "A"), "A")).toEqual({ global: false, country: false });
    expect(ledgerSerialVisibility(session("country_admin", "A", "shipping"), "A")).toEqual({ global: false, country: false });
  });
});
