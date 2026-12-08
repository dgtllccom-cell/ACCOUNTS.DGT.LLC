/**
 * Local Purchase — Transfer & Verification: the second step (Loading → Warehouse / Export → Stock) and its reversal.
 * Reuses the Goods Transfer Journal (createTransfer / cancelTransfer); no financial posting is ever made here.
 * Every function takes an open transaction; the bill row is locked first, so two clicks or two users cannot move the same goods.
 */
import { ApiClientError } from "@/lib/api/response";
import { cancelTransfer, conflict, createTransfer, ensureLotsForPurchase, getJournal } from "@/lib/services/goods-transfer-service";
import { parseLoadingDetails } from "@/lib/purchases/local-purchase-destination";
import { EXPORT_PLACE_PREFIX, buildTransferFlow, receiveProblem, type ReceiveItem } from "@/lib/purchases/local-purchase-transfer-flow";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Tx = any;
const r4 = (v: number) => Math.round(v * 10000) / 10000;

export type ReceiveInput = {
  kind: "warehouse" | "stock" | "export";
  items: ReceiveItem[];
  netWt: number | null;
  date: string;
  note: string;
  warehouseId?: string | null;
  exportCountryId?: string | null;
  border?: string;
  truck?: string;
  key: string;
  userId: string;
};

async function lockBill(tx: Tx, purchaseId: string) {
  const [p] = await tx`select * from public.local_purchases where id = ${purchaseId}::uuid and deleted_at is null for update`;
  if (!p) throw new ApiClientError("Purchase not found.", { status: 404, code: "PURCHASE_NOT_FOUND" });
  return p;
}

/** Keeps the Warehouse / Export queue columns of the bill in step with what really moved. */
async function syncBillStatus(tx: Tx, purchaseId: string, userId: string) {
  const flow = buildTransferFlow((await getJournal(tx, purchaseId)) as never);
  const done = flow.stage === "complete";
  const wh = flow.stockQty > 0 ? (done ? "completed" : "in_progress") : null;
  const ex = flow.exportQty > 0 ? (done ? "completed" : "in_progress") : null;
  const now = new Date().toISOString();
  await tx`
    update public.local_purchases set
      warehouse_transfer_status = ${wh}, warehouse_transferred_at = ${wh === "completed" ? now : null},
      warehouse_transferred_by = ${wh === "completed" ? userId : null}::uuid,
      export_status = ${ex}, export_handover_at = ${ex === "completed" ? now : null},
      export_handover_by = ${ex === "completed" ? userId : null}::uuid, updated_at = ${now}
    where id = ${purchaseId}::uuid`;
}

export async function receiveGoods(tx: Tx, purchaseId: string, input: ReceiveInput) {
  const bill = await lockBill(tx, purchaseId);
  await ensureLotsForPurchase(tx, purchaseId, input.userId);

  // The same confirmation sent twice returns the first result instead of moving goods again.
  const dup = await tx`select id from public.goods_transfers where local_purchase_id = ${purchaseId}::uuid and transport->>'group' = ${input.key} limit 1`;
  if (dup[0]) return { transfers: [] as Tx[], replayed: true };

  const [lane] = await tx`
    select 1 as x from public.purchase_lane_loads
    where source_type = 'local_purchase' and source_id = ${purchaseId}::uuid and deleted_at is null and disposition_final = true limit 1`;
  if (lane) throw conflict("These goods were already delivered from the Purchase Transit Lane, so they cannot be received again here.", "LANE_DELIVERED");

  const flow = buildTransferFlow((await getJournal(tx, purchaseId)) as never);
  const problem = receiveProblem(flow, input.kind, input.items);
  if (problem) throw new ApiClientError(problem, { status: 422, code: "FLOW_REFUSED" });

  const warehouseId = input.kind === "stock" ? bill.warehouse_id : input.warehouseId;
  if (input.kind !== "export" && !warehouseId) {
    throw new ApiClientError(
      input.kind === "stock" ? "This bill has no warehouse recorded. Use Warehouse and select one." : "Select the warehouse.",
      { status: 422, code: "WAREHOUSE_REQUIRED" },
    );
  }

  let place: string | undefined;
  if (input.kind === "export") {
    const [c] = input.exportCountryId ? await tx`select name from public.countries where id = ${input.exportCountryId}::uuid and deleted_at is null` : [];
    if (!c) throw new ApiClientError("Select the country the goods are exported to.", { status: 422, code: "COUNTRY_REQUIRED" });
    if (!input.border?.trim() || !input.truck?.trim()) {
      throw new ApiClientError("Border / port and vehicle number are required for export.", { status: 422, code: "EXPORT_FIELDS_REQUIRED" });
    }
    place = `${EXPORT_PLACE_PREFIX}${c.name} — ${input.border.trim()}`;
  }

  const direct = flow.loaded <= 0;
  const bookNet = input.items.reduce((a, i) => a + i.qty * (flow.lots.find((l) => l.id === i.lotId)?.netPerUnit ?? 0), 0);
  const transfers: Tx[] = [];
  for (const item of input.items) {
    const lot = flow.lots.find((l) => l.id === item.lotId)!;
    const common = {
      lotId: lot.id,
      source: { warehouseId: lot.source.warehouseId, label: lot.source.label, rack: lot.source.rack },
      notes: input.note,
      userId: input.userId,
    };
    const meta = { group: input.key, date: input.date, direct, truck: input.truck?.trim() || null };
    if (item.qty > 0) {
      const expected = item.qty * lot.netPerUnit;
      // The weighed total is shared over the lines by their booked weight.
      const netWt = input.netWt != null && bookNet > 0 ? r4((expected / bookNet) * input.netWt) : r4(expected);
      const res = await createTransfer(tx, {
        ...common,
        purpose: input.kind === "export" ? "hold" : "own_warehouse",
        qty: item.qty,
        idempotencyKey: input.key,
        flow: input.kind,
        dest: input.kind === "export" ? { countryId: input.exportCountryId } : { warehouseId },
        transport: { ...meta, netWt, expectedNetWt: r4(expected), ...(place ? { place, border: input.border?.trim() } : {}) },
      });
      transfers.push(res.transfer);
    }
    if (item.shortQty > 0) {
      const res = await createTransfer(tx, { ...common, purpose: "hold", qty: item.shortQty, idempotencyKey: `${input.key}:short`, flow: "shortage", transport: meta });
      transfers.push(res.transfer);
    }
  }
  await syncBillStatus(tx, purchaseId, input.userId);
  return { transfers, replayed: false };
}

