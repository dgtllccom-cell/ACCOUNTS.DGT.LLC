import type { LoadingDocRequest } from "@/components/invoices/loading-documents";
import { loadingGoodsOf, loadingPartiesOf } from "@/lib/reports/trade-documents/loading-documents";

type Rec = Record<string, any>;
const n = (v: unknown) => Number(v) || 0;

/** The invoice / packing list / B/L … of ONE purchase loading: only its own containers, quantity and weights. */
export function purchaseLoadingRequest(billNo: string, rows: Rec[], docType: LoadingDocRequest["docType"]): LoadingDocRequest {
  const h = rows[0] || {};
  const p: Rec = h.report_payload || {};
  const sum = (pick: (r: Rec, rp: Rec) => number) => rows.reduce((a, r) => a + pick(r, r.report_payload || {}), 0) || null;
  const goods = rows.flatMap((r) => loadingGoodsOf(r.report_payload) || []);
  const byName = new Map<string, (typeof goods)[number]>();
  for (const g of goods) {
    const had = byName.get(g.name);
    const add = (a: number | null, b: number | null) => (a == null || b == null ? null : a + b);
    byName.set(g.name, had ? { name: g.name, quantity: had.quantity + g.quantity, netWeight: add(had.netWeight, g.netWeight), grossWeight: add(had.grossWeight, g.grossWeight) } : g);
  }
  return {
    source: "purchase_order", docType, billId: h.purchase_order_id || null, billNo,
    loading: {
      loadingNo: p.loadingNo || h.loading_no || rows.map((r) => r.loading_record_no).filter(Boolean).join(", ") || null,
      loadingDate: p.loadingDate || String(h.loaded_at || "").slice(0, 10) || null,
      quantity: sum((r, rp) => n(rp.loadedQuantity || r.loaded_quantity)),
      grossWeight: sum((r, rp) => n(r.gross_weight || rp.grossWeight)),
      netWeight: sum((r, rp) => n(r.net_weight || rp.netWeight) || Math.max(0, n(r.gross_weight || rp.grossWeight) - n(r.tare_weight || rp.tareWeight))),
      blNumber: h.bl_number || p.blNumber || null,
      vessel: h.vessel_name || p.vesselName || null,
      vehicleNo: h.vehicle_no || null,
      containers: rows.map((r) => r.container_number || r.report_payload?.containerNumber).filter(Boolean),
      containerSize: h.container_type || null,
      portOfLoading: p.loadingPort || h.loading_location || null,
      portOfDischarge: p.receivingPort || h.receiving_location || null,
      goods: byName.size ? [...byName.values()] : null,
      parties: loadingPartiesOf(p),
    },
  };
}
