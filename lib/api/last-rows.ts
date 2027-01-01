/**
 * The rows a table showed last, kept in this browser tab's memory only. A page that is opened again shows them at once and puts the
 * fresh ones in their place as soon as they arrive (owner, 2-Jan-2027: a table must come up directly).
 *
 * They are for looking at while the fresh rows load: every save, payment and transfer is checked by the server as before.
 * Nothing is written to disk, and the dashboard frame forgets everything when it closes (log out), so the next person on the same
 * tab never sees them.
 */
const MAX_AGE_MS = 10 * 60_000;
const MAX_ENTRIES = 40;
const store = new Map<string, { value: unknown; at: number }>();

export function keepRows(key: string, value: unknown): void {
  store.delete(key);
  store.set(key, { value, at: Date.now() });
  if (store.size > MAX_ENTRIES) store.delete(store.keys().next().value as string);
}

export function lastRows<T>(key: string): T | null {
  const kept = store.get(key);
  if (!kept) return null;
  if (Date.now() - kept.at > MAX_AGE_MS) { store.delete(key); return null; }
  return kept.value as T;
}

export function forgetRows(): void {
  store.clear();
}
