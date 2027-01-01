import { expect, it } from "vitest";
import { accountInBookingScope, isCustomerAccount, isLocalSalesDebitAccount, canRepairMissingLocalSalesScope, canFillMissingCityBranch } from "@/lib/sales/ledger-scope";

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

it("allows a warehouse debit only for a Local Sales warehouse transfer within the seller’s Business scope", () => {
  const warehouse = { ...booking, category: "WH", kind: "asset", operationalDomain: "business" };
  expect(isCustomerAccount(warehouse)).toBe(false);
  expect(isLocalSalesDebitAccount(warehouse, "warehouse_transfer", booking)).toBe(true);
  expect(isLocalSalesDebitAccount({ ...warehouse, category: "Warehouse" }, "warehouse_transfer", booking)).toBe(true);
  expect(isLocalSalesDebitAccount(warehouse, "direct", booking)).toBe(false);
  expect(isLocalSalesDebitAccount({ ...warehouse, operationalDomain: "shipping" }, "warehouse_transfer", booking)).toBe(false);
  expect(isLocalSalesDebitAccount({ ...warehouse, cityBranchId: "other" }, "warehouse_transfer", booking)).toBe(false);
  expect(isLocalSalesDebitAccount({ ...warehouse, countryId: "pk" }, "warehouse_transfer", booking)).toBe(false);
  expect(isLocalSalesDebitAccount({ ...warehouse, category: "CAP" }, "warehouse_transfer", booking)).toBe(false);
  expect(isLocalSalesDebitAccount({ category: "C", kind: "asset" }, "direct", booking)).toBe(true);
});

it("repairs only an unassigned, unpaid Local Sales draft for Super Admin", () => {
  const draft = { sales_status: "draft", form_data: { form: { saleSource: "local" } } };
  expect(canRepairMissingLocalSalesScope(true, draft)).toBe(true);
  expect(canRepairMissingLocalSalesScope(false, draft)).toBe(false);
  expect(canRepairMissingLocalSalesScope(true, { ...draft, city_branch_id: "existing" })).toBe(false);
  expect(canRepairMissingLocalSalesScope(true, { ...draft, country_id: "existing" })).toBe(false);
  expect(canRepairMissingLocalSalesScope(true, { ...draft, paid_amount: 1 })).toBe(false);
  expect(canRepairMissingLocalSalesScope(true, { ...draft, ledger_posting_status: "posted" })).toBe(false);
  expect(canRepairMissingLocalSalesScope(true, { ...draft, sales_status: "confirmed" })).toBe(false);
  expect(canRepairMissingLocalSalesScope(true, { ...draft, form_data: { form: { saleSource: "export" } } })).toBe(false);
  expect(canRepairMissingLocalSalesScope(true, { ...draft, form_data: { ...draft.form_data, workflow: { transferClaimAt: "in-progress" } } })).toBe(false);
});

it("fills a missing city branch once, never moving an assigned one", () => {
  const draft = { sales_status: "draft", country_id: "ae", country_branch_id: "ae-b", city_branch_id: null, form_data: { form: { saleSource: "stock" } } };
  expect(canFillMissingCityBranch(draft, { countryId: "ae", countryBranchId: "ae-b", cityBranchId: "dxb" })).toBe(true);
  expect(canFillMissingCityBranch({ ...draft, city_branch_id: "x" }, { cityBranchId: "dxb" })).toBe(false);
  expect(canFillMissingCityBranch(draft, { countryBranchId: "other", cityBranchId: "dxb" })).toBe(false);
  expect(canFillMissingCityBranch(draft, { cityBranchId: null })).toBe(false);
  expect(canFillMissingCityBranch({ ...draft, paid_amount: 1 }, { cityBranchId: "dxb" })).toBe(false);
});

it("a Business clearing agent can also be sold to, on the one account his clearing bills use", () => {
  const agent = { category: "AG", kind: "asset", customerId: null, countryId: "ae", countryBranchId: "ae-b", cityBranchId: "dxb", operationalDomain: "business" };
  const booking = { countryId: "ae", countryBranchId: "ae-b", cityBranchId: "dxb" };
  expect(isCustomerAccount(agent)).toBe(true);
  expect(isLocalSalesDebitAccount(agent, "direct", booking)).toBe(true);
  expect(accountInBookingScope(agent, booking)).toBe(true);
  // a Shipping Line agent account stays out of Business sales
  expect(isLocalSalesDebitAccount({ ...agent, operationalDomain: "shipping" }, "direct", booking)).toBe(false);
  expect(accountInBookingScope({ ...agent, operationalDomain: "shipping" }, booking)).toBe(false);
});
