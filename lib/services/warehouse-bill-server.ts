/* eslint-disable @typescript-eslint/no-explicit-any -- DB rows from postgres.js are untyped */
import type postgres from "postgres";
import type { ErpSession } from "@/lib/auth/session";
import { sessionSqlScope, sqlScopeCondition } from "@/lib/api/scope-middleware";
import { warehouseLotEndpointScope } from "@/lib/stock/warehouse-register-lots";
import { warehouseAccountNumber, warehouseRegisterScope, warehouseRegisterSource } from "@/lib/stock/warehouse-register-scope";
import { loadWarehousePayments } from "@/lib/services/warehouse-charges-server";
import { allocateWarehouseBillPayments, warehouseBillLotAmounts, type WarehouseBillLot, type WarehouseBillMovement } from "@/lib/stock/warehouse-bill";

type Sql = ReturnType<typeof postgres>;

/** Warehouses in the user's scope for the bill's warehouse picker (same source + scope as the Warehouse Account Register). */
export async function listWarehousesForBill(sql: Sql, session: ErpSession) {
  const rows = await sql`
    SELECT w.id::text AS warehouse_id, w.warehouse_name, coalesce(w.warehouse_type, '') AS warehouse_type,
           coalesce(${warehouseAccountNumber(sql)}, '') AS account_no, coalesce(account.name, w.warehouse_name) AS account_name,
           coalesce(cib.name, cb.name, '') AS branch_name,
           (SELECT count(DISTINCT lm.lot_id)::int FROM public.lot_movements lm
             WHERE lm.to_warehouse_id = w.id OR lm.from_warehouse_id = w.id) AS lot_count
    ${warehouseRegisterSource(sql)}
    WHERE w.deleted_at IS NULL ${warehouseRegisterScope(sql, session)}
    ORDER BY (SELECT count(*) FROM public.lot_movements lm WHERE lm.to_warehouse_id = w.id OR lm.from_warehouse_id = w.id) > 0 DESC, w.warehouse_name
    LIMIT 500
  `;
  return rows.map((r: any) => ({
    id: String(r.warehouse_id), name: String(r.warehouse_name || ""), type: String(r.warehouse_type || ""),
    accountNo: String(r.account_no || ""), accountName: String(r.account_name || ""), branch: String(r.branch_name || ""),
    // warehouses that hold / held goods come first: the bill page opens the first one with goods, not an empty one
    lotCount: Number(r.lot_count || 0),
  }));
}

/** The warehouse own ledger (CR side): the active ledger of the warehouse's linked enterprise account. */
export async function loadWarehouseOwnLedger(sql: Sql, accountId: string | null, countryId: string | null) {
  if (!accountId) return null;
  const [row] = await sql`
    SELECT id::text AS id, scope::text AS scope, coalesce(name, '') AS name, coalesce(code, '') AS code, currency
    FROM public.ledgers
    WHERE enterprise_account_id = ${accountId}::uuid AND deleted_at IS NULL AND coalesce(is_active, true)
    ORDER BY (country_id IS NOT DISTINCT FROM ${countryId}::uuid) DESC, created_at ASC
    LIMIT 1
  `;
  return row ? { id: String(row.id), scope: row.scope ? String(row.scope) : null, name: String(row.name), code: String(row.code), currency: row.currency ? String(row.currency) : null } : null;
}

export async function loadLedgerForBill(sql: Sql, ledgerId: string) {
  const [row] = await sql`
    SELECT id::text AS id, scope::text AS scope, coalesce(name, '') AS name, coalesce(code, '') AS code, currency
    FROM public.ledgers WHERE id = ${ledgerId}::uuid AND deleted_at IS NULL AND coalesce(is_active, true) LIMIT 1
  `;
  return row ? { id: String(row.id), scope: row.scope ? String(row.scope) : null, name: String(row.name), code: String(row.code), currency: row.currency ? String(row.currency) : null } : null;
}

/**
 * Lots and their goods in / goods out at this warehouse, from lot_movements — the same movements and the same
 * received / dispatched rules the Warehouse Account Register uses (lib/stock/warehouse-register-lots.ts):
 *   in  = to this warehouse from somewhere else;
 *   out = from this warehouse to somewhere else, or a sale (recorded with the same warehouse on both ends).
 * Business date = the unloading date written on the receipt when there is one, otherwise the movement date.
 */
