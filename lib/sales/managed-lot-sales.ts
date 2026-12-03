/**
 * Bridges the Sales Order wizard to the Goods Transfer Journal's lots.
 *
 * A Sales Order carries `managedLotId` (+ place) on each goods entry that was picked from a managed lot.
 *   - saving the draft (POST/PATCH)  → reserves exactly the committed goods lines (idempotent, resizable)
 *   - deleting the draft             → releases the reservations
 *   - final billing / dispatch       → deducts the reservation once (reserved → sold / exported)
 * Orders that never touched a managed lot are untouched (no extra queries beyond a form_data check).
 */
import { ApiClientError } from "@/lib/api/response";
import { getDbUrl, withLocalPg } from "@/lib/db/local-postgres";
import {
  finalizeSaleStock,
  releaseSaleReservations,
  syncSaleReservations,
  type SaleEntry,
} from "@/lib/services/goods-transfer-service";
import { journalSaleLinesOf, releaseJournalLinksForOrder, syncJournalLinksForOrder } from "@/lib/sales/journal-sale-lots";

import { hasUnsupportedMixedStock, indicatesManagedLot, managedLotPlace, managedPlaceKey } from "@/lib/sales/managed-lot-place";

const goodsOf = (formData: any): any[] => Array.isArray(formData?.goodsEntries) ? formData.goodsEntries : [];
const qty4 = (value: number) => Math.round(value * 10_000);
export function assertManagedLotSelections(formData: any) {
  const seen = new Set<string>();
  for (const line of goodsOf(formData)) {
    if (!indicatesManagedLot(line)) continue;
    const place = managedLotPlace(line);
    if (!place) throw new ApiClientError("Open Goods Entry and reselect the exact stock lot and location before saving or transferring this booking.", {
      status: 409, code: "MANAGED_LOT_RESELECT_REQUIRED",
    });
    const raw = line.qtyNo ?? line.quantity;
    const qty = Number(raw);
    const units = qty4(qty);
    const validInput = typeof raw === "number" || (typeof raw === "string" &&
      /^\+?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw.trim()) &&
      ((raw.trim().split(".")[1] || "").replace(/0+$/, "").length <= 4));
    if (!validInput || !Number.isSafeInteger(units) || units <= 0 || qty !== units / 10_000) {
      throw new ApiClientError("Enter a positive managed-stock quantity with no more than four decimal places.", {
        status: 409, code: "INVALID_MANAGED_LOT_QUANTITY",
      });
    }
    const key = managedPlaceKey(place);
    if (seen.has(key)) throw new ApiClientError("Use one goods line for each managed lot and exact location.", {
      status: 409, code: "DUPLICATE_MANAGED_LOT_PLACE",
    });
    seen.add(key);
  }
}

export function assertManagedSaleTransferStock(formData: any, localPosting: boolean) {
  assertManagedLotSelections(formData);
  if (hasUnsupportedMixedStock(goodsOf(formData), localPosting)) {
    throw new ApiClientError("Keep managed lots and physical warehouse, local, or in-transit stock in separate Sales Bookings before transferring.", {
      status: 409, code: "MANAGED_LEGACY_MIX_UNSUPPORTED",
    });
  }
}

export type ManagedSale = { mode: "local" | "export"; entries: SaleEntry[] };

export function extractManagedEntries(formData: any): ManagedSale {
  const form = formData?.form ?? {};
  const goods: any[] = Array.isArray(formData?.goodsEntries) ? formData.goodsEntries : [];
  const mode: "local" | "export" = form.saleMode === "export" || form.isExportSale ? "export" : "local";
  const entries: SaleEntry[] = goods.flatMap((g) => {
    const place = managedLotPlace(g);
    return place ? [{ ...place, qty: Number(g.qtyNo ?? g.quantity ?? 0) }] : [];
  });
  return { mode, entries };
}

export function usesManagedLots(formData: any) {
  return extractManagedEntries(formData).entries.length > 0;
}

function managedStorageUnavailable() {
  return new ApiClientError("Managed stock could not be reserved. Ask an authorized maintainer to check the booking system before retrying.", {
    status: 503, code: "MANAGED_RESERVATION_STORAGE_UNAVAILABLE",
  });
}

export function assertManagedReservationStorageConfigured(formData: any) {
  if (usesManagedLots(formData) && !getDbUrl()) throw managedStorageUnavailable();
}

