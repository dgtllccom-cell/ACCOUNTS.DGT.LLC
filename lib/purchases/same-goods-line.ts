/**
 * Two goods lines are the same item when goods, brand, size, quantity, unit weight, price and price basis match.
 * Used so that saving a booking never adds the line that is still shown in the left form a second time
 * (owner 31-Dec-2026: AE-001-0001 got the same 2,500 cartons twice).
 */
type Line = { goodsName?: unknown; brand?: unknown; size?: unknown; qtyNo?: unknown; qtyKgs?: unknown; coursePrice?: unknown; priceType?: unknown };

const txt = (v: unknown) => String(v ?? "").trim().toUpperCase().replace(/^-$/, "");
const n = (v: unknown) => Math.round(Number(v || 0) * 1000);

export function sameGoodsLine(a: Line, b: Line): boolean {
  return txt(a.goodsName) !== "" && txt(a.goodsName) === txt(b.goodsName) && txt(a.brand) === txt(b.brand) && txt(a.size) === txt(b.size)
    && n(a.qtyNo) === n(b.qtyNo) && n(a.qtyKgs) === n(b.qtyKgs) && n(a.coursePrice) === n(b.coursePrice) && txt(a.priceType) === txt(b.priceType);
}
