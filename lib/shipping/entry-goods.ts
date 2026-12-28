/** Goods lines of a transport entry (sea BL, truck, air or rail waybill): the line itself and its weight and amount arithmetic. */
export type BlGoodsItem = {
  id: string;
  goodsId?: string | null;
  goodsVariationId?: string | null;
  goodsName: string;
  goodsSize: string;
  goodsBrand: string;
  goodsOrigin: string;
  hsCode: string;
  allotName: string;
  warehouseId?: string | null;
  warehouse: string;
  wAccId?: string | null;
  wAcc: string;
  qtyName: string;
  qtyNo: number;
  qtyKgs: number;
  totalGrossWeight: number;
  emptyPerBag: number;
  totalEmptyWeight: number;
  netWeight: number;
  priceType: string;
  divideType: string;
  currency1: string;
  rate1: number;
  op: string;
  currency2: string;
  rate2: number;
  primaryAmount: number;
  finalAmount: number;
  qualityReportStatus: string;
  /** the container this line travels in */
  containerNo?: string;
  sealNo?: string;
  containerType?: string;
  containerSize?: string;
  /** kilograms of a divide type that was added in Settings */
  divideKg?: number | null;
};

/** Kilograms in one unit of the divide type: Kg, Lb, Maund, Ton, or one that Settings gave its own weight. */
export function divideKgOf(type: string, own?: number | null): number {
  const k = String(type ?? "").toLowerCase().replace(/^[dp]\//, "");
  return Number(own) > 0 ? Number(own) : k === "ton" || k === "mt" ? 1000 : k === "maund" ? 40 : k === "lbs" ? 0.45359237 : 1;
}

export function roundPrecision(val: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((val + Number.EPSILON) * factor) / factor;
}

export function calculateBlGoodsItem(draft: {
  qtyNo: number | string;
  qtyKgs: number | string;
  emptyPerBag: number | string;
  priceType: string;
  divideType: string;
  currency1: string;
  rate1: number | string;
  op: string;
  currency2: string;
  rate2: number | string;
  divideKg?: number | null;
}) {
  const qtyNo = Math.max(0, Number(draft.qtyNo) || 0);
  const qtyKgs = Math.max(0, Number(draft.qtyKgs) || 0);
  const emptyKgs = Math.max(0, Number(draft.emptyPerBag) || 0);
  const rate1 = Math.max(0, Number(draft.rate1) || 0);
  const rate2 = Math.max(0, Number(draft.rate2) || 0);
  const op = draft.op === "/" ? "/" : "*";

  // Total Gross KGS
  const totalGrossWeight = qtyNo > 0 ? qtyNo * qtyKgs : qtyKgs;

  // Total Empty Packing Weight
  const totalEmptyWeight = qtyNo > 0 ? qtyNo * emptyKgs : emptyKgs;

  // Net Weight = Gross - Empty
  const netWeight = Math.max(0, totalGrossWeight - totalEmptyWeight);

  // Tons
  const tons = netWeight / 1000;

  // Primary Amount based on Price Type & Divide Type
  let primaryAmount = 0;
  const price = String(draft.priceType ?? "").toUpperCase();
  if (["P/BAG", "P/ITEM", "P/QTY"].includes(price)) primaryAmount = qtyNo * rate1;
  else if (["P/TON", "P/MT", "P/LBS"].includes(price)) primaryAmount = (netWeight / divideKgOf(price)) * rate1;
  // priced by weight: the divide type says for how many kilograms the rate is
  else primaryAmount = (netWeight / divideKgOf(draft.divideType, draft.divideKg)) * rate1;

  // Currency conversion (historical rate, executed once)
  let finalAmount = 0;
  if (op === "/") {
    finalAmount = rate2 > 0 ? primaryAmount / rate2 : 0;
  } else {
    finalAmount = rate2 > 0 ? primaryAmount * rate2 : primaryAmount;
  }

  return {
    totalGrossWeight: roundPrecision(totalGrossWeight, 2),
    totalEmptyWeight: roundPrecision(totalEmptyWeight, 2),
    netWeight: roundPrecision(netWeight, 2),
    tons: roundPrecision(tons, 3),
    primaryAmount: roundPrecision(primaryAmount, 2),
    finalAmount: roundPrecision(finalAmount, 2)
  };
}
