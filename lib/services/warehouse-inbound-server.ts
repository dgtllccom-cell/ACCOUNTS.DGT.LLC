import type postgres from "postgres";

type Sql = ReturnType<typeof postgres>;
type SqlOrTx = Sql | postgres.TransactionSql;

export type WarehouseInboundRow = {
  id: string;
  source_type: "purchase_loading" | "local_purchase" | "purchase_journal";
  source_id: string;
  purchase_order_id: string | null;
  local_purchase_id: string | null;
  warehouse_id: string;
  country_id: string | null;
  country_branch_id: string | null;
  city_branch_id: string | null;
  warehouse_account_no: string;
  dispatch_date: string;
  expected_receiving_date: string;
  actual_receiving_date: string | null;
  status: "pending_inbound" | "received" | "cancelled";
  purchase_bill_no: string;
  bl_no: string;
  container_no: string;
  goods_id: string | null;
  goods_name: string;
  quantity: number;
  received_quantity: number | null;
  unit: string;
  gross_weight_kg: number | null;
  net_weight_kg: number | null;
  notes: string | null;
  receipt_notes: string | null;
  stock_movement_id: string | null;
  dispatched_by_name: string;
  received_by_name: string;
  received_at: string | null;
  created_at: string;
};

export async function ensureWarehouseInboundTable(sql: SqlOrTx) {
  await sql`
    CREATE TABLE IF NOT EXISTS public.warehouse_inbound_transfers (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      source_type text NOT NULL CHECK (source_type IN ('purchase_loading', 'local_purchase', 'purchase_journal')),
      source_id uuid NOT NULL,
      purchase_order_id uuid,
      local_purchase_id uuid,
      warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE CASCADE,
      country_id uuid,
      country_branch_id uuid,
      city_branch_id uuid,
      warehouse_account_no text NOT NULL DEFAULT '',
      dispatch_date date NOT NULL,
      expected_receiving_date date NOT NULL,
      actual_receiving_date date,
      status text NOT NULL DEFAULT 'pending_inbound' CHECK (status IN ('pending_inbound', 'received', 'cancelled')),
      purchase_bill_no text NOT NULL DEFAULT '',
      bl_no text NOT NULL DEFAULT '',
      container_no text NOT NULL DEFAULT '',
      goods_id uuid,
      goods_name text NOT NULL DEFAULT '',
      quantity numeric(18,4) NOT NULL DEFAULT 0,
      received_quantity numeric(18,4),
      unit text NOT NULL DEFAULT 'UNIT',
      gross_weight_kg numeric(18,4),
      net_weight_kg numeric(18,4),
      notes text,
      receipt_notes text,
      stock_movement_id uuid,
      dispatched_by uuid,
      received_by uuid,
      received_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_warehouse_inbound_active_source
      ON public.warehouse_inbound_transfers (source_type, source_id, warehouse_id)
      WHERE status <> 'cancelled'
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_warehouse_inbound_warehouse_status
      ON public.warehouse_inbound_transfers (warehouse_id, status, expected_receiving_date)
  `;
  const open = await sql<{ relname: string }[]>`
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = 'warehouse_inbound_transfers'
      AND (NOT c.relrowsecurity
        OR EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname IN ('anon', 'authenticated')
          AND has_table_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')))
  `;
  if (open.length > 0) {
    const rawSql = sql as Sql;
    await rawSql.unsafe(`ALTER TABLE public.warehouse_inbound_transfers ENABLE ROW LEVEL SECURITY`);
    const apiRoles = await sql<{ rolname: string }[]>`SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')`;
    await rawSql.unsafe(
      `REVOKE ALL ON public.warehouse_inbound_transfers FROM ${["PUBLIC", ...apiRoles.map((r) => r.rolname)].join(", ")}`
    );
  }
}

