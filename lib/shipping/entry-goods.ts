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
};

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
  if (draft.priceType === "P/TON") {
    primaryAmount = tons * rate1;
  } else if (draft.priceType === "P/BAG" || draft.priceType === "P/ITEM") {
    primaryAmount = qtyNo * rate1;
  } else {
    // Default P/KGs
    if (draft.divideType === "D/TON") {
      primaryAmount = tons * rate1;
    } else {
      primaryAmount = netWeight * rate1;
    }
  }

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