/** Reverses one confirmation (all its goods lines, with its shortage) back to Loading. */
export async function reverseReceive(tx: Tx, purchaseId: string, transferId: string, o: { reason: string; userId: string }) {
  await lockBill(tx, purchaseId);
  const [t] = await tx`select id, transport from public.goods_transfers where id = ${transferId}::uuid and local_purchase_id = ${purchaseId}::uuid`;
  if (!t?.transport?.group) throw new ApiClientError("Transfer not found.", { status: 404, code: "TRANSFER_NOT_FOUND" });
  const rows = await tx`
    select id from public.goods_transfers where local_purchase_id = ${purchaseId}::uuid and transport->>'group' = ${t.transport.group}
      and status not in ('cancelled', 'returned') order by created_at`;
  if (!rows.length) throw conflict("This transfer was already reversed.", "ALREADY_REVERSED");
  for (const r of rows) await cancelTransfer(tx, r.id, o);
  await syncBillStatus(tx, purchaseId, o.userId);
  return { reversed: rows.map((r: Tx) => r.id) };
}

/** Reverses the LAST loading entry while its goods are still on the truck. The entry stays on the bill as reversed history. */
export async function reverseLoading(tx: Tx, purchaseId: string, entryId: string, o: { reason: string; userId: string }) {
  const bill = await lockBill(tx, purchaseId);
  const details = parseLoadingDetails(bill.loading_details);
  const entries: Tx[] = Array.isArray(details.entries) ? details.entries : [];
  const last = entries[entries.length - 1];
  if (!last || last.id !== entryId) throw conflict("Only the last loading entry can be reversed.", "NOT_LAST_LOADING");
  const flow = buildTransferFlow((await getJournal(tx, purchaseId)) as never);
  if (Number(last.loadedQuantity) > flow.onTruck + 0.00005) throw conflict("These goods already left Loading. Reverse the later transfer first.", "ALREADY_MOVED");
  const [lane] = await tx`select 1 as x from public.purchase_lane_loads where source_type = 'local_purchase' and source_id = ${purchaseId}::uuid and deleted_at is null limit 1`;
  if (lane) throw conflict("This loading is already in the Purchase Transit Lane and cannot be reversed here.", "IN_LANE");

  const rest = entries.slice(0, -1);
  const loaded = r4(rest.reduce((a, e) => a + Number(e.loadedQuantity ?? 0), 0));
  details.entries = rest;
  details.cumulativeLoadedQuantity = loaded;
  details.remainingQuantity = r4(Math.max(0, flow.purchased - loaded));
  details.reversedEntries = [
    ...(Array.isArray(details.reversedEntries) ? details.reversedEntries : []),
    { ...last, reversedAt: new Date().toISOString(), reversedBy: o.userId, reason: o.reason },
  ];
  await tx`
    update public.local_purchases set loading_details = ${tx.json(details)}, loading_status = ${rest.length ? "partial" : null},
      loading_completed_at = null, loading_completed_by = null, updated_at = now()
    where id = ${purchaseId}::uuid`;
  return { reversed: [entryId] };
}