export async function listPendingInboundForWarehouse(
  sql: SqlOrTx,
  warehouseId: string
): Promise<WarehouseInboundRow[]> {
  try {
    const rows = await sql`
      SELECT
        wit.id::text AS id,
        wit.source_type,
        wit.source_id::text AS source_id,
        wit.purchase_order_id::text AS purchase_order_id,
        wit.local_purchase_id::text AS local_purchase_id,
        wit.warehouse_id::text AS warehouse_id,
        wit.country_id::text AS country_id,
        wit.country_branch_id::text AS country_branch_id,
        wit.city_branch_id::text AS city_branch_id,
        wit.warehouse_account_no,
        wit.dispatch_date::text AS dispatch_date,
        wit.expected_receiving_date::text AS expected_receiving_date,
        wit.actual_receiving_date::text AS actual_receiving_date,
        wit.status,
        wit.purchase_bill_no,
        wit.bl_no,
        wit.container_no,
        wit.goods_id::text AS goods_id,
        wit.goods_name,
        wit.quantity::float8 AS quantity,
        wit.received_quantity::float8 AS received_quantity,
        wit.unit,
        wit.gross_weight_kg::float8 AS gross_weight_kg,
        wit.net_weight_kg::float8 AS net_weight_kg,
        wit.notes,
        wit.receipt_notes,
        wit.stock_movement_id::text AS stock_movement_id,
        coalesce(dp.full_name, '') AS dispatched_by_name,
        coalesce(rp.full_name, '') AS received_by_name,
        wit.received_at::text AS received_at,
        wit.created_at::text AS created_at
      FROM public.warehouse_inbound_transfers wit
      LEFT JOIN public.profiles dp ON dp.id = wit.dispatched_by
      LEFT JOIN public.profiles rp ON rp.id = wit.received_by
      WHERE wit.warehouse_id = ${warehouseId}::uuid
        AND wit.status = 'pending_inbound'
      ORDER BY wit.expected_receiving_date ASC, wit.created_at DESC
      LIMIT 200
    `;
    return rows.map((r: any) => ({
      ...r,
      dispatch_date: String(r.dispatch_date || "").slice(0, 10),
      expected_receiving_date: String(r.expected_receiving_date || "").slice(0, 10),
      actual_receiving_date: r.actual_receiving_date ? String(r.actual_receiving_date).slice(0, 10) : null,
      quantity: Number(r.quantity || 0),
      received_quantity: r.received_quantity == null ? null : Number(r.received_quantity),
      gross_weight_kg: r.gross_weight_kg == null ? null : Number(r.gross_weight_kg),
      net_weight_kg: r.net_weight_kg == null ? null : Number(r.net_weight_kg),
    }));
  } catch {
    return [];
  }
}

export async function countPendingInboundByWarehouse(
  sql: SqlOrTx,
  warehouseIds: string[]
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (warehouseIds.length === 0) return map;
  try {
    const rows = await sql<{ warehouse_id: string; cnt: number }[]>`
      SELECT warehouse_id::text AS warehouse_id, count(*)::int AS cnt
      FROM public.warehouse_inbound_transfers
      WHERE warehouse_id = ANY(${warehouseIds}::uuid[])
        AND status = 'pending_inbound'
      GROUP BY warehouse_id
    `;
    for (const r of rows) {
      map.set(r.warehouse_id, Number(r.cnt || 0));
    }
  } catch {
    // Table may not exist yet before first migration/POST
  }
  return map;
}

export async function createWarehouseInboundTransfer(
  sql: SqlOrTx,
  input: {
    sourceType: "purchase_loading" | "local_purchase" | "purchase_journal";
    sourceId: string;
    purchaseOrderId?: string | null;
    localPurchaseId?: string | null;
    warehouseId: string;
    countryId?: string | null;
    countryBranchId?: string | null;
    cityBranchId?: string | null;
    warehouseAccountNo?: string;
    dispatchDate: string;
    expectedReceivingDate: string;
    purchaseBillNo?: string;
    blNo?: string;
    containerNo?: string;
    goodsId?: string | null;
    goodsName?: string;
    quantity: number;
    unit?: string;
    grossWeightKg?: number | null;
    netWeightKg?: number | null;
    notes?: string | null;
    userId: string;
  }
) {
  await ensureWarehouseInboundTable(sql);

  const [existing] = await sql`
    SELECT id::text AS id, status, warehouse_id::text AS warehouse_id
    FROM public.warehouse_inbound_transfers
    WHERE source_type = ${input.sourceType}
      AND source_id = ${input.sourceId}::uuid
      AND warehouse_id = ${input.warehouseId}::uuid
      AND status <> 'cancelled'
    LIMIT 1
  `;
  if (existing) {
    return { created: false, transfer: existing };
  }

  const [inserted] = await sql`
    INSERT INTO public.warehouse_inbound_transfers (
      source_type, source_id, purchase_order_id, local_purchase_id,
      warehouse_id, country_id, country_branch_id, city_branch_id,
      warehouse_account_no, dispatch_date, expected_receiving_date,
      status, purchase_bill_no, bl_no, container_no,
      goods_id, goods_name, quantity, unit,
      gross_weight_kg, net_weight_kg, notes, dispatched_by
    ) VALUES (
      ${input.sourceType},
      ${input.sourceId}::uuid,
      ${input.purchaseOrderId || null}::uuid,
      ${input.localPurchaseId || null}::uuid,
      ${input.warehouseId}::uuid,
      ${input.countryId || null}::uuid,
      ${input.countryBranchId || null}::uuid,
      ${input.cityBranchId || null}::uuid,
      ${input.warehouseAccountNo || ""},
      ${input.dispatchDate}::date,
      ${input.expectedReceivingDate}::date,
      'pending_inbound',
      ${input.purchaseBillNo || ""},
      ${input.blNo || ""},
      ${input.containerNo || ""},
      ${input.goodsId || null}::uuid,
      ${input.goodsName || ""},
      ${input.quantity},
      ${input.unit || "UNIT"},
      ${input.grossWeightKg ?? null},
      ${input.netWeightKg ?? null},
      ${input.notes || null},
      ${input.userId}::uuid
    )
    ON CONFLICT (source_type, source_id, warehouse_id) WHERE (status <> 'cancelled') DO NOTHING
    RETURNING id::text AS id, status, warehouse_id::text AS warehouse_id
  `;

  if (inserted) {
    return { created: true, transfer: inserted };
  }

  const [reloaded] = await sql`
    SELECT id::text AS id, status, warehouse_id::text AS warehouse_id
    FROM public.warehouse_inbound_transfers
    WHERE source_type = ${input.sourceType}
      AND source_id = ${input.sourceId}::uuid
      AND warehouse_id = ${input.warehouseId}::uuid
      AND status <> 'cancelled'
    LIMIT 1
  `;
  return { created: false, transfer: reloaded };
}

