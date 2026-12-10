const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function parseWarehouseEntrySource(lot: unknown, warehouse: unknown) {
  return typeof lot === "string" && typeof warehouse === "string" && UUID.test(lot) && UUID.test(warehouse)
    ? { lotId: lot, warehouseId: warehouse } : undefined;
}
export function warehouseEntryTransferHref(warehouseId: string, entry: { purchase_id?: string | null; purchase_lot_id?: string | null }) {
  const source = parseWarehouseEntrySource(entry.purchase_lot_id, warehouseId);
  if (!source || !entry.purchase_id || !UUID.test(entry.purchase_id)) return null;
  return `/dashboard/purchase/local-purchase/${entry.purchase_id}/goods-transfer?${new URLSearchParams({
    sourceLot: source.lotId, sourceWarehouse: source.warehouseId,
  })}`;
}

const NO_AVAILABLE = {
  en: "No available stock for this lot at the selected warehouse.",
  ur: "منتخب گودام میں اس لاٹ کا اسٹاک دستیاب نہیں۔",
  ar: "لا يوجد مخزون متاح لهذه الدفعة في المستودع المحدد.",
  fa: "برای این محموله در انبار انتخاب‌شده موجودی قابل استفاده نیست.",
  ps: "په ټاکلي ګودام کې د دې لاټ سټاک نشته.",
} as const;
export function warehouseEntryUnavailable(lang: string) {
  return NO_AVAILABLE[lang as keyof typeof NO_AVAILABLE] ?? NO_AVAILABLE.en;
}
