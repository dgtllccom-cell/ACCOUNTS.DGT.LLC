import { describe, expect, it } from "vitest";
import { matchedReversalPairEntryIds, netsToZeroPerLedger } from "@/lib/roznamcha/reversal-pairs";

// Cheque AC001002 (AED 190,000) cancelled on 13-12-2026: original + REV- entry on each account.
const BANK = "ledger-mashreq";
const SUPPLIER = "ledger-haji";
const lines = [
  { roznamcha_entry_id: "o-bank", ledger_id: BANK, debit: 0, credit: 190000 },
  { roznamcha_entry_id: "r-bank", ledger_id: BANK, debit: 190000, credit: 0 },
  { roznamcha_entry_id: "o-sup", ledger_id: SUPPLIER, debit: 190000, credit: 0 },
  { roznamcha_entry_id: "r-sup", ledger_id: SUPPLIER, debit: 0, credit: 190000 },
  { roznamcha_entry_id: "o-odd", ledger_id: BANK, debit: 0, credit: 500 },
  { roznamcha_entry_id: "r-odd", ledger_id: BANK, debit: 400, credit: 0 },
];

function fakeClient(alive: string[]) {
  const pairs = [
    { original_roznamcha_entry_id: "o-bank", reversal_roznamcha_entry_id: "r-bank" },
    { original_roznamcha_entry_id: "o-sup", reversal_roznamcha_entry_id: "r-sup" },
    { original_roznamcha_entry_id: "o-odd", reversal_roznamcha_entry_id: "r-odd" },
  ];
  return {
    from(table: string) {
      const q: any = {
        _ids: [] as string[],
        select() { return q; },
        in(_c: string, ids: string[]) { q._ids = ids; return q; },
        is() { return q; },
        then(resolve: (v: unknown) => void) {
          if (table === "roznamcha_reversals") return resolve({ data: pairs, error: null });
          if (table === "roznamcha_entries") return resolve({ data: q._ids.filter((id: string) => alive.includes(id)).map((id: string) => ({ id })), error: null });
          return resolve({ data: lines.filter((l) => q._ids.includes(l.roznamcha_entry_id)), error: null });
        },
      };
      return q;
    },
  };
}

describe("matched reversal pairs", () => {
  it("nets to zero only when every account's original + reversal sum to zero", () => {
    expect(netsToZeroPerLedger(lines.filter((l) => l.roznamcha_entry_id.endsWith("bank")))).toBe(true);
    expect(netsToZeroPerLedger(lines.filter((l) => l.roznamcha_entry_id.endsWith("odd")))).toBe(false);
    expect(netsToZeroPerLedger([])).toBe(false);
  });

  it("hides both entries of each zero-net pair (all four cheque records), never a partial or unbalanced pair", async () => {
    const ids = await matchedReversalPairEntryIds(fakeClient(["o-bank", "r-bank", "o-sup", "r-sup", "o-odd", "r-odd"]));
    expect([...ids].sort()).toEqual(["o-bank", "o-sup", "r-bank", "r-sup"]);
  });

  it("keeps a pair visible when one side was deleted", async () => {
    const ids = await matchedReversalPairEntryIds(fakeClient(["o-bank", "o-sup", "r-sup"]));
    expect([...ids].sort()).toEqual(["o-sup", "r-sup"]);
  });
});