export async function loadWarehouseBillMovements(sql: Sql, session: ErpSession, warehouseId: string, dateTo: string) {
  const rows = await sql`
    SELECT lm.lot_id::text AS lot_id, lm.qty::numeric AS qty,
           (lm.to_warehouse_id = ${warehouseId}::uuid AND lm.from_warehouse_id IS DISTINCT FROM lm.to_warehouse_id) AS received,
           coalesce(
             CASE WHEN lm.movement_type = 'warehouse_receipt'
                    AND (to_jsonb(gt)->'transport'->'unloading'->>'receivedDate') ~ '^\\d{4}-\\d{2}-\\d{2}'
                  THEN left(to_jsonb(gt)->'transport'->'unloading'->>'receivedDate', 10) END,
             to_char((lm.created_at AT TIME ZONE 'UTC')::date, 'YYYY-MM-DD')) AS business_date,
           coalesce(nullif(gt.transfer_no, ''), nullif(lm.reference_no, ''), '') AS entry_no,
           lot.lot_ref, coalesce(lot.goods_name, '') AS goods_name, coalesce(lot.unit_name, '') AS unit_name,
           concat_ws(' · ', nullif(nullif(trim(lot.size), ''), '-'), nullif(nullif(trim(lot.brand), ''), '-'), nullif(nullif(trim(lot.origin), ''), '-')) AS detail,
           coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), '') AS purchase_bill_no
    FROM public.lot_movements lm
    JOIN public.purchase_lots lot ON lot.id = lm.lot_id
    LEFT JOIN public.local_purchases lp ON lp.id = lot.local_purchase_id
    LEFT JOIN public.goods_transfers gt ON gt.id = lm.transfer_id AND gt.lot_id = lm.lot_id
    WHERE (lm.to_warehouse_id = ${warehouseId}::uuid OR lm.from_warehouse_id = ${warehouseId}::uuid)
      AND (
        (lm.to_warehouse_id = ${warehouseId}::uuid AND lm.from_warehouse_id IS DISTINCT FROM lm.to_warehouse_id)
        OR (lm.from_warehouse_id = ${warehouseId}::uuid AND (lm.from_warehouse_id IS DISTINCT FROM lm.to_warehouse_id OR lm.movement_type = 'sale'))
      )
      AND (lm.created_at AT TIME ZONE 'UTC')::date <= ${dateTo}::date + 31
      ${warehouseLotEndpointScope(sql, session, warehouseId, sql`lm.created_at`)}
    ORDER BY lm.created_at ASC, lm.id ASC
  `;
  const lots = new Map<string, WarehouseBillLot>();
  const movements: WarehouseBillMovement[] = [];
  for (const r of rows as any[]) {
    const lotId = String(r.lot_id);
    if (!lots.has(lotId)) {
      lots.set(lotId, {
        lotId, lotRef: String(r.lot_ref || ""), goodsName: String(r.goods_name || ""), detail: String(r.detail || ""),
        unit: String(r.unit_name || ""), purchaseBillNo: String(r.purchase_bill_no || ""),
        // No CBM field exists in the lot / goods / packing data: the user types CBM per unit on the bill.
        cbmPerUnit: null,
      });
    }
    movements.push({
      lotId, date: String(r.business_date).slice(0, 10), qty: Math.abs(Number(r.qty || 0)),
      direction: r.received ? "in" : "out", entryNo: String(r.entry_no || ""),
    });
  }
  return { lots: [...lots.values()], movements };
}

