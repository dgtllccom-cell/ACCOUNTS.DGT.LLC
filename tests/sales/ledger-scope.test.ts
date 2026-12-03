import { expect, it } from "vitest";
import { accountInBookingScope } from "@/lib/sales/ledger-scope";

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
