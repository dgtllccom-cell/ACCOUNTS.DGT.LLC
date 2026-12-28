/**
 * Real available-stock resolver for the Sales Order wizard's "Sale Source / Lot Selection".
 * Replaces the former hard-coded MOCK_SALE_LOTS / MOCK_LOT_DEDUCTIONS.
 *
 * Sources (match SALE_SOURCE_OPTIONS in the wizard):
 *   booking     → purchase_orders goods lines (a fresh booking sale off an existing PO)
 *   in_transit  → purchase_loading_records that are loaded / on-route (not yet received)
 *   local       → local_purchases stock in this branch
 *   warehouse   → product_inventory_balances with quantity_available > 0
 *   endorse     → stock_movements of an endorsement type (none seeded on DEV → empty, honest)
 *
 * Country / branch scoped from the session (super_admin = all). goods_name is localised.
 */
import type { ErpSession } from "@/lib/auth/session";
import { withLocalPg } from "@/lib/db/local-postgres";
import { localizeRecordNames } from "@/lib/i18n/localize-records";
import type { SupportedLanguage } from "@/lib/i18n/languages";

/** warehouse_all = managed lots + warehouse balances + local purchases; export_all = loaded / on-route goods + endorsed stock (one request each for the Select Stock panel) */
export type SaleSource = "booking" | "in_transit" | "local" | "warehouse" | "endorse" | "stock" | "lot" | "warehouse_all" | "export_all" | "journal";
export const SALE_SOURCES: SaleSource[] = ["booking", "in_transit", "local", "warehouse", "endorse", "stock", "lot", "warehouse_all", "export_all", "journal"];

export interface AvailableLot {
  id?: string;
  lotNo: string;
  source: SaleSource;
  goodsId: string | null;
  goodsName: string;
  brand: string;
  size: string;
  origin: string;
  hsCode: string;
  qtyName: string;
  availableQty: number;
  qtyKgs: number;
  emptyKgs: number;
  netWeight: number;
  location: string;
  branchName?: string;
  branchId?: string | null;
  warehouseName?: string;
  warehouseId?: string | null;
  countryId?: string | null;
  stockRef: string;
  containerNo: string | null;
  currencyType: string;
  exchangeRate: number;
  coursePrice: number;
  status: string;
  /** Set for lots managed by the Goods Transfer Journal: the permanent lot identity + the exact stock place. */
  lotId?: string;
  lotRef?: string;
  rackBin?: string;
  placeLabel?: string;
  purchaseId?: string;
  purchaseAccountName?: string;
  purchaseAccountNo?: string;
  unitCost?: number;
  landedUnitCost?: number;
  costCurrency?: string;
  /** Stock record quantity before sales bookings, total weight (KG), quantity already booked for sale, and what may still be sold. */
  totalQty?: number;
  totalWeight?: number;
  soldQty?: number;
  /** open sales bookings that took quantity from this lot, e.g. "SO-00000007 (440)" */
  soldOn?: string;
  remainingQty?: number;
  /** KG of ONE unit (carton / bag …) of this stock, when the stock record knows it — the Local Sales form fills weights from it. */
  grossPerUnit?: number;
  netPerUnit?: number;
  /** Managed lots: quantity bought, quantity still available in the whole lot, and quantity held by reservations / loading. */
  lotQtyPurchased?: number;
  lotAvailableQty?: number;
  lotHeldQty?: number;
}

const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

function scopeClause(sql: any, session: ErpSession) {
  if (session.isSuperAdmin) return sql`true`;
  const co = session.countryIds ?? [];
  const cb = session.countryBranchIds ?? [];
  const ci = session.cityBranchIds ?? [];
  return sql`(
    (country_id IS NULL AND country_branch_id IS NULL AND city_branch_id IS NULL)
    OR country_id = ANY(${co}::uuid[])
    OR country_branch_id = ANY(${cb}::uuid[])
    OR city_branch_id = ANY(${ci}::uuid[])
  )`;
}

function scopeClauseFor(sql: any, session: ErpSession, alias: string) {
  if (session.isSuperAdmin) return sql`true`;
  const co = session.countryIds ?? [];
  const cb = session.countryBranchIds ?? [];
  const ci = session.cityBranchIds ?? [];
  const a = sql.unsafe(alias);
  return sql`(
    (${a}.country_id IS NULL AND ${a}.country_branch_id IS NULL AND ${a}.city_branch_id IS NULL)
    OR ${a}.country_id = ANY(${co}::uuid[])
    OR ${a}.country_branch_id = ANY(${cb}::uuid[])
    OR ${a}.city_branch_id = ANY(${ci}::uuid[])
  )`;
}