export async function loadWarehouseBills(sql: Sql, session: ErpSession, warehouseId: string, accountId: string | null) {
  let bills: any[] = [];
  try {
    bills = await sql`
      SELECT b.id::text AS id, b.bill_no, to_char(b.bill_date, 'YYYY-MM-DD') AS bill_date,
             to_char(b.date_from, 'YYYY-MM-DD') AS date_from, to_char(b.date_to, 'YYYY-MM-DD') AS date_to,
             b.period_type, b.charge_basis, b.warehouse_kind, b.currency, b.rent_amount, b.handling_amount, b.total_amount,
             b.roznamcha_entry_id::text AS roznamcha_entry_id, b.debit_ledger_id::text AS debit_ledger_id,
             b.credit_ledger_id::text AS credit_ledger_id, b.lines_json,
             coalesce(nullif(re.entry_serial_number, ''), nullif(re.voucher_no, ''), re.journal_no) AS entry_no,
             (SELECT coalesce(array_agg(DISTINCT x->>'lotRef'), '{}'::text[]) FROM jsonb_array_elements(coalesce(b.lines_json->'rentLines', '[]'::jsonb)) x) AS lot_refs,
             -- the 4 "packets" of the warehouse window: serials · made by · total · transferred to Roznamcha (date, user, entry no.)
             to_jsonb(b)->>'super_admin_serial' AS super_admin_serial, to_jsonb(b)->>'country_serial' AS country_serial,
             to_jsonb(b)->>'branch_serial' AS branch_serial, to_jsonb(b)->>'entry_serial' AS entry_serial,
             to_char(b.created_at, 'YYYY-MM-DD') AS made_on, coalesce(maker.full_name, '') AS made_by,
             to_char(re.entry_date, 'YYYY-MM-DD') AS transferred_on, coalesce(poster.full_name, '') AS transferred_by
      FROM public.warehouse_bills b
      LEFT JOIN public.roznamcha_entries re ON re.id = b.roznamcha_entry_id AND re.deleted_at IS NULL
      LEFT JOIN public.profiles maker ON maker.id = b.created_by
      LEFT JOIN public.profiles poster ON poster.id = re.created_by
      WHERE b.warehouse_id = ${warehouseId}::uuid
        AND ${sqlScopeCondition(sql, sessionSqlScope(session), "b")}
      ORDER BY b.bill_date DESC, b.bill_no DESC
      LIMIT 200
    `;
  } catch (e: any) {
    if (e?.code === "42P01") return { bills: [], tableMissing: true };
    throw e;
  }
  const payments = await loadWarehousePayments(sql, warehouseId, accountId);
  const alloc = allocateWarehouseBillPayments(
    bills.map((b) => ({ id: b.id, billDate: b.bill_date, billNo: b.bill_no, totalAmount: Number(b.total_amount || 0), currency: String(b.currency || "") })),
    payments.map((p) => ({ date: p.date, amount: p.amount, reference: p.reference, currency: p.currency })),
  );
  return {
    tableMissing: false,
    bills: bills.map((b) => ({
      id: b.id, billNo: b.bill_no, billDate: b.bill_date, dateFrom: b.date_from, dateTo: b.date_to, periodType: b.period_type,
      basis: b.charge_basis, kind: b.warehouse_kind, currency: b.currency, rentAmount: Number(b.rent_amount || 0),
      handlingAmount: Number(b.handling_amount || 0), totalAmount: Number(b.total_amount || 0), roznamchaEntryId: b.roznamcha_entry_id,
      entryNo: b.roznamcha_entry_id ? String(b.entry_no || "") : null,
      lotRefs: [...new Set([...((b.lot_refs ?? []) as string[]), ...Object.keys(warehouseBillLotAmounts(b.lines_json))])].filter((x) => x && x !== "*"),
      debitLedgerId: b.debit_ledger_id as string,
      lotAmounts: warehouseBillLotAmounts(b.lines_json),
      serials: { global: b.super_admin_serial ?? null, country: b.country_serial ?? null, branch: b.branch_serial ?? null, entry: b.entry_serial ?? null },
      madeOn: b.made_on ?? null, madeBy: b.made_by || null, transferredOn: b.roznamcha_entry_id ? (b.transferred_on ?? null) : null,
      transferredBy: b.roznamcha_entry_id ? (b.transferred_by || null) : null,
      paid: alloc.get(b.id)?.paid ?? 0, due: alloc.get(b.id)?.due ?? Number(b.total_amount || 0), status: alloc.get(b.id)?.status ?? "due",
    })),
  };
}

/**
 * The four serials of a bill (global · country · branch · entry) from the shared allocator, written once after the bill is
 * saved. Tolerates a database where migration 20261298 is not applied yet (the bill itself is never blocked by this).
 */
export async function ensureWarehouseBillSerials(
  sql: Sql,
  billId: string,
  scope: { countryId: string | null; countryBranchId: string | null; cityBranchId: string | null },
  allocate: (entityType: string, opts: { countryId?: string | null; branchKey?: string | null; prefix?: string }) => Promise<{ superAdminSerial: string | null; countrySerial: string | null; branchSerial: string | null; entrySerial: string | null }>,
) {
  try {
    const [row] = await sql`SELECT to_jsonb(b)->>'super_admin_serial' AS s, (to_jsonb(b) ? 'super_admin_serial') AS has_col
                            FROM public.warehouse_bills b WHERE b.id = ${billId}::uuid LIMIT 1`;
    if (!row || !row.has_col || row.s) return null;
    const s = await allocate("warehouse_bills", { countryId: scope.countryId, branchKey: scope.cityBranchId || scope.countryBranchId, prefix: "WHB" });
    await sql`UPDATE public.warehouse_bills SET super_admin_serial = ${s.superAdminSerial}, country_serial = ${s.countrySerial},
                branch_serial = ${s.branchSerial}, entry_serial = ${s.entrySerial}
              WHERE id = ${billId}::uuid AND super_admin_serial IS NULL`;
    return s;
  } catch (e) {
    console.error("[warehouse-bill] serials not written", billId, e);
    return null;
  }
}

