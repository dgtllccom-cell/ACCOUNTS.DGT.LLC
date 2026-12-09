import type { LoadingTraceability, ReceiptTraceability } from "@/lib/stock/warehouse-charges";

type LedgerLine = Record<string, unknown>;
const stamp = (value: unknown) => value instanceof Date ? value.toISOString() : String(value ?? "");
const qty = (value: unknown) => Number(value);
const value4 = (n: number) => Math.round(n * 10000) / 10000;
const fallback = (value: unknown) => String(value || "—");

/** Physical receipt trace only. The finance warehouse-wide FIFO is not receipt evidence. */
export function describeWarehouseReceiptMovements(rows: readonly LedgerLine[]) {
  const grouped = new Map<string, LedgerLine[]>();
  const dateIn = new Map<string, unknown>();
  const dateOut = new Map<string, unknown>();
  const receipts: Record<string, ReceiptTraceability> = {};
  const loadings: Record<string, LoadingTraceability> = {};
  for (const row of rows) {
    const lotId = String(row.purchase_lot_id ?? "");
    if (!lotId) continue;
    const group = grouped.get(lotId) ?? [];
    group.push(row);
    grouped.set(lotId, group);
  }
  for (const group of grouped.values()) {
    const arrivals = group.filter(row => row.qty_direction === "in");
    if (arrivals.length !== 1 || group.some(row => !row.qty_direction)) continue;
    const arrival = arrivals[0];
    const incoming = qty(arrival.quantity);
    const at = stamp(arrival.movement_date);
    const eventAt = (row: LedgerLine) => stamp(row.movement_date) + "/" + stamp(row.created_at);
    const ordered = group.filter(row => row.qty_direction === "out").sort((a, b) => eventAt(a).localeCompare(eventAt(b)));
    if (!(incoming > 0) || !Number.isFinite(incoming) || !at ||
      ordered.some(row => !stamp(row.movement_date) || eventAt(row) < eventAt(arrival) || !Number.isFinite(qty(row.quantity)) || qty(row.quantity) <= 0) ||
      value4(ordered.reduce((sum, row) => sum + qty(row.quantity), 0)) > incoming) continue;
    const receiptId = String(arrival.id);
    const receipt: ReceiptTraceability = {
      receiptId, date: at, containerOrTruck: fallback(arrival.container_or_truck),
      entryRef: fallback(arrival.purchase_bill_no || arrival.reference_no), goodsName: fallback(arrival.goods_name),
      cameIn: incoming, wentOut: 0, balance: incoming, allocations: [],
    };
    for (const row of ordered) {
      const loadingId = String(row.id);
      const amount = qty(row.quantity);
      const date = stamp(row.movement_date);
      const status = fallback(row.movement_type);
      const document = fallback(row.purchase_bill_no || row.reference_no);
      const containerOrTruck = fallback(row.container_or_truck);
      const party = fallback(row.party_name);
      receipt.wentOut = value4(receipt.wentOut + amount);
      receipt.balance = value4(incoming - receipt.wentOut);
      receipt.allocations.push({ loadingId, date, wentOutIn: containerOrTruck, soldTo: party, document, status, qtyOut: amount, leftAfter: receipt.balance });
      loadings[loadingId] = { loadingId, date, containerOrTruck, document, soldTo: party, status, qtyOut: amount,
        receiptLinks: [{ receiptId, date: at, containerOrTruck: receipt.containerOrTruck, entryRef: receipt.entryRef,
          cameIn: incoming, takenQty: amount, leftOfReceipt: receipt.balance }] };
      dateIn.set(loadingId, arrival.movement_date);
    }
    if (ordered.length) dateOut.set(receiptId, ordered.at(-1)?.movement_date);
    receipts[receiptId] = receipt;
  }
  return { dateIn, dateOut, traceability: { receipts, loadings } };
}
