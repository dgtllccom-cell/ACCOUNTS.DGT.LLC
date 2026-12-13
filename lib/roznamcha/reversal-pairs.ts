/**
 * Matched reversal pairs (owner rule 2026-12-14).
 *
 * When a posted Roznamcha entry is cancelled, the ERP keeps the original (status "cancelled") and posts a mirror
 * entry (REV-…) recorded in `roznamcha_reversals`. Together the two net to zero on every account they touch.
 * Normal transaction views — the Detailed Ledger Statement (rows AND opening balance) and the Roznamcha reports /
 * export — leave BOTH entries out, so a cancelled cheque does not show as two 190,000 rows. Because both are left
 * out everywhere (inside the period and before it), the balance is the same as with both included: AED 0 effect,
 * whether the selected range holds both entries, only the original, or only the reversal.
 *
 * Nothing is deleted or changed: the entries stay in the database and in Activity Audit (which does not use this).
 * A pair is hidden only when both entries are alive and, for every account, original + reversal sum to zero.
 */

type Line = { roznamcha_entry_id: string; ledger_id: string | null; debit: number | string | null; credit: number | string | null };

export function netsToZeroPerLedger(lines: readonly Line[]): boolean {
  const byLedger = new Map<string, number>();
  for (const l of lines) {
    const key = l.ledger_id ?? "";
    byLedger.set(key, (byLedger.get(key) ?? 0) + (Number(l.debit) || 0) - (Number(l.credit) || 0));
  }
  for (const v of byLedger.values()) if (Math.abs(v) > 0.005) return false;
  return byLedger.size > 0;
}

/** Ids of the Roznamcha entries (originals and their reversals) that form a matched, zero-net reversal pair. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function matchedReversalPairEntryIds(client: any): Promise<Set<string>> {
  const ids = new Set<string>();
  try {
    const { data: pairs, error } = await client
      .from("roznamcha_reversals")
      .select("original_roznamcha_entry_id, reversal_roznamcha_entry_id");
    if (error || !Array.isArray(pairs) || pairs.length === 0) return ids;
    const entryIds = [...new Set<string>(pairs.flatMap((p: any) => [p.original_roznamcha_entry_id, p.reversal_roznamcha_entry_id]).filter(Boolean))];
    const alive = new Set<string>();
    const lines: Line[] = [];
    for (let i = 0; i < entryIds.length; i += 200) {
      const chunk = entryIds.slice(i, i + 200);
      const [{ data: entries }, { data: lineRows }] = await Promise.all([
        client.from("roznamcha_entries").select("id").in("id", chunk).is("deleted_at", null),
        client.from("roznamcha_lines").select("roznamcha_entry_id, ledger_id, debit, credit").in("roznamcha_entry_id", chunk),
      ]);
      for (const e of entries ?? []) alive.add(e.id);
      lines.push(...((lineRows ?? []) as Line[]));
    }
    for (const p of pairs as any[]) {
      const o = p.original_roznamcha_entry_id as string;
      const r = p.reversal_roznamcha_entry_id as string;
      if (!o || !r || !alive.has(o) || !alive.has(r)) continue;
      if (!netsToZeroPerLedger(lines.filter((l) => l.roznamcha_entry_id === o || l.roznamcha_entry_id === r))) continue;
      ids.add(o);
      ids.add(r);
    }
  } catch {
    // A view must still load; on failure nothing is hidden (both rows show and still net to zero).
  }
  return ids;
}