export async function confirmWarehouseInboundReceipt(
  sql: Sql,
  input: {
    transferId: string;
    actualReceivingDate: string;
    receivedQuantity?: number | null;
    receiptNotes?: string | null;
    userId: string;
  }
) {
  await ensureWarehouseInboundTable(sql);

  return await sql.begin(async (tx: any) => {
    const [row] = await tx`
      SELECT *
      FROM public.warehouse_inbound_transfers
      WHERE id = ${input.transferId}::uuid
      LIMIT 1
      FOR UPDATE
    `;
    if (!row) {
      throw new Error("Pending inbound transfer not found.");
    }
    if (row.status === "received" && row.stock_movement_id) {
      return {
        alreadyReceived: true,
        transferId: String(row.id),
        stockMovementId: String(row.stock_movement_id),
        actualReceivingDate: String(row.actual_receiving_date || "").slice(0, 10),
      };
    }
    if (row.status !== "pending_inbound") {
      throw new Error(`Cannot confirm receipt for transfer in status '${row.status}'.`);
    }

    const qty =
      input.receivedQuantity != null && Number.isFinite(input.receivedQuantity) && input.receivedQuantity > 0
        ? input.receivedQuantity
        : Number(row.quantity || 0);

    const refNo = row.purchase_bill_no || row.container_no || `INB-${String(row.id).slice(0, 8).toUpperCase()}`;
    const noteParts = [
      row.goods_name ? `Goods: ${row.goods_name}` : "",
      row.bl_no ? `B/L: ${row.bl_no}` : "",
      row.container_no ? `Container: ${row.container_no}` : "",
      input.receiptNotes ? input.receiptNotes.trim() : "",
    ].filter(Boolean);

    // Single atomic STOCK_IN dated strictly on actual_receiving_date so storage charges
    // start on the actual receipt date (never dispatch or expected date).
    const [movement] = await tx`
      INSERT INTO public.stock_movements (
        warehouse_id,
        country_id,
        country_branch_id,
        city_branch_id,
        goods_id,
        purchase_order_id,
        loading_record_id,
        movement_type,
        movement_date,
        quantity,
        reference_no,
        notes,
        created_by
      ) VALUES (
        ${row.warehouse_id}::uuid,
        ${row.country_id || null}::uuid,
        ${row.country_branch_id || null}::uuid,
        ${row.city_branch_id || null}::uuid,
        ${row.goods_id || null}::uuid,
        ${row.purchase_order_id || null}::uuid,
        ${row.source_type === "purchase_loading" ? row.source_id : null}::uuid,
        'STOCK_IN',
        ${input.actualReceivingDate}::date,
        ${qty},
        ${refNo},
        ${noteParts.join(" · ") || "Warehouse receipt confirmed"},
        ${input.userId}::uuid
      )
      RETURNING id::text AS id
    `;

    await tx`
      UPDATE public.warehouse_inbound_transfers
      SET
        status = 'received',
        actual_receiving_date = ${input.actualReceivingDate}::date,
        received_quantity = ${qty},
        receipt_notes = ${input.receiptNotes || null},
        stock_movement_id = ${movement.id}::uuid,
        received_by = ${input.userId}::uuid,
        received_at = now(),
        updated_at = now()
      WHERE id = ${row.id}::uuid
    `;

    return {
      alreadyReceived: false,
      transferId: String(row.id),
      stockMovementId: String(movement.id),
      actualReceivingDate: input.actualReceivingDate,
    };
  });
}
