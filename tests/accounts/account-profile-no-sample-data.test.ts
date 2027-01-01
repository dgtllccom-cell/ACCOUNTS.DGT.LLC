import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ledgerFrom, withLedger } from "@/lib/accounts/use-account-ledger";
import { accountFacts } from "@/lib/accounts/account-facts";
import { accountPaperParts, renderAccountFile } from "@/lib/reports/account-paper";

// The account view once showed hard-coded sample documents, a fixed credit limit, made-up languages and another account's data when the
// account was not found. These guards keep invented values from coming back.
const src = readFileSync(join(process.cwd(), "features/accounts/components/account-profile-view.tsx"), "utf8");
const account = {
  id: "a1", code: "AE-AEDU-C-009", name: "Najeebullah", currency: "AED", status: "active", created_at: "2026-12-16T10:00:00Z", account_address: { fullAddress: "Al Ras, Deira", postalCode: "112233" }, contacts: [{ type: "Mobile", value: "+971500000001" }],
  customer: { id: "c1", customer_name: "Najeebullah", mobile: null }, companies: [], banks: [], warehouses: [], usage: [{ key: "ledger", side: "DR", records: 2, last: "2026-12-31" }, { key: "roznamcha", side: "DR", records: 2, last: "2026-12-31" }], places: { country: "United Arab Emirates", linkedCountries: [] },
};
const opts = { landscape: false, z: 1, notes: "", codes: "", shows: () => true };

describe("account view and papers show only what is saved", () => {
  it("has no sample value and never falls back to another account", () => {
    for (const fake of ["CN-2894102", "784-1985-1234567-1", "500,000.00", "JRN-2026", "TRUST", "English, Urdu", "rows[0]"]) expect(src).not.toContain(fake);
    expect(accountFacts(null, null)).toBeNull();
    expect(accountFacts({}, null)).toBeNull();
  });
  it("reads the address object, the contacts and the balances; missing values stay empty", () => {
    const f = accountFacts({ ...account, opening_balance: 100 }, { id: "l1", name: "Najeebullah Ledger", debit_total: 0, current_balance: 0 })!;
    expect([f.address, f.postalCode, f.mobile, f.whatsapp, f.entries]).toEqual(["Al Ras, Deira", "112233", "+971500000001", "", 2]);
    // money comes from the statement's entries, never from the stored totals; a partly readable ledger shows no total
    const all = ledgerFrom({ ok: true, data: { lines: [{ entryDate: "2026-12-30", referenceNo: "RZ-1", debit: 50 }, { entryDate: "2026-12-31", referenceNo: "RZ-2", credit: 20 }] } }, 100);
    const full = withLedger(f, all);
    expect([full.debit, full.credit, full.current, all?.entries.map((e) => e.balance)]).toEqual([50, 20, 130, [150, 130]]);
    expect(withLedger(f, ledgerFrom({ ok: true, data: { onlyOwnEntries: true, lines: [] } }, 100)).current).toBeNull();
    expect(f.customer?.father).toBe("");
  });
  it("prints the master profile without [object Object], with every part, and the journal with its entries", () => {
    const f = accountFacts(account, { id: "l1", current_balance: 130 })!, brand = { name: "DGT", logo: "", lines: [] };
    for (const lang of ["en", "ur", "ar", "fa", "ps"]) {
      const html = renderAccountFile(f, brand, lang, { ...opts, look: "master", entries: null });
      expect(html).toContain("Al Ras, Deira"); expect(html).not.toContain("[object"); expect(html).not.toContain("undefined");
      for (const p of accountPaperParts(lang, "master").filter((x) => !["money", "codes", "sign"].includes(x.key))) expect(html).toContain(p.label.replace(/&/g, "&amp;"));
    }
    expect(renderAccountFile(f, brand, "en", { ...opts, look: "journal", entries: [{ date: "2026-12-31", no: "RZ-1", details: "Opening", debit: 130, credit: 0, balance: 130 }] })).toContain("RZ-1");
  });
});