/** Make the order's reservations match its committed goods lines. */
export async function reserveForOrder(o: {
  salesOrderId: string;
  salesOrderNo: string | null;
  formData: any;
  previousFormData?: any;
  countryId: string | null;
  userId: string | null;
}) {
  assertManagedLotSelections(o.formData);
  const next = extractManagedEntries(o.formData);
  const hadManaged = goodsOf(o.previousFormData).some(g => g?.managedLotId);
  const hasJournal = journalSaleLinesOf(o.formData).length > 0;
  const hadJournal = o.previousFormData ? journalSaleLinesOf(o.previousFormData).length > 0 : false;
  if (next.entries.length === 0 && !hadManaged && !hasJournal && !hadJournal) return [];
  // managed lots and Stock Journal lots are reserved in ONE transaction: a refusal of either saves nothing
  const out = await withLocalPg((sql) =>
    sql.begin(async (tx) => {
      const reservations =
        next.entries.length > 0 || hadManaged
          ? await syncSaleReservations(tx, {
              salesOrderId: o.salesOrderId,
              salesOrderNo: o.salesOrderNo,
              mode: next.mode,
              countryId: o.countryId,
              entries: next.entries,
              userId: o.userId,
            })
          : [];
      await syncJournalLinksForOrder(tx, { salesOrderId: o.salesOrderId, salesOrderNo: o.salesOrderNo, formData: o.formData });
      return reservations;
    }),
  );
  if (out === null && (next.entries.length > 0 || hadManaged)) throw managedStorageUnavailable();
  return out ?? [];
}

export async function releaseForOrder(o: { salesOrderId: string; formData: any; userId: string | null; reason: string }) {
  const managed = goodsOf(o.formData).some(g => g?.managedLotId);
  const n = await withLocalPg((sql) =>
    sql.begin(async (tx) => {
      const released = managed ? Number((await releaseSaleReservations(tx, o.salesOrderId, o.reason, o.userId)) ?? 0) : 0;
      const journal = await releaseJournalLinksForOrder(tx, o.salesOrderId);
      return released + journal;
    }),
  );
  return n ?? 0;
}

/**
 * An Export Sales Order that sells a managed lot must be complete before final billing / dispatch:
 * customer, destination country, rate + currency, payment and delivery terms, transport mode, and the
 * shipping/clearing branch or agent that will carry it.
 */
export function assertExportRequirements(formData: any) {
  const { mode, entries } = extractManagedEntries(formData);
  if (mode !== "export" || entries.length === 0) return;
  const f = formData?.form ?? {};
  const goods: any[] = (formData?.goodsEntries ?? []).filter((g: any) => g?.managedLotId);
  const missing: string[] = [];
  if (!String(f.customerAccountNo || f.customerAccountId || "").trim()) missing.push("customer account");
  if (!String(f.receivedCountry || "").trim()) missing.push("destination country");
  if (!String(f.salesCurrency || f.currencyType || "").trim()) missing.push("sale currency");
  if (goods.some((g) => !(Number(g.coursePrice) > 0))) missing.push("sale rate");
  if (!String(f.paymentType || "").trim()) missing.push("payment terms");
  if (!String(f.shippingMode || f.shipmentType || "").trim()) missing.push("transport mode (Sea / Road / Air / Train)");
  if (!String(f.transportAgent || f.receivedAgentName || "").trim()) missing.push("shipping/clearing branch or agent");
  if (missing.length) {
    throw new ApiClientError(`An export order needs: ${missing.join(", ")}.`, { status: 400, code: "EXPORT_INCOMPLETE" });
  }
}

/** Before posting money: every managed goods line must have its full quantity reserved, or nothing is posted. */
export async function assertReservationsReady(salesOrderId: string, formData: any, tx?: any) {
  assertManagedLotSelections(formData);
  const { entries, mode } = extractManagedEntries(formData);
  if (entries.length === 0) return;
  assertExportRequirements(formData);
  const need = new Map<string, number>();
  for (const e of entries) {
    const key = managedPlaceKey({ lotId: e.lotId, warehouseId: e.warehouseId ?? null, rack: e.rack ?? "", label: e.label ?? "" });
    need.set(key, (need.get(key) ?? 0) + qty4(e.qty));
  }
  const read = (sql: any) => sql`
    select lot_id, source_warehouse_id, source_rack_bin, source_location_label, qty, purpose
    from public.goods_transfers
    where sales_order_id = ${salesOrderId}::uuid and purpose in ('local_sale','export_customer') and status = 'confirmed'
    ${tx ? sql`for update` : sql``}
  `;
  const rows = tx ? await read(tx) : await withLocalPg(read);
  const expectedPurpose = mode === "export" ? "export_customer" : "local_sale";
  const have = new Map<string, number>();
  let wrongPurpose = false;
  for (const row of rows ?? []) {
    const key = managedPlaceKey({ lotId: row.lot_id, warehouseId: row.source_warehouse_id ?? null,
      rack: row.source_rack_bin ?? "", label: row.source_location_label ?? "" });
    have.set(key, (have.get(key) ?? 0) + qty4(Number(row.qty)));
    wrongPurpose ||= row.purpose !== expectedPurpose;
  }
  if (wrongPurpose || have.size !== need.size || [...need].some(([key, qty]) => have.get(key) !== qty)) {
    throw new ApiClientError("The exact lot and location are not fully reserved. Save the draft again before transfer.", {
      status: 409, code: "STOCK_NOT_RESERVED",
    });
  }
}

/** Final billing/dispatch: deduct the reserved stock exactly once (a repeat call is a no-op). */
export async function finalizeForOrder(o: { salesOrderId: string; salesOrderNo: string | null; userId: string | null }) {
  const done = await withLocalPg((sql) => sql.begin((tx) => finalizeSaleStock(tx, o)));
  return done ?? [];
}