/** All warehouse bills in the user's scope for the bill register (one row per bill, paid / due per warehouse account). */
export async function loadWarehouseBillRegister(sql: Sql, session: ErpSession) {
  let rows: any[] = [];
  try {
    rows = await sql`
      SELECT b.id::text AS id, b.bill_no, to_char(b.bill_date, 'YYYY-MM-DD') AS bill_date,
             to_char(b.date_from, 'YYYY-MM-DD') AS date_from, to_char(b.date_to, 'YYYY-MM-DD') AS date_to,
             b.period_type, b.charge_basis, b.warehouse_kind, b.rent_rate, b.currency, b.rent_amount, b.handling_amount, b.total_amount,
             b.roznamcha_entry_id::text AS roznamcha_entry_id, b.warehouse_id::text AS warehouse_id, b.lines_json,
             to_jsonb(b)->>'super_admin_serial' AS super_admin_serial, to_jsonb(b)->>'country_serial' AS country_serial,
             to_jsonb(b)->>'branch_serial' AS branch_serial, to_jsonb(b)->>'entry_serial' AS entry_serial,
             coalesce(w.warehouse_name, '') AS warehouse_name,
             concat_ws(' · ', nullif(dl.name, ''), nullif(dl.code, '')) AS debit_label,
             concat_ws(' · ', nullif(cl.name, ''), nullif(cl.code, '')) AS credit_label,
             cl.enterprise_account_id::text AS account_id,
             coalesce(nullif(re.entry_serial_number, ''), nullif(re.voucher_no, ''), re.journal_no) AS entry_no
      FROM public.warehouse_bills b
      LEFT JOIN public.warehouses w ON w.id = b.warehouse_id
      LEFT JOIN public.ledgers dl ON dl.id = b.debit_ledger_id
      LEFT JOIN public.ledgers cl ON cl.id = b.credit_ledger_id
      LEFT JOIN public.roznamcha_entries re ON re.id = b.roznamcha_entry_id AND re.deleted_at IS NULL
      WHERE ${sqlScopeCondition(sql, sessionSqlScope(session), "b")}
      ORDER BY b.bill_date DESC, b.created_at DESC
      LIMIT 500
    `;
  } catch (e: any) {
    if (e?.code === "42P01") return { bills: [], tableMissing: true };
    throw e;
  }
  const paidById = new Map<string, { paid: number; due: number; status: "paid" | "part" | "due" }>();
  const byWarehouse = new Map<string, any[]>();
  for (const r of rows) byWarehouse.set(r.warehouse_id, [...(byWarehouse.get(r.warehouse_id) ?? []), r]);
  for (const [warehouseId, list] of byWarehouse) {
    const payments = await loadWarehousePayments(sql, warehouseId, list[0]?.account_id ?? null);
    const alloc = allocateWarehouseBillPayments(
      list.map((b) => ({ id: b.id, billDate: b.bill_date, billNo: b.bill_no, totalAmount: Number(b.total_amount || 0), currency: String(b.currency || "") })),
      payments.map((p) => ({ date: p.date, amount: p.amount, reference: p.reference, currency: p.currency })),
    );
    for (const [id, v] of alloc) paidById.set(id, v);
  }
  return {
    tableMissing: false,
    bills: rows.map((b) => {
      const amounts = warehouseBillLotAmounts(b.lines_json);
      const total = Number(b.total_amount || 0);
      const a = paidById.get(b.id) ?? { paid: 0, due: total, status: "due" as const };
      return {
        id: b.id, billNo: b.bill_no, billDate: b.bill_date, dateFrom: b.date_from, dateTo: b.date_to, periodType: b.period_type,
        basis: b.charge_basis, kind: b.warehouse_kind, rate: Number(b.rent_rate || 0), currency: b.currency,
        rentAmount: Number(b.rent_amount || 0), handlingAmount: Number(b.handling_amount || 0), totalAmount: total,
        warehouseId: b.warehouse_id, warehouseName: b.warehouse_name, debitLabel: b.debit_label, creditLabel: b.credit_label,
        roznamchaEntryId: b.roznamcha_entry_id, entryNo: b.roznamcha_entry_id ? String(b.entry_no || "") : null,
        lotRefs: Object.keys(amounts), serials: { global: b.super_admin_serial ?? null, country: b.country_serial ?? null, branch: b.branch_serial ?? null, entry: b.entry_serial ?? null },
        paid: a.paid, due: a.due, status: a.status,
      };
    }),
  };
}
