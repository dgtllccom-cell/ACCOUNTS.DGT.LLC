import { expect, it } from "vitest";
import { accountInBookingScope, isCustomerAccount } from "@/lib/sales/ledger-scope";

const booking = { countryId: "ae", countryBranchId: "ae-main", cityBranchId: "deira" };

it("offers only accounts the transfer route would accept", () => {
  expect(accountInBookingScope({ ...booking }, booking)).toBe(true);
  // shared at a wider level
  expect(accountInBookingScope({ countryId: "ae", countryBranchId: null, cityBranchId: null }, booking)).toBe(true);
  // another city branch, even in the same city / country
  expect(accountInBookingScope({ ...booking, cityBranchId: "demo-dubai" }, booking)).toBe(false);
  expect(accountInBookingScope({ countryId: "pk" }, booking)).toBe(false);
  expect(accountInBookingScope({ ...booking, operationalDomain: "shipping" }, booking)).toBe(false);
  expect(accountInBookingScope({ ...booking, operationalDomain: "both" }, booking)).toBe(true);
  expect(accountInBookingScope(null, booking)).toBe(false);
});

it("offers only customer accounts in the Local / International Sales Customer picker", () => {
  expect(isCustomerAccount({ category: "C", kind: "asset" })).toBe(true);
  expect(isCustomerAccount({ category: "S", kind: "asset" })).toBe(true);
  expect(isCustomerAccount({ category: "P/S", kind: "income" })).toBe(true);
  expect(isCustomerAccount({ category: "Customer", kind: "asset" })).toBe(true);
  expect(isCustomerAccount({ category: null, customerId: "c1", kind: "asset" })).toBe(true);
  expect(isCustomerAccount({ category: null, customerId: "c1", kind: "liability" })).toBe(true);
  // supplier-only, cash/bank/clearing, expense and capital accounts are not customers
  expect(isCustomerAccount({ category: "P", kind: "asset" })).toBe(false);
  expect(isCustomerAccount({ category: "B/C", kind: "asset" })).toBe(false);
  expect(isCustomerAccount({ category: null, kind: "asset" })).toBe(false);
  expect(isCustomerAccount({ category: null, customerId: "c1", kind: "expense" })).toBe(false);
  expect(isCustomerAccount(null)).toBe(false);
});