export async function listAvailableLots(
  session: ErpSession,
  opts: {
    source: SaleSource;
    q?: string | null;
    goodsName?: string | null;
    goodsId?: string | null;
    lotId?: string | null;
    lang?: SupportedLanguage;
    limit?: number;
    /** a sales order being edited: its own bookings are not counted as sold */
    excludeOrderId?: string | null;
  },
): Promise<AvailableLot[]> {
  const source = opts.source;
  const lang = opts.lang ?? "en";
  const limit = Math.min(opts.limit ?? 300, 1000);
  const needle = (opts.q ?? "").trim().toLowerCase();

  const lots = await withLocalPg(async (sql) => {
    const scope = scopeClause(sql, session);
    const out: AvailableLot[] = [];

    const fetchWarehouseLots = async () => {
      const rows = (await sql`
        SELECT pib.id, pib.product_id AS goods_id, pib.quantity_available, pib.quantity_on_hand,
               pib.warehouse_id, pib.city_branch_id, pib.country_id,
               g.goods_name, g.chs_code, w.warehouse_name, w.warehouse_code,
               cb.name as branch_name,
               GREATEST(0, coalesce(pib.quantity_available, pib.quantity_on_hand, 0) - coalesce((
                 SELECT sum(ls.qty) FROM public.lot_stock ls JOIN public.purchase_lots pl ON pl.id = ls.lot_id
                 WHERE pl.goods_id = pib.product_id AND ls.warehouse_id = pib.warehouse_id AND ls.state = 'available'), 0)) AS legacy_available
        FROM public.product_inventory_balances pib
        LEFT JOIN public.goods g ON g.id = pib.product_id
        LEFT JOIN public.warehouses w ON w.id = pib.warehouse_id
        LEFT JOIN public.city_branches cb ON cb.id = pib.city_branch_id
        WHERE ${scopeClauseFor(sql, session, "pib")} AND g.deleted_at IS NULL
          AND GREATEST(0, coalesce(pib.quantity_available, pib.quantity_on_hand, 0) - coalesce((
                 SELECT sum(ls.qty) FROM public.lot_stock ls JOIN public.purchase_lots pl ON pl.id = ls.lot_id
                 WHERE pl.goods_id = pib.product_id AND ls.warehouse_id = pib.warehouse_id AND ls.state = 'available'), 0)) > 0
        ORDER BY pib.updated_at DESC
        LIMIT ${limit}
      `) as unknown as any[];
      for (const r of rows) {
        out.push({
          id: r.id,
          lotNo: `WH-${String(r.id).slice(0, 8)}`,
          source: "warehouse",
          goodsId: r.goods_id ?? null,
          goodsName: r.goods_name ?? "",
          brand: "",
          size: "",
          origin: "",
          hsCode: r.chs_code ?? "",
          qtyName: "BAGS",
          availableQty: n(r.legacy_available),
          qtyKgs: 0,
          emptyKgs: 0,
          netWeight: 0,
          location: r.warehouse_name || "Warehouse",
          branchName: r.branch_name || "Main Branch",
          branchId: r.city_branch_id ?? null,
          warehouseName: r.warehouse_name || "Warehouse",
          warehouseId: r.warehouse_id ?? null,
          countryId: r.country_id ?? null,
          stockRef: r.warehouse_code || `WH-${String(r.id).slice(0, 8)}`,
          containerNo: null,
          currencyType: "USD",
          exchangeRate: 1,
          coursePrice: 0,
          status: "Warehouse available",
        });
      }
    };

    const fetchLocalLots = async () => {
      const rows = (await sql`
        SELECT lp.id, lp.goods_id, lp.goods_name, lp.brand, lp.size, lp.quantity_name, lp.numbers, lp.net_weight,
               lp.empty_kgs, lp.quantity_kgs, lp.purchase_rate, lp.purchase_currency, lp.exchange_rate, lp.total_gross_weight,
               lp.warehouse_name, lp.lot_no, lp.manual_bill_no, lp.status, lp.origin_country_name,
               lp.city_branch_id, lp.country_id, lp.purchase_account_no, lp.supplier_name,
               cb.name as branch_name
        FROM public.local_purchases lp
        LEFT JOIN public.city_branches cb ON cb.id = lp.city_branch_id
        WHERE ${scopeClauseFor(sql, session, "lp")} AND lp.deleted_at IS NULL
          AND coalesce(lp.status,'') NOT IN ('sold','consumed','cancelled')
          AND coalesce(lp.numbers, 0) > 0
          AND NOT EXISTS (SELECT 1 FROM public.purchase_lots pl WHERE pl.local_purchase_id = lp.id)
        ORDER BY lp.created_at DESC
        LIMIT ${limit}
      `) as unknown as any[];
      for (const r of rows) {
        out.push({
          id: r.id,
          lotNo: r.lot_no || `LP-${String(r.id).slice(0, 8)}`,
          source: "local",
          goodsId: r.goods_id ?? null,
          goodsName: r.goods_name ?? "",
          brand: r.brand ?? "",
          size: r.size ?? "",
          origin: r.origin_country_name ?? "",
          hsCode: "",
          qtyName: r.quantity_name ?? "BAGS",
          availableQty: n(r.numbers),
          qtyKgs: n(r.quantity_kgs),
          emptyKgs: n(r.empty_kgs),
          netWeight: n(r.net_weight),
          netPerUnit: n(r.numbers) > 0 ? n(r.net_weight) / n(r.numbers) : 0,
          grossPerUnit: n(r.numbers) > 0 ? (n(r.total_gross_weight) || n(r.net_weight)) / n(r.numbers) : 0,
          location: r.warehouse_name || "Local Purchase Stock",
          branchName: r.branch_name || "Local Branch",
          branchId: r.city_branch_id ?? null,
          warehouseName: r.warehouse_name || "Local Stock",
          warehouseId: null,
          countryId: r.country_id ?? null,
          stockRef: r.manual_bill_no || r.lot_no || `LP-${String(r.id).slice(0, 8)}`,
          containerNo: null,
          currencyType: r.purchase_currency ?? "USD",
          exchangeRate: n(r.exchange_rate) || 1,
          coursePrice: n(r.purchase_rate),
          status: r.status || "Local stock",
          purchaseAccountName: r.supplier_name || undefined,
          purchaseAccountNo: r.purchase_account_no || undefined,
        });
      }
    };

    const fetchTransitLots = async () => {
      const rows = (await sql`
        SELECT plr.id, plr.loading_record_no, plr.purchase_order_no, plr.container_number, plr.loading_location,
               plr.receiving_location, plr.shipment_status, plr.purchase_currency, plr.exchange_rate,
               plr.loaded_quantity, plr.total_quantity, plr.received_quantity, plr.report_payload,
               plr.city_branch_id, plr.country_id,
               cb.name as branch_name,
               (SELECT string_agg(DISTINCT nullif(btrim(e.value->>'goodsName'), ''), ', ')
                FROM public.purchase_orders po, jsonb_array_elements(CASE WHEN jsonb_typeof(po.form_data->'goodsEntries') = 'array' THEN po.form_data->'goodsEntries' ELSE '[]'::jsonb END) e
                WHERE po.id = plr.purchase_order_id) as bill_goods
        FROM public.purchase_loading_records plr
        LEFT JOIN public.city_branches cb ON cb.id = plr.city_branch_id
        WHERE ${scope}
          AND plr.loading_status = 'loaded'
          AND coalesce(plr.shipment_status,'') NOT IN ('received','local-sale')
        ORDER BY plr.created_at DESC
        LIMIT ${limit}
      `) as unknown as any[];
      for (const r of rows) {
        const entries: any[] = r.report_payload?.goodsEntries ?? [];
        const remain = n(r.loaded_quantity) - n(r.received_quantity);
        if (entries.length) {
          entries.forEach((e: any, idx: number) => {
            out.push({
              id: r.id,
              lotNo: `${r.loading_record_no}#${idx + 1}`,
              source: "in_transit",
              goodsId: e.goodsId ?? null,
              goodsName: e.goodsName ?? e.item ?? "",
              brand: e.brand ?? "",
              size: e.size ?? "",
              origin: e.origin ?? "",
              hsCode: e.hsCode ?? "",
              qtyName: e.qtyName ?? e.unitName ?? "BAGS",
              availableQty: n(e.qtyNo ?? e.quantity),
              qtyKgs: n(e.qtyKgs),
              emptyKgs: n(e.emptyKgs),
              netWeight: n(e.netWeight),
              location: `In Transit — ${r.loading_location || r.receiving_location || ""}`.trim(),
              branchName: r.branch_name || "Transit Branch",
              branchId: r.city_branch_id ?? null,
              warehouseName: r.receiving_location || "In-Transit",
              warehouseId: null,
              countryId: r.country_id ?? null,
              stockRef: r.loading_record_no,
              containerNo: r.container_number ?? null,
              currencyType: e.currency ?? r.purchase_currency ?? "USD",
              exchangeRate: n(e.exchangeRate ?? r.exchange_rate) || 1,
              coursePrice: n(e.coursePrice),
              status: r.shipment_status || "Loaded / On route",
            });
          });
        } else {
          out.push({
            id: r.id,
            lotNo: r.loading_record_no,
            source: "in_transit",
            goodsId: null,
            goodsName: r.report_payload?.goodsName || r.bill_goods || (r.purchase_order_no ? `PO ${r.purchase_order_no}` : r.loading_record_no),
            brand: "",
            size: "",
            origin: "",
            hsCode: "",
            qtyName: "BAGS",
            availableQty: remain > 0 ? remain : n(r.loaded_quantity),
            qtyKgs: 0,
            emptyKgs: 0,
            netWeight: 0,
            location: `In Transit — ${r.loading_location || r.receiving_location || ""}`.trim(),
            branchName: r.branch_name || "Transit Branch",
            branchId: r.city_branch_id ?? null,
            warehouseName: r.receiving_location || "In-Transit",
            warehouseId: null,
            countryId: r.country_id ?? null,
            stockRef: r.loading_record_no,
            containerNo: r.container_number ?? null,
            currencyType: r.purchase_currency ?? "USD",
            exchangeRate: n(r.exchange_rate) || 1,
            coursePrice: 0,
            status: r.shipment_status || "Loaded / On route",
          });
        }
      }
    };

    // Stock Journal: confirmed allocations that are not yet reserved by a booking. A booking that picks one splits the sold
    // quantity off it and reserves it (journal-sale-lots.ts); the rest stays listed with the remaining quantity.
    const fetchJournalLots = async () => {
      const rows = (await sql`
        SELECT jt.id, jt.transfer_no, jt.quantity, jt.unit, jt.goods_id, jt.warehouse_id, jt.destination_type, jt.country_id, jt.city_branch_id,
               g.goods_name, g.chs_code, w.warehouse_name, w.warehouse_code, cb.name as branch_name
        FROM public.journal_stock_transfers jt
        LEFT JOIN public.goods g ON g.id = jt.goods_id
        LEFT JOIN public.warehouses w ON w.id = jt.warehouse_id
        LEFT JOIN public.city_branches cb ON cb.id = jt.city_branch_id
        WHERE ${scopeClauseFor(sql, session, "jt")} AND jt.deleted_at IS NULL AND g.deleted_at IS NULL
          AND jt.status = 'confirmed' AND jt.quantity > 0
          AND jt.destination_type IN ('warehouse', 'local_sales')
          AND ((jt.reserved = false AND jt.sales_order_id IS NULL)
               ${opts.excludeOrderId ? sql`OR jt.sales_order_id = ${opts.excludeOrderId}::uuid` : sql``})
        ORDER BY jt.confirmed_at ASC, jt.transfer_no
        LIMIT ${limit}
      `) as unknown as any[];
      for (const r of rows) {
        out.push({
          id: r.id,
          lotNo: r.transfer_no,
          source: "journal",
          goodsId: r.goods_id ?? null,
          goodsName: r.goods_name ?? "",
          brand: "",
          size: "",
          origin: "",
          hsCode: r.chs_code ?? "",
          qtyName: r.unit && r.unit !== "KG" ? r.unit : "BAGS",
          availableQty: n(r.quantity),
          qtyKgs: 0,
          emptyKgs: 0,
          netWeight: 0,
          location: r.warehouse_name || "Stock Journal",
          branchName: r.branch_name || "",
          branchId: r.city_branch_id ?? null,
          warehouseName: r.warehouse_name || "Stock Journal",
          warehouseId: r.warehouse_id ?? null,
          countryId: r.country_id ?? null,
          stockRef: r.transfer_no,
          containerNo: null,
          currencyType: "USD",
          exchangeRate: 1,
          coursePrice: 0,
          status: "Confirmed stock",
        });
      }
    };

    const fetchManagedLots = async () => {
      const rows = (await sql`
        SELECT l.id AS lot_id, l.lot_ref, l.goods_id, l.goods_name, l.brand, l.size, l.origin, l.unit_name, l.net_weight_kg, l.qty_purchased,
               l.original_cost, l.unit_cost, l.currency_code, l.country_id, l.city_branch_id, l.local_purchase_id,
               s.warehouse_id, s.location_label, s.rack_bin, s.qty, lp.purchase_account_no, lp.supplier_name,
               lp.total_gross_weight AS lp_gross, lp.numbers AS lp_numbers,
               (SELECT coalesce(sum(x.qty), 0) FROM public.lot_stock x WHERE x.lot_id = l.id AND x.state = 'available') AS lot_available,
               (SELECT coalesce(sum(x.qty), 0) FROM public.lot_stock x WHERE x.lot_id = l.id AND x.state IN ('reserved', 'loading', 'in_transit')) AS lot_held,
               w.warehouse_name, w.warehouse_code, cb.name AS branch_name, g.chs_code
        FROM public.purchase_lots l
        JOIN public.lot_stock s ON s.lot_id = l.id AND s.state = 'available' AND s.qty > 0
        LEFT JOIN public.local_purchases lp ON lp.id = l.local_purchase_id AND lp.deleted_at IS NULL AND ${scopeClauseFor(sql, session, "lp")}
        LEFT JOIN public.warehouses w ON w.id = s.warehouse_id
        LEFT JOIN public.city_branches cb ON cb.id = l.city_branch_id
        LEFT JOIN public.goods g ON g.id = l.goods_id
        WHERE ${scopeClauseFor(sql, session, "l")} AND l.status = 'active'
          ${opts.lotId ? sql`AND l.id = ${opts.lotId}::uuid` : sql``}
        ORDER BY l.created_at DESC, l.lot_ref
        LIMIT ${limit}
      `) as unknown as any[];
      for (const r of rows) {
        const whLabel = r.warehouse_name || r.location_label || "Purchase location";
        const place = [r.warehouse_code || r.location_label || "", r.rack_bin ? `/${r.rack_bin}` : ""].join("");
        const qty = n(r.qty_purchased) || 1;
        out.push({
          id: `${r.lot_id}|${r.warehouse_id ?? "-"}|${r.rack_bin ?? ""}|${r.location_label ?? ""}`,
          lotNo: place ? `${r.lot_ref}@${place}` : r.lot_ref,
          source: "lot",
          goodsId: r.goods_id ?? null,
          goodsName: r.goods_name ?? "",
          brand: r.brand ?? "",
          size: r.size ?? "",
          origin: r.origin ?? "",
          hsCode: r.chs_code ?? "",
          qtyName: r.unit_name ?? "BAGS",
          availableQty: n(r.qty),
          qtyKgs: n(r.net_weight_kg) / qty,
          emptyKgs: 0,
          netWeight: (n(r.net_weight_kg) / qty) * n(r.qty),
          netPerUnit: n(r.net_weight_kg) / qty,
          lotQtyPurchased: n(r.qty_purchased),
          lotAvailableQty: n(r.lot_available),
          lotHeldQty: n(r.lot_held),
          grossPerUnit: n(r.lp_gross) > 0 && n(r.lp_numbers) > 0 ? n(r.lp_gross) / n(r.lp_numbers) : n(r.net_weight_kg) / qty,
          location: whLabel + (r.rack_bin ? ` / ${r.rack_bin}` : ""),
          branchName: r.branch_name || "",
          branchId: r.city_branch_id ?? null,
          warehouseName: whLabel,
          warehouseId: r.warehouse_id ?? null,
          countryId: r.country_id ?? null,
          stockRef: r.lot_ref,
          containerNo: null,
          currencyType: r.currency_code ?? "USD",
          exchangeRate: 1,
          coursePrice: 0,
          status: "Lot available",
          lotId: r.lot_id,
          lotRef: r.lot_ref,
          rackBin: r.rack_bin ?? "",
          placeLabel: r.location_label ?? "",
          purchaseId: r.local_purchase_id,
          purchaseAccountName: r.supplier_name || undefined,
          purchaseAccountNo: r.purchase_account_no || undefined,
          unitCost: n(r.original_cost) / qty,
          landedUnitCost: n(r.unit_cost),
          costCurrency: r.currency_code ?? "",
        });
      }
    };

    const fetchEndorseLots = async () => {
      const rows = (await sql`
        SELECT sm.id, sm.goods_id, sm.quantity, sm.reference_no, sm.unit_cost,
               g.goods_name, g.chs_code, w.warehouse_name,
               cb.name as branch_name
        FROM public.stock_movements sm
        LEFT JOIN public.goods g ON g.id = sm.goods_id
        LEFT JOIN public.warehouses w ON w.id = sm.warehouse_id
        LEFT JOIN public.city_branches cb ON cb.id = sm.city_branch_id
        WHERE ${scope} AND sm.deleted_at IS NULL
          AND lower(sm.movement_type) LIKE '%endors%'
        ORDER BY sm.created_at DESC
        LIMIT ${limit}
      `) as unknown as any[];
      for (const r of rows) {
        out.push({
          lotNo: r.reference_no || `END-${String(r.id).slice(0, 8)}`,
          source,
          goodsId: r.goods_id ?? null,
          goodsName: r.goods_name ?? "",
          brand: "",
          size: "",
          origin: "",
          hsCode: r.chs_code ?? "",
          qtyName: "BAGS",
          availableQty: n(r.quantity),
          qtyKgs: 0,
          emptyKgs: 0,
          netWeight: 0,
          location: r.warehouse_name || "Endorse Stock",
          branchName: r.branch_name || "Endorse Branch",
          warehouseName: r.warehouse_name || "Endorse Stock",
          stockRef: r.reference_no || `END-${String(r.id).slice(0, 8)}`,
          containerNo: null,
          currencyType: "USD",
          exchangeRate: 1,
          coursePrice: n(r.unit_cost),
          status: "Endorsed / sellable",
        });
      }
    };

    if (source === "journal") {
      await fetchJournalLots();
    } else if (source === "lot") {
      await fetchManagedLots();
    } else if (source === "warehouse_all") {
      await fetchManagedLots();
      await fetchWarehouseLots();
      await fetchLocalLots();
    } else if (source === "export_all") {
      await fetchTransitLots();
      await fetchEndorseLots();
    } else if (source === "stock") {
      await fetchManagedLots();
      await fetchWarehouseLots();
      await fetchLocalLots();
      await fetchTransitLots();
    } else if (source === "booking") {
      const rows = (await sql`
        SELECT id, purchase_order_no, currency_code, exchange_rate, form_data,
               coalesce((SELECT sum(l.loaded_quantity) FROM public.purchase_loading_records l WHERE l.purchase_order_id = purchase_orders.id AND l.deleted_at IS NULL), 0) AS loaded_qty
        FROM public.purchase_orders
        WHERE ${scope}
          AND deleted_at IS NULL
          AND (jsonb_typeof(form_data->'goodsEntries') = 'array'
               OR jsonb_typeof(form_data->'form'->'goodsEntries') = 'array')
        ORDER BY created_at DESC
        LIMIT ${limit}
      `) as unknown as any[];
      for (const r of rows) {
        const entries = r.form_data?.goodsEntries ?? r.form_data?.form?.goodsEntries ?? [];
        const purchaseForm = r.form_data?.form ?? r.form_data;
        // Booking stock = booked − loaded (what has been loaded has moved on to Transit / Export stock)
        const bookedTotal = entries.reduce((sum: number, e: any) => sum + n(e.qtyNo ?? e.quantity), 0);
        const loadedShare = bookedTotal > 0 ? Math.min(1, n(r.loaded_qty) / bookedTotal) : 0;
        entries.forEach((e: any, idx: number) => {
          out.push({
            lotNo: `${r.purchase_order_no}#${idx + 1}`,
            source,
            goodsId: e.goodsId ?? null,
            goodsName: e.goodsName ?? e.item ?? "",
            brand: e.brand ?? "",
            size: e.size ?? "",
            origin: e.origin ?? "",
            hsCode: e.hsCode ?? "",
            qtyName: e.qtyName ?? e.unitName ?? "BAGS",
            availableQty: Math.max(0, n(e.qtyNo ?? e.quantity) * (1 - loadedShare)),
            qtyKgs: n(e.qtyKgs),
            emptyKgs: n(e.emptyKgs),
            netWeight: n(e.netWeight) * (1 - loadedShare),
            location: "Purchase Booking",
            branchName: "Booking Origin",
            warehouseName: "Purchase Booking",
            stockRef: r.purchase_order_no,
            containerNo: null,
            currencyType: e.currency ?? e.currencyType ?? r.currency_code ?? "USD",
            exchangeRate: n(e.exchangeRate ?? r.exchange_rate) || 1,
            coursePrice: n(e.coursePrice),
            status: "Ready for booking",
            purchaseAccountName: purchaseForm?.purchaseAccountName || undefined,
            purchaseAccountNo: purchaseForm?.purchaseAccountNo || undefined,
          });
        });
      }
    } else if (source === "in_transit") {
      await fetchTransitLots();
    } else if (source === "local") {
      await fetchLocalLots();
    } else if (source === "warehouse") {
      await fetchWarehouseLots();
    } else if (source === "endorse") {
      await fetchEndorseLots();
    }
    return out;
  });

  let result = (lots ?? []).filter((l) => l.goodsName && l.availableQty > 0);

  if (opts.goodsName) {
    const target = opts.goodsName.trim().toLowerCase();
    result = result.filter(
      (l) => l.goodsName.toLowerCase().includes(target) || target.includes(l.goodsName.toLowerCase()),
    );
  }

  if (opts.goodsId) {
    result = result.filter((l) => l.goodsId === opts.goodsId);
  }

  if (needle) {
    result = result.filter((l) =>
      [l.lotNo, l.goodsName, l.location, l.branchName, l.warehouseName, l.stockRef, l.status]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle),
    );
  }

  // localise goods_name for lots that carry a real goods_id
  const withId = result.filter((l) => l.goodsId);
  if (withId.length) {
    const localized = await localizeRecordNames(
      withId.map((l) => ({ id: l.goodsId as string, goods_name: l.goodsName })),
      "goods",
      "goods_name",
      lang,
    ).catch(() => null);
    if (localized) {
      const byId = new Map(localized.map((r: any) => [r.id, r.goods_name]));
      result = result.map((l) => (l.goodsId && byId.has(l.goodsId) ? { ...l, goodsName: byId.get(l.goodsId) as string } : l));
    }
  }

  result = await attachSoldQuantities(result, opts.excludeOrderId ?? null);
  return result.slice(0, limit);
}


