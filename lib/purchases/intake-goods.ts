/** Goods lines of a reviewed scan → the Local Purchase form's own goods lines (same shape as a line added by hand). Pure. */
type GoodsMaster = { id: string; goodsName?: string | null; goods_name?: string | null };
export type IntakeGoods = {
  description?: string | null; hsCode?: string | null; brand?: string | null; size?: string | null; quantity?: number | string | null; unit?: string | null;
  packages?: number | string | null; packageUnit?: string | null; grossWeight?: number | string | null; netWeight?: number | string | null;
  unitPrice?: number | string | null; amount?: number | string | null; lotNo?: string | null; variety?: string | null; quality?: string | null;
};
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const round = (v: number, d: number) => Number(v.toFixed(d));
/** "WALNUT KERNELS" and "Walnut Kernel" are the same goods */
const key = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w)).join(" ");

export function localPurchaseLines(entries: IntakeGoods[], goods: GoodsMaster[], currency: string) {
  return entries.map((e, i) => {
    const isKg = /^(kg|kgs|kilo)/i.test(String(e.unit ?? ""));
    const packages = n(e.packages) || (isKg ? 0 : n(e.quantity));
    const net = n(e.netWeight) || (isKg ? n(e.quantity) : 0);
    const gross = n(e.grossWeight) || net;
    const rate = n(e.unitPrice);
    const perPackage = packages > 0 && !isKg && Math.abs(packages * rate - n(e.amount)) < 0.5 && Math.abs(net * rate - n(e.amount)) >= 0.5;
    const amount = round(perPackage ? packages * rate : net * rate, 2) || n(e.amount);
    if (!(packages > 0) || !(amount > 0)) return null;
    const master = goods.find((g) => key(g.goodsName ?? g.goods_name) === key(e.description) && key(e.description));
    const oneGross = round(gross / packages, 4), empty = round((gross - net) / packages, 4);
    return {
      id: `scan-${i + 1}`, goodsId: master?.id ?? null, goodsName: (master?.goodsName ?? master?.goods_name ?? String(e.description ?? "").trim()) || "-",
      hsCode: e.hsCode || "", allotId: "", brand: e.brand || "-", size: e.size || "-", lotNo: e.lotNo || "", chassisCode: "", variety: e.variety || "-", qualityDetails: e.quality || "-",
      quantityName: e.packageUnit || (isKg ? "Cartons" : String(e.unit || "Cartons")), quantityCount: packages, quantityKgs: packages, numbers: packages,
      oneQtyKg: oneGross, weightPerPkg: oneGross, emptyKgs: empty, totalGrossWeight: gross, netWeight: net,
      divideType: "D/KGs", divideKgs: 1, priceType: perPackage ? "Price / Unit" : "Price / Kg", rateType: perPackage ? "per_bag" : "per_kg",
      purchaseRate: rate, currency, exchangeRate: 1, amount, purchaseCost: amount, applyTax: "No", taxType: "No Tax", taxPercentage: 0, taxAmount: 0,
      finalCost: amount, finalAed: amount, qualityReportRef: "", origin: "—",
    };
  }).filter((x): x is NonNullable<typeof x> => x !== null);
}
