"use client";

/**
 * The entries of one account from the ERP's own ledger statement, so the account page, its papers and the Ledger always show the same
 * figures and follow the same access rules. The stored totals of the ledger row are not kept up to date and are never used for money.
 */
import { useEffect, useState } from "react";
import type { AccountFacts } from "./account-facts";

export type AccountEntry = { date: string; no: string; details: string; debit: number; credit: number; balance: number };
/** undefined = being read, null = may not be read (or only part of it) by this user */
export type AccountLedger = { entries: AccountEntry[]; debit: number; credit: number } | null | undefined;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the API's loose JSON
export function ledgerFrom(j: any, opening: number): AccountLedger {
  const d = j?.data;
  if (!j?.ok || !d || d.onlyOwnEntries || !Array.isArray(d.lines)) return null;
  let running = opening;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const entries = d.lines.map((x: any): AccountEntry => { const debit = Number(x.debit) || 0, credit = Number(x.credit) || 0; running = Math.round((running + debit - credit) * 100) / 100; return { date: String(x.entryDate ?? ""), no: String(x.referenceNo ?? ""), details: String(x.description ?? ""), debit, credit, balance: running }; });
  return { entries, debit: entries.reduce((n: number, e: AccountEntry) => n + e.debit, 0), credit: entries.reduce((n: number, e: AccountEntry) => n + e.credit, 0) };
}
/** Opening + DR − CR, the same rule as the accounts list; without the entries the three figures stay empty. */
export const withLedger = (f: AccountFacts, l: AccountLedger): AccountFacts => (l ? { ...f, debit: l.debit, credit: l.credit, current: Math.round(((f.opening ?? 0) + l.debit - l.credit) * 100) / 100 } : { ...f, debit: null, credit: null, current: null });

export function useAccountLedger(f: AccountFacts | null | undefined, lang: string): AccountLedger {
  const [ledger, setLedger] = useState<AccountLedger>(undefined), id = f?.ledger?.id ?? "", opening = f?.opening ?? 0, ready = Boolean(f);
  useEffect(() => {
    if (!ready) return;
    if (!id) { setLedger({ entries: [], debit: 0, credit: 0 }); return; }
    let live = true; setLedger(undefined);
    fetch(`/api/erp/accounting/reports/ledger/statement?ledgerId=${encodeURIComponent(id)}&limit=5000&language=${lang}`, { credentials: "same-origin", cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (live) setLedger(ledgerFrom(j, opening)); }).catch(() => { if (live) setLedger(null); });
    return () => { live = false; };
  }, [ready, id, opening, lang]);
  return ledger;
}
