import { getBookingCurrencies } from "./booking-currencies";

type RecordData = Record<string, any>;
type Balance = { available: number | null; sold: number | null; total: number | null };
const numeric = (value: unknown): number | null => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Number(value);

export function salesGoodsLineAmount(quantity: number, netWeight: number, rate: number, basis: unknown) {
  return (basis === "kg" ? netWeight : quantity) * rate;
}

export function salesLotBalance(lot: RecordData): Balance {
  return { available: numeric(lot.remainingQty ?? lot.availableQty), sold: numeric(lot.soldQty), total: numeric(lot.totalQty) };
}

export function salesBookingTotals(form: RecordData, rows: RecordData[]) {
  const { sales, final, rate } = getBookingCurrencies(form);
  const quantity = new Map<string, number>();
  const original = new Map<string, number>();
  const settlement = new Map<string, number>();
  let net = 0;
  let gross = 0;
  for (const row of rows) {
    const add = (map: Map<string, number>, key: string, value: unknown) => {
      const amount = numeric(value);
      if (amount !== null) map.set(key, (map.get(key) ?? 0) + amount);
    };
    add(quantity, String(row.qtyName || row.unit || ""), row.qtyNo ?? row.quantity);
    add(original, String(row.salesCurrency || row.currencyType || sales), row.totalAmount);
    add(settlement, String(row.secondaryCurrency || final), row.finalAmount);
    net += numeric(row.netWeight) ?? 0;
    gross += numeric(row.grossWeight) ?? 0;
  }
  return { sales, final, rate, quantity, original, settlement, net, gross };
}

export function salesBookingReadiness(form: RecordData, rows: RecordData[], savedSteps: number[]) {
  const { rate } = getBookingCurrencies(form);
  const booking = Boolean(form.salesOrderNo && form.salesDate && (form.cityBranchId || form.branchName || form.countryBranchId));
  const customer = Boolean(form.customerAccountId || form.customerAccountLedgerId || form.customerAccountNo);
  const sales = Boolean(form.salesAccountId || form.salesAccountLedgerId || form.salesAccountNo);
  const totals = salesBookingTotals(form, rows);
  const goods = rows.length > 0 && totals.original.size === 1 && totals.settlement.size === 1 && rows.every(row => Number(row.qtyNo ?? row.quantity) > 0 && Number(row.totalAmount) > 0 && Number(row.finalAmount) > 0);
  // The non-Local transfer engine handles legacy deduction only in the absence
  // of a managed deduction. Don't allow a single booking to silently omit a line.
  const hasManaged = rows.some(row => Boolean(row.managedLotId));
  const hasLegacy = rows.some(row => !row.managedLotId && Boolean(row.stockLotNo || row.lotNo) &&
    (["warehouse", "local", "in_transit"].includes(row.saleSource || row.stockSource) || /^(WH-|LP-|PLR-)/.test(row.stockLotNo || row.lotNo)));
  const stockMixSupported = !(hasManaged && hasLegacy);
  const shipping = savedSteps.includes(3) && Boolean(form.shippingMode || form.shipmentType);
  const payment = savedSteps.includes(3) && Boolean(form.paymentType) && rate.ok;
  const review = savedSteps.includes(4);
  return { booking, customer, sales, goods, shipping, payment, review, stockMixSupported,
    ready: booking && customer && sales && goods && shipping && payment && review && stockMixSupported };
}