/** KG of a whole stock record: its own net weight when it has one, else quantity × (KG per unit − empty KG). */
function totalWeightOf(lot: AvailableLot, qty: number): number {
  if (lot.netWeight > 0) return lot.netWeight;
  return lot.qtyKgs > 0 ? Math.max(0, qty * (lot.qtyKgs - lot.emptyKgs)) : 0;
}

/**
 * Quantity of each lot already booked for sale (open sales bookings: not cancelled / rejected / delivered, optionally not the order being
 * edited), read from the goods lines the Sales wizard saves (stockLotNo). Summed across every branch — a lot cannot be oversold just because
 * another branch took the booking.
 */
export async function getBookedQuantities(lotNos: string[], excludeOrderId: string | null = null): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const refs = [...new Set(lotNos.filter(Boolean))];
  if (!refs.length) return out;
  const rows = await withLocalPg(async (sql) => (await sql`
    WITH so AS (
      SELECT id, CASE jsonb_typeof(form_data) WHEN 'string' THEN (form_data #>> '{}')::jsonb ELSE form_data END AS fd
      FROM public.sales_orders
      WHERE deleted_at IS NULL
        AND coalesce(sales_status::text, '') NOT IN ('cancelled', 'rejected')
        AND coalesce(delivery_status::text, '') NOT IN ('delivered', 'cancelled', 'issued', 'dispatched')
        ${excludeOrderId ? sql`AND id <> ${excludeOrderId}::uuid` : sql``}
    )
    SELECT coalesce(ge->>'stockLotNo', ge->>'lotNo', '') AS lot_no,
           sum(CASE WHEN ge->>'qtyNo' ~ '^[0-9]+([.][0-9]+)?$' THEN (ge->>'qtyNo')::numeric ELSE 0 END) AS qty
    FROM so, jsonb_array_elements(CASE WHEN jsonb_typeof(so.fd->'goodsEntries') = 'array' THEN so.fd->'goodsEntries' ELSE '[]'::jsonb END) ge
    WHERE coalesce(ge->>'stockLotNo', ge->>'lotNo', '') = ANY(${refs}::text[])
      -- Stock Journal lines are held by their own reservation (journal-sale-lots.ts), never counted here as well
      AND coalesce(ge->>'saleSource', ge->>'stockSource', '') <> 'journal'
      -- a posted sale from warehouse / local / in-transit stock has already left the physical balance at transfer
      -- (transfer sets form.stockDeducted), so counting it here too would subtract it twice
      AND NOT (coalesce(ge->>'saleSource', ge->>'stockSource', '') IN ('warehouse', 'local', 'in_transit')
               AND coalesce(so.fd->'form'->>'stockDeducted', '') = 'true')
    GROUP BY 1
  `) as unknown as Array<{ lot_no: string; qty: string }>);
  for (const r of rows ?? []) out.set(r.lot_no, n(r.qty));
  return out;
}

