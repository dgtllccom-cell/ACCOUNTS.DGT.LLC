/**
 * Match a goods line read from a document to the Goods master (owner 31-Dec-2026): "YUNNAN WALNUT KENRELS EXTRA LIGHT
 * HALVES" is the master's "Walnut Kernel", brand YUNNAN, size Extra Light Halves. Every word of the master name must appear
 * in the document text (small spelling slips such as KENRELS / KERNELS are allowed, plurals too); the longest such master
 * name wins. A master brand found in the text is the brand; otherwise the words before the goods name are the brand and
 * the words after it the size / grade. Nothing is matched when no master name fits — the user picks it by hand.
 */
export type GoodsMasterRow = { id: string; name: string; hs?: string | null; brands?: string[] | null; sizes?: string[] | null };
export type GoodsMasterMatch = { id: string; name: string; hs: string | null; brand: string; size: string };

const words = (s: string) => s.toUpperCase().replace(/[^A-Z0-9\u0600-\u06FF ]+/g, " ").split(/\s+/).filter(Boolean);
const stem = (w: string) => w.replace(/(IES)$/, "Y").replace(/(ES|S)$/, "");

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const same = (doc: string, master: string) => {
  const a = stem(doc), b = stem(master);
  if (a === b) return true;
  return b.length >= 5 && editDistance(a, b) <= (b.length >= 8 ? 2 : 1);
};
const title = (ws: string[]) => ws.map((w) => (/\d/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(" ");

export function matchGoodsMaster(text: string | null | undefined, master: readonly GoodsMasterRow[]): GoodsMasterMatch | null {
  const doc = words(String(text ?? ""));
  if (!doc.length || !master.length) return null;
  let best: { row: GoodsMasterRow; at: number[] } | null = null;
  for (const row of master) {
    const mw = words(row.name);
    if (!mw.length) continue;
    const at: number[] = [];
    for (const w of mw) {
      const k = doc.findIndex((d, i) => !at.includes(i) && same(d, w));
      if (k < 0) { at.length = 0; break; }
      at.push(k);
    }
    if (!at.length) continue;
    if (!best || mw.length > words(best.row.name).length) best = { row, at };
  }
  if (!best) return null;
  const used = new Set(best.at);
  const first = Math.min(...best.at), last = Math.max(...best.at);
  const brandHit = (best.row.brands ?? []).find((b) => b && words(b).every((w) => doc.some((d) => d === w)));
  const before = doc.slice(0, first).filter((_, i) => !used.has(i));
  const after = doc.slice(last + 1);
  const brand = brandHit ?? (before.length ? before.join(" ") : "");
  const brandWords = new Set(words(brand));
  const size = title(after.filter((w) => !brandWords.has(w)));
  return { id: best.row.id, name: best.row.name, hs: best.row.hs ?? null, brand: brand.toUpperCase(), size };
}
