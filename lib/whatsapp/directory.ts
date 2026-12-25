/**
 * One list of WhatsApp numbers from accounts and customers. A number appears once, and so does a name:
 * entries that share a number, or carry the same name in the same country, become one row.
 */
export type DirectoryEntry = { name: string; numbers: string[]; countryId: string | null; country: string; branch: string };
export type DirectoryRow = { numbers: string[]; names: string[]; countries: string[]; branches: string[]; primaryAccount?: boolean };

const digits = (value: string) => value.replace(/\D/g, "");
/** The same phone written as +971 54…, 054… or with spaces gives the same key. */
export const numberKey = (value: string) => digits(value).slice(-9);

/** A saved field may hold two numbers ("0300… / 0301…"). */
export const splitNumbers = (value: string | null | undefined) =>
  (value ?? "").split(/[,;/|]+/).map((n) => n.trim()).filter((n) => digits(n).length >= 9);

const unique = (values: string[], key: (v: string) => string) => {
  const seen = new Map<string, string>();
  for (const value of values) {
    if (!value) continue;
    const k = key(value);
    const kept = seen.get(k);
    // Prefer the international form of a number.
    if (kept === undefined || (value.startsWith("+") && !kept.startsWith("+"))) seen.set(k, value);
  }
  return [...seen.values()];
};

export function buildDirectory(entries: DirectoryEntry[]): DirectoryRow[] {
  const parent = entries.map((_, i) => i);
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])));
  const owner = new Map<string, number>();
  entries.forEach((entry, i) => {
    if (!entry.numbers.length) return;
    const name = entry.name.trim().toLowerCase().replace(/\s+/g, " ");
    const keys = entry.numbers.map((n) => `n:${numberKey(n)}`);
    if (name) keys.push(`m:${entry.countryId ?? ""}:${name}`);
    for (const key of keys) {
      const other = owner.get(key);
      if (other === undefined) owner.set(key, i);
      else parent[root(i)] = root(other);
    }
  });

  const groups = new Map<number, DirectoryEntry[]>();
  entries.forEach((entry, i) => {
    if (!entry.numbers.length) return;
    const group = groups.get(root(i));
    if (group) group.push(entry);
    else groups.set(root(i), [entry]);
  });

  const lower = (v: string) => v.trim().toLowerCase();
  return [...groups.values()]
    .map((group) => ({
      numbers: unique(group.flatMap((e) => e.numbers), numberKey),
      names: unique(group.map((e) => e.name.trim()), lower),
      countries: unique(group.map((e) => e.country), lower),
      branches: unique(group.map((e) => e.branch), lower),
    }))
    .sort((a, b) => (a.names[0] ?? "").localeCompare(b.names[0] ?? ""));
}

/** Excel reads a leading + or = as a formula, so such cells start with a tab. */
export const toCsv = (header: string[], rows: string[][]) =>
  "﻿" + [header, ...rows].map((row) => row.map((cell) => `"${(/^[=+\-@]/.test(cell) ? `\t${cell}` : cell).replace(/"/g, '""')}"`).join(",")).join("\r\n");