/**
 * Total / sold / remaining of one stock row. A managed lot only leaves "available" when a booking reserves it, so a booking that
 * has not reserved yet (a draft) is still subtracted here — otherwise the same cartons could be sold twice.
 */
export function lotRowQuantities(lot: Pick<AvailableLot, "source" | "availableQty" | "lotQtyPurchased" | "lotAvailableQty" | "lotHeldQty">, booked: number) {
  if (lot.source === "lot" && (lot.lotQtyPurchased ?? 0) > 0) {
    const unreserved = Math.max(0, booked - (lot.lotHeldQty ?? 0));
    const remaining = Math.max(0, lot.availableQty - unreserved);
    const total = lot.lotQtyPurchased as number;
    const sold = Math.min(total, Math.max(0, total - (lot.lotAvailableQty ?? lot.availableQty) + unreserved));
    return { total, sold, remaining };
  }
  const netted = lot.source === "lot" || lot.source === "journal";
  return {
    total: netted ? lot.availableQty + booked : lot.availableQty,
    sold: booked,
    remaining: netted ? lot.availableQty : Math.max(0, lot.availableQty - booked),
  };
}

/** Which sales bookings took each lot (any status except cancelled/rejected), for display next to the stock row. */
export async function getBookingRefs(lotNos: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const refs = [...new Set(lotNos.filter(Boolean))];
  if (!refs.length) return out;
  const rows = await withLocalPg(async (sql) => (await sql`
    WITH so AS (
      SELECT sales_order_no, CASE jsonb_typeof(form_data) WHEN 'string' THEN (form_data #>> '{}')::jsonb ELSE form_data END AS fd
      FROM public.sales_orders
      WHERE deleted_at IS NULL AND coalesce(sales_status::text, '') NOT IN ('cancelled', 'rejected')
    )
    SELECT coalesce(ge->>'stockLotNo', ge->>'lotNo', '') AS lot_no,
           string_agg(so.sales_order_no || ' (' || coalesce(ge->>'qtyNo', '0') || ')', ', ' ORDER BY so.sales_order_no) AS refs
    FROM so, jsonb_array_elements(CASE WHEN jsonb_typeof(so.fd->'goodsEntries') = 'array' THEN so.fd->'goodsEntries' ELSE '[]'::jsonb END) ge
    WHERE coalesce(ge->>'stockLotNo', ge->>'lotNo', '') = ANY(${refs}::text[])
    GROUP BY 1
  `) as unknown as Array<{ lot_no: string; refs: string }>);
  for (const r of rows ?? []) out.set(r.lot_no, r.refs);
  return out;
}

