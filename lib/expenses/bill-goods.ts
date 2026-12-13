/**
 * Goods lines of a purchase / sales bill, read from the saved `form_data`.
 *
 * The booking wizards save the price as `coursePrice` and the line amount as `totalAmount`, both in the
 * ORDER currency. A weight-priced line (price per KG / per 20 KG …) is not qty × price, so the amount is
 * only computed when the price is per quantity; otherwise the saved figure is used as it is.
 */

export type BillGoodsLine = {
  row: number;
  name: string;
  variation: string | null;
  qty: number;
  unit: string | null;
  weightKgs: number;
  grossWeightKgs: number;
  rate: number;
  amount: number;
  currency: string | null;
  /** e.g. "20 KG" when the rate is a price per 20 KG */
  rateBasis: string | null;
};

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const currencyCode = (v: unknown): string | null => {
  const code = String(v ?? "").trim().split(/\s+/)[0]?.toUpperCase() ?? "";
  return /^[A-Z]{3}$/.test(code) ? code : null;
};

export function parseBillGoods(formData: any): BillGoodsLine[] {
  const entries: any[] = Array.isArray(formData?.goodsEntries)
    ? formData.goodsEntries
    : Array.isArray(formData?.form?.goodsEntries)
      ? formData.form.goodsEntries
      : Array.isArray(formData?.goods)
        ? formData.goods
        : [];

  return entries.map((it: any, i: number) => {
    const qty = num(it.qtyNo ?? it.quantity ?? it.qty ?? it.numbers);
    const rate = num(it.coursePrice ?? it.rate ?? it.unitPrice ?? it.price ?? it.purchaseRate);
    const priceType = String(it.priceType ?? "").toLowerCase();
    const perKg = priceType.includes("kg");
    const divide = num(it.divideWeight);
    const savedAmount = it.totalAmount ?? it.amount ?? it.totalOriginal ?? it.total;

    return {
      row: i + 1,
      name: it.goodsName ?? it.name ?? it.description ?? it.itemName ?? "—",
      variation: it.variationName ?? it.variation ?? it.brand ?? null,
      qty,
      unit: it.unit ?? it.qtyName ?? it.qtyUnit ?? it.uom ?? null,
      weightKgs: num(it.netWeight ?? it.weightKgs ?? it.weight),
      grossWeightKgs: num(it.grossWeight ?? it.grossWeightKgs ?? it.totalGrossWeight),
      rate,
      amount: savedAmount != null && savedAmount !== "" ? num(savedAmount) : perKg ? 0 : qty * rate,
      currency: currencyCode(it.currencyType ?? it.currency ?? it.purchaseCurrency),
      rateBasis: perKg && rate > 0 ? `${divide > 1 ? `${divide} ` : ""}KG` : null
    };
  });
}
