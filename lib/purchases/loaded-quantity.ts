import { parseJsonish } from "@/lib/stock-journal/model";

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
type Row = { loaded_quantity?: unknown; report_payload?: unknown } | null | undefined;

/** The quantity written on the loading itself. */
export function writtenLoadedQuantity(row: Row): number {
  const payload = parseJsonish(row?.report_payload) || {};
  return num(payload.loadedQuantity) || num(payload.loadingQuantity);
}

/**
 * What a loading really carried. The column is a Postgres numeric, so an empty one arrives as the text "0.0000", which is truthy:
 * `row.loaded_quantity || payload.loadedQuantity` then gives 0 and a full truck counts as not loaded. Selling loaded goods lowers the
 * column (what is still in hand) but not what was loaded and is owed, so the larger of the two counts.
 */
export const originalLoadedQuantity = (row: Row): number => Math.max(num(row?.loaded_quantity), writtenLoadedQuantity(row));

/**
 * The column's new value when a loading is saved again with another quantity. What was already sold out of it stays sold; null = less
 * than what was already sold. A loading opened by the system before it was filled has no total quantity: nothing was sold from it.
 */
export function editedLoadedColumn(row: { loaded_quantity?: unknown; total_quantity?: unknown; report_payload?: unknown }, quantity: number): number | null {
  const sold = num(row.total_quantity) > 0 ? Math.max(0, writtenLoadedQuantity(row) - num(row.loaded_quantity)) : 0;
  const left = Math.round((quantity - sold) * 10000) / 10000;
  return left < 0 ? null : left;
}
