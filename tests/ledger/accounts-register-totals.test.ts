import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The ledger list showed DR / CR / Balance 0.00 for every account: the register read journal lines only by
// the account id, but a line usually carries just its ledger_id. These checks keep the fix in place.
const route = readFileSync("app/api/erp/accounting/reports/accounts/general/route.ts", "utf8");

describe("accounts register totals", () => {
  it("reads posting and roznamcha lines by the linked ledger ids too", () => {
    expect(route).toContain("const lineOwnerIds = [...new Set([...accountIds,");
    expect(route.match(/fetchInChunks\(lineOwnerIds, 150/g)?.length).toBe(2);
  });

  it("counts only live vouchers and leaves out cancelled/reversal pairs, like the statement", () => {
    expect(route).toContain('.from("roznamcha_entries").select("id, voucher_no, entry_date, status, created_at").is("deleted_at", null)');
    expect(route).toContain("matchedReversalPairEntryIds(supabase)");
    expect(route).toContain("!reversedPairIds.has(line.roznamcha_entry_id)");
  });

  it("works the balance out from the lines, not the stored column", () => {
    expect(route).toContain("toNumber(account.opening_balance) + debitTotal - creditTotal");
  });

  it("opens the statement from the account name as well as the number", () => {
    const list = readFileSync("components/ledger/statement-screen.tsx", "utf8");
    expect(list).toContain("[{ t: r.name, bold: true, open: true }]");
  });
});
