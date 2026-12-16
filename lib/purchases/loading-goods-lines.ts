/**
 * Goods lines of ONE loading (container / truck). A loading can carry several goods of the same booking; each line is saved in
 * report_payload.goodsEntries, where stock, the loading value and the loading documents already read them. Pure: quantities and weights only.
 */
import { loadingWeightProfile, loadingWeights } from "@/lib/purchases/loading-weights";

export type LoadingGoodsLine = {
  goodsName: string; quantityNo: string; qtyName: string; oneQtyKgs: string; oneEmptyKgs: string; divideType: string; divideWeightValue: string;
  qualityReportRef: string; originCountry: string; hsCode: string; allotName: string; brand: string; sizeSpec: string;
};

const num = (v: unknown) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
export const nameOfGoods = (g: any) => String(g?.itemName || g?.goodsName || g?.item || "").trim();
export const lineQuantity = (l: { quantityNo?: unknown; loadedQuantity?: unknown; loadingQuantity?: unknown; quantity?: unknown }) => Math.max(0, num(l.quantityNo || l.loadedQuantity || l.loadingQuantity || l.quantity));
export const linesQuantity = (lines: Array<{ quantityNo?: unknown }>) => Math.round(lines.reduce((s, l) => s + lineQuantity(l), 0) * 10000) / 10000;

/** Gross / tare / net of all lines together; null as soon as one line has no weight, so a partial sum is never shown as the total. */
export function linesWeights(lines: LoadingGoodsLine[], goods: any[], form: any) {
  const each = lines.filter((l) => lineQuantity(l) > 0).map((l) => loadingWeights(l.quantityNo, loadingWeightProfile(goods, form, l.goodsName), l.oneQtyKgs, l.oneEmptyKgs));
  const sum = (k: "gross" | "net" | "tare") => (each.length && each.every((w) => w[k] != null) ? Math.round(each.reduce((s, w) => s + (w[k] as number), 0) * 10000) / 10000 : null);
  return { gross: sum("gross"), net: sum("net"), tare: sum("tare") };
}

/** What each goods name already carries over the saved loadings (several lines per loading, or one line on older entries). */
export function loadedByGoods(rows: any[], skipId?: string | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) {
    if (skipId && r.id === skipId) continue;
    const p = r.report_payload ?? {};
    const lines = (Array.isArray(p.goodsEntries) ? p.goodsEntries : []).filter((l: any) => nameOfGoods(l) && lineQuantity(l) > 0);
    if (lines.length > 1) for (const l of lines) out[nameOfGoods(l)] = (out[nameOfGoods(l)] ?? 0) + lineQuantity(l);
    else if (nameOfGoods(p)) out[nameOfGoods(p)] = (out[nameOfGoods(p)] ?? 0) + num(p.quantityNo || r.loadedQuantity || r.loaded_quantity);
  }
  return out;
}

/** The first goods that would be loaded over its booked quantity, or null. Only checked when the booking has several goods. */
export function overloadedGoods(lines: LoadingGoodsLine[], goods: any[], loaded: Record<string, number>): { name: string; left: number } | null {
  if (goods.length < 2) return null;
  const booked: Record<string, number> = {};
  for (const g of goods) booked[nameOfGoods(g)] = (booked[nameOfGoods(g)] ?? 0) + num(g.qtyNo || g.quantity);
  for (const name of new Set(lines.map((l) => l.goodsName.trim()))) {
    if (!(booked[name] > 0)) continue;
    const left = Math.max(0, booked[name] - (loaded[name] ?? 0));
    if (linesQuantity(lines.filter((l) => l.goodsName.trim() === name)) > left + 0.0001) return { name, left };
  }
  return null;
}

/** Saved lines. `quantity` is what stock reads; it is added only when the goods name points at exactly one booked line. */
export function goodsEntriesPayload(lines: LoadingGoodsLine[], goods: any[]) {
  const unique = lines.every((l) => goods.filter((g) => nameOfGoods(g).toLowerCase() === l.goodsName.trim().toLowerCase()).length === 1);
  return lines.map((l) => (unique ? { ...l, quantity: lineQuantity(l) } : l));
}
