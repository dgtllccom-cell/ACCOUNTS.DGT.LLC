import { describe, expect, it } from "vitest";
import { orderLedgerList, type AccountLedger } from "@/lib/reports/ledger-list";

const acc = (code: string, debit: number, credit: number, balance: number): AccountLedger => ({
  value: code, code, manualNo: "", name: code, type: "", branch: "", country: "", currency: "AED", creditNormal: false,
  first: debit || credit ? "2027-01-01" : "", last: debit || credit ? "2027-01-01" : "", debit, credit, balance,
});

describe("ledger list order (owner rule 1-Jan-2027)", () => {
  it("balances first, settled accounts below, accounts without entries left out", () => {
    const r = orderLedgerList([acc("EMPTY", 0, 0, 0), acc("SETTLED", 100, 100, 0), acc("DR", 265000, 0, 265000), acc("CR", 0, 530000, 265000)]);
    expect(r.rows.map((a) => a.code)).toEqual(["DR", "CR", "SETTLED"]);
    expect(r.hidden).toBe(1);
  });
});
