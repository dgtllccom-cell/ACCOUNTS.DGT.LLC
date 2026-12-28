// @vitest-environment node
/** Every API / page that lists accounts, ledgers or Roznamcha entries must apply the one Investment rule (issue #753). */
import fs from "node:fs";
import { describe, expect, it } from "vitest";

const GUARDED = [
  "app/api/erp/accounting/accounts/route.ts", "app/api/erp/accounting/accounts/[id]/route.ts", "app/api/erp/accounting/ledgers/route.ts",
  "app/api/erp/accounting/account-profile/route.ts", "app/api/erp/accounting/reports/accounts/general/route.ts", "app/api/erp/accounting/reports/ledger/balances/route.ts",
  "app/api/erp/accounting/reports/ledger/general/route.ts", "app/api/erp/accounting/reports/ledger/outstanding/route.ts", "app/api/erp/ledgers/route.ts",
  "app/api/erp/roznamcha/route.ts", "app/api/erp/roznamcha/[id]/route.ts", "app/api/erp/roznamcha/export/route.ts", "app/api/erp/roznamcha/reports/route.ts",
  "app/api/erp/roznamcha/summary-overview/route.ts", "app/api/erp/roznamcha/posting.ts", "app/api/erp/reports/general/route.ts", "app/api/erp/reports/scoped/route.ts",
  "app/api/erp/reports/super-admin/route.ts", "app/api/erp/data/table/route.ts", "app/api/erp/goods-transfers/ledger-options/route.ts", "app/api/erp/sales/account-profile/route.ts",
  "app/api/erp/purchases/local-purchase/account-profile/route.ts", "app/api/erp/purchases/local-purchase/[id]/payment-accounts/route.ts", "app/api/erp/shipping/bl-records/route.ts",
  "app/api/branch-management/network-view/route.ts", "lib/dashboard/branch-data.ts", "app/dashboard/city/shipping-line/page.tsx", "app/dashboard/country/page.tsx",
  "app/dashboard/reports/branch-reports/page.tsx", "lib/services/ledger-report-service.ts", "lib/services/journal-report-service.ts", "lib/services/customer-statement-service.ts",
  "lib/services/shipping-account-access-service.ts", "lib/search/global-search-service.ts", "lib/ai/erp-assistant.ts", "lib/reports/center-register.ts", "lib/reports/center-record.ts"
];

describe("Investment visibility on every reader", () => {
  it.each(GUARDED)("%s applies the shared rule", (file) => {
    const src = fs.readFileSync(file, "utf8");
    const names = /import \{ ([^}]+) \} from "@\/lib\/investment\/access"/.exec(src)?.[1].split(",").map((n) => n.trim()) ?? [];
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) expect(src.split(name).length - 1, `${name} is imported and used`).toBeGreaterThan(1);
  });
  it("never offers Investment accounts in the generic cross-branch lookup", () => {
    expect(fs.readFileSync("app/api/erp/accounts/cross-branch-lookup/route.ts", "utf8")).toContain("not public.is_investment_account(ea.id)");
  });
});
