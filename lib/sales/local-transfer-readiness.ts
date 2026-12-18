type Row = Record<string, any>;

/** What a Local Sale needs before it can be transferred (the same conditions the Local Sales form checks). */
export function localTransferReadiness(order: Row | null | undefined) {
  const data = order?.form_data ?? {};
  const form = data.form ?? {};
  const goods: Row[] = Array.isArray(data.goodsEntries) ? data.goodsEntries : [];
  const bill = String(data.reports?.bill ?? form.billReport ?? "").trim().length > 0;
  const accounts = Boolean((order?.customer_account_id || form.customerAccountId) && form.salesAccountId);
  const hasGoods = goods.length > 0;
  const amount = Number(order?.order_total) > 0;
  // Stock: a line with a known available quantity must cover what this bill sells.
  const stock = goods.every((g) => g?.lotAvailableQty == null || g.lotAvailableQty === "" || Number(g.lotAvailableQty) >= Number(g.qtyNo ?? g.quantity ?? 0));
  return { bill, accounts, goods: hasGoods, amount, stock, ready: bill && accounts && hasGoods && amount && stock };
}

export const isDraftSale = (order: Row | null | undefined) =>
  !order?.sales_status || String(order.sales_status).toLowerCase() === "draft";