async function attachSoldQuantities(lots: AvailableLot[], excludeOrderId: string | null): Promise<AvailableLot[]> {
  const booked = await getBookedQuantities(lots.map((l) => l.lotNo), excludeOrderId).catch(() => new Map<string, number>());
  const refs = await getBookingRefs(lots.map((l) => l.lotNo)).catch(() => new Map<string, string>());
  return lots.map((lot) => {
    const { total, sold, remaining } = lotRowQuantities(lot, booked.get(lot.lotNo) ?? 0);
    const weight = (lot.netPerUnit ?? 0) > 0 ? (lot.netPerUnit as number) * total : totalWeightOf(lot, total);
    return { ...lot, totalQty: total, totalWeight: weight, soldQty: sold, soldOn: refs.get(lot.lotNo) || "", remainingQty: remaining, availableQty: remaining };
  });
}

export interface LotDeduction {
  orderId: string;
  posted: boolean;
  customer: string;
  date: string;
  quantity: number;
  weight: number;
  reference: string;
}

/**
 * Real prior-sales history against a stock reference / lot — the wizard stores the chosen
 * lot's ref in form_data (allotName / stockLotNo / sourceStockRef) on save, so match on that.
 */
export async function getLotDeductions(session: ErpSession, stockRef: string): Promise<LotDeduction[]> {
  const ref = (stockRef ?? "").trim();
  if (!ref) return [];
  const rows = await withLocalPg(async (sql) => {
    const scope = scopeClause(sql, session);
    return (await sql`
      WITH so AS (
        SELECT id, sales_order_no, customer_name, order_date, quantity, total_weight, created_at,
               lower(coalesce(ledger_posting_status::text, '')) IN ('posted', 'transferred') AS posted,
               CASE jsonb_typeof(form_data) WHEN 'string' THEN (form_data #>> '{}')::jsonb ELSE form_data END AS fd
        FROM public.sales_orders
        WHERE ${scope} AND deleted_at IS NULL
          AND coalesce(sales_status::text, '') NOT IN ('cancelled', 'rejected')
      )
      -- goods lines that took stock from this lot (the line's own quantity and net weight)
      SELECT so.id, so.posted, so.sales_order_no, so.customer_name, so.order_date,
             CASE WHEN coalesce(ge->>'qtyNo', ge->>'quantity') ~ '^[0-9]+([.][0-9]+)?$'
               THEN coalesce(ge->>'qtyNo', ge->>'quantity')::numeric ELSE 0 END AS quantity,
             CASE WHEN ge->>'netWeight' ~ '^[0-9]+([.][0-9]+)?$' THEN (ge->>'netWeight')::numeric ELSE 0 END AS total_weight,
             so.created_at
      FROM so, jsonb_array_elements(CASE WHEN jsonb_typeof(so.fd->'goodsEntries') = 'array' THEN so.fd->'goodsEntries' ELSE '[]'::jsonb END) ge
      WHERE coalesce(ge->>'stockLotNo', ge->>'lotNo', '') = ${ref}
      UNION ALL
      -- older bookings only recorded the lot at order level
      SELECT so.id, so.posted, so.sales_order_no, so.customer_name, so.order_date, so.quantity, so.total_weight, so.created_at
      FROM so
      WHERE (so.fd->'form'->>'allotName' = ${ref} OR so.fd->>'stockLotNo' = ${ref} OR so.fd->'form'->>'sourceStockRef' = ${ref} OR so.fd->'form'->>'stockRef' = ${ref})
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(so.fd->'goodsEntries') = 'array' THEN so.fd->'goodsEntries' ELSE '[]'::jsonb END) g
          WHERE coalesce(g->>'stockLotNo', g->>'lotNo', '') = ${ref})
      ORDER BY order_date DESC, created_at DESC
      LIMIT 100
    `) as unknown as any[];
  });
  return (rows ?? []).map((r) => ({
    orderId: r.id,
    posted: r.posted === true,
    customer: r.customer_name || "—",
    date: String(r.order_date || "").slice(0, 10),
    quantity: n(r.quantity),
    weight: n(r.total_weight),
    reference: r.sales_order_no || "—",
  }));
}
