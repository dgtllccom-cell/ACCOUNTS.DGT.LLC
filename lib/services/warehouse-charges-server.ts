import type postgres from "postgres";
import {
  calculateMonthlyWarehouseCharges,
  computeReceiptAllocations,
  formatWarehouseInvoiceNo,
  round2,
  type WarehouseChargeMovementInput,
  type WarehouseChargesSummary,
  type WarehouseInvoiceTemplateData,
  type WarehousePaymentInput,
  type WarehouseRateConfig,
} from "@/lib/stock/warehouse-charges";

import type { ErpSession } from "@/lib/auth/session";
import { warehouseAccountNumber, warehouseRegisterScope, warehouseRegisterSource } from "@/lib/stock/warehouse-register-scope";

type Sql = ReturnType<typeof postgres>;

export const WAREHOUSE_INVOICE_TEMPLATE_KEY = "warehouse_charges_invoice";

/** Server-only tables (fixed names; never user input). */
export const WAREHOUSE_CHARGE_TABLES = ["warehouse_rate_masters", "warehouse_charge_invoices", "document_html_templates"] as const;

/**
 * Ensures the additive Part C/D tables exist before reading or writing.
 * Safe no-op when the 20261270 migration has already been applied.
 */
export async function ensureWarehouseChargeTables(sql: Sql) {
  await sql`
    CREATE TABLE IF NOT EXISTS public.warehouse_rate_masters (
      warehouse_id uuid PRIMARY KEY REFERENCES public.warehouses(id) ON DELETE CASCADE,
      currency text NOT NULL DEFAULT 'AED',
      storage_rate_per_unit_month numeric(18,4) NOT NULL DEFAULT 0,
      goods_in_rate numeric(18,4) NOT NULL DEFAULT 0,
      goods_out_rate numeric(18,4) NOT NULL DEFAULT 0,
      free_days integer NOT NULL DEFAULT 0,
      capacity text,
      updated_by uuid,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS public.warehouse_charge_invoices (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      invoice_no text NOT NULL UNIQUE,
      warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE CASCADE,
      lot_key text NOT NULL DEFAULT '',
      lot_no text,
      goods_name text,
      billing_month text NOT NULL,
      currency text NOT NULL DEFAULT 'AED',
      storage_box_days numeric(18,4) NOT NULL DEFAULT 0,
      storage_amount numeric(18,2) NOT NULL DEFAULT 0,
      goods_in_qty numeric(18,4) NOT NULL DEFAULT 0,
      goods_in_amount numeric(18,2) NOT NULL DEFAULT 0,
      goods_out_qty numeric(18,4) NOT NULL DEFAULT 0,
      goods_out_amount numeric(18,2) NOT NULL DEFAULT 0,
      total_amount numeric(18,2) NOT NULL DEFAULT 0,
      paid_amount numeric(18,2) NOT NULL DEFAULT 0,
      due_amount numeric(18,2) NOT NULL DEFAULT 0,
      closing_qty numeric(18,4) NOT NULL DEFAULT 0,
      unit text,
      bill_to_name text,
      bill_to_account text,
      lines_json jsonb NOT NULL DEFAULT '[]'::jsonb,
      movements_json jsonb NOT NULL DEFAULT '[]'::jsonb,
      created_by uuid,
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE (warehouse_id, lot_key, billing_month)
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS public.document_html_templates (
      template_key text PRIMARY KEY,
      name text NOT NULL,
      html_template text NOT NULL,
      updated_by uuid,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `;
  // New public tables are granted to Supabase's anon / authenticated API roles by default
  // (default privileges). These tables are server-only (withLocalPg as the owner), so close the
  // public API path — same rule as migration 20261271. Idempotent.
  // Only touches a table that is still open, so normal saves take no ALTER TABLE lock.
  const open = await sql<{ relname: string }[]>`
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname = ANY(${[...WAREHOUSE_CHARGE_TABLES]}::text[])
      AND (NOT c.relrowsecurity
        OR EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname IN ('anon', 'authenticated')
          AND has_table_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')))
  `;
  for (const { relname } of open) {
    if (!(WAREHOUSE_CHARGE_TABLES as readonly string[]).includes(relname)) continue;
    await sql.unsafe(`ALTER TABLE public.${relname} ENABLE ROW LEVEL SECURITY`);
    const apiRoles = await sql<{ rolname: string }[]>`SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated')`;
    await sql.unsafe(`REVOKE ALL ON public.${relname} FROM ${["PUBLIC", ...apiRoles.map((r) => r.rolname)].join(", ")}`);
  }
}

export async function loadWarehouseRateMaster(
  sql: Sql,
  warehouseId: string,
  fallbackCurrency = "AED"
): Promise<WarehouseRateConfig & { capacity: string }> {
  try {
    const [row] = await sql`
      SELECT currency, storage_rate_per_unit_month, goods_in_rate, goods_out_rate, free_days, capacity
      FROM public.warehouse_rate_masters
      WHERE warehouse_id = ${warehouseId}::uuid
      LIMIT 1
    `;
    if (row) {
      return {
        currency: String(row.currency || fallbackCurrency || "AED"),
        storageRatePerUnitMonth: Number(row.storage_rate_per_unit_month || 0),
        goodsInRate: Number(row.goods_in_rate || 0),
        goodsOutRate: Number(row.goods_out_rate || 0),
        freeDays: Number(row.free_days || 0),
        capacity: String(row.capacity || ""),
      };
    }
  } catch {
    // Table may not exist yet on read-only paths before first POST
  }
  return {
    currency: fallbackCurrency || "AED",
    storageRatePerUnitMonth: 0,
    goodsInRate: 0,
    goodsOutRate: 0,
    freeDays: 0,
    capacity: "",
  };
}

export async function loadWarehouseMovementsForCharges(
  sql: Sql,
  warehouseId: string,
  lotFilter?: string
): Promise<WarehouseChargeMovementInput[]> {
  const lotClause = lotFilter
    ? sql`AND (coalesce(lot.lot_ref, '') = ${lotFilter} OR coalesce(lot.lot_no, '') = ${lotFilter})`
    : sql``;

  const rows = await sql`
    SELECT
      sm.id::text AS id,
      sm.movement_date::text AS movement_date,
      sm.movement_type,
      sm.quantity,
      coalesce(g.goods_name, '') AS goods_name,
      coalesce(sm.reference_no, '') AS reference_no,
      coalesce(lot.lot_ref, lot.lot_no, '') AS lot_no,
      coalesce(lane.unit, lot.unit_name, 'UNIT') AS unit,
      coalesce(nullif(lane.vehicle_number, ''), nullif(lane.container_number, ''), '') AS container_or_truck,
      coalesce(
        po.purchase_order_no,
        lane.purchase_ref_no,
        coalesce(nullif(trim(lp.journal_serial_no), ''), nullif(trim(lp.manual_bill_no), ''), '')
      ) AS doc_ref,
      coalesce(p.full_name, sm.notes, '') AS party_name
    FROM public.stock_movements sm
    LEFT JOIN public.goods g ON g.id = sm.goods_id
    LEFT JOIN public.profiles p ON p.id = sm.created_by
    LEFT JOIN LATERAL (
      SELECT l.purchase_ref_no, l.unit, to_jsonb(l)->>'vehicle_number' AS vehicle_number,
             to_jsonb(l)->>'container_number' AS container_number
      FROM public.purchase_lane_loads l
      WHERE l.deleted_at IS NULL AND (l.stock_movement_id = sm.id OR l.id = sm.loading_record_id)
      LIMIT 1
    ) lane ON true
    LEFT JOIN public.purchase_orders po ON po.id = sm.purchase_order_id
    LEFT JOIN public.purchase_lots lot ON lot.lot_ref = sm.reference_no
    LEFT JOIN public.local_purchases lp ON lp.id = lot.local_purchase_id
    WHERE sm.warehouse_id = ${warehouseId}::uuid
      AND sm.deleted_at IS NULL
      AND sm.movement_type IN ('STOCK_IN', 'STOCK_OUT')
      ${lotClause}
    ORDER BY sm.movement_date ASC, sm.created_at ASC, sm.id ASC
  `;

  return rows.map((r: any) => ({
    id: String(r.id),
    date: String(r.movement_date || "").slice(0, 10),
    type: r.movement_type === "STOCK_OUT" ? "STOCK_OUT" : "STOCK_IN",
    qty: Number(r.quantity || 0),
    unit: String(r.unit || "UNIT"),
    documentNo: String(r.doc_ref || r.reference_no || "—"),
    containerOrTruck: String(r.container_or_truck || r.reference_no || "—"),
    goodsName: String(r.goods_name || "—"),
    lotNo: String(r.lot_no || ""),
    partyName: String(r.party_name || "—"),
  }));
}

export async function loadWarehousePayments(
  sql: Sql,
  warehouseId: string,
  accountId: string | null
): Promise<WarehousePaymentInput[]> {
  if (!accountId) return [];
  try {
    const rows = await sql`
      SELECT
        rl.id::text AS id,
        re.entry_date::text AS entry_date,
        coalesce(nullif(re.voucher_no, ''), nullif(re.reference_no, ''), re.journal_no) AS reference,
        rl.debit::numeric AS amount,
        upper(coalesce(rl.currency, '')) AS currency
      FROM public.roznamcha_lines rl
      JOIN public.roznamcha_entries re ON re.id = rl.roznamcha_entry_id
      JOIN public.ledgers l ON l.id = rl.ledger_id
      WHERE re.deleted_at IS NULL
        -- status is the document_status enum (draft/posted/cancelled/transferred): compare as text — a literal
        -- 'approved' against the enum raised 22P02 and the catch below returned NO payments at all.
        AND re.status::text IN ('approved', 'posted', 'transferred')
        AND rl.debit > 0
        AND (l.enterprise_account_id = ${accountId}::uuid OR l.account_id = ${accountId}::uuid)
      ORDER BY re.entry_date DESC
      LIMIT 200
    `;
    return rows.map((r: any) => ({
      id: String(r.id),
      date: String(r.entry_date || "").slice(0, 10),
      reference: String(r.reference || "—"),
      billingMonth: String(r.entry_date || "").slice(0, 7),
      amount: Number(r.amount || 0),
      currency: String(r.currency || ""),
    }));
  } catch {
    // Graceful fallback if ledger linkage differs on custom instances
    void warehouseId;
    return [];
  }
}

export async function loadStoredInvoicesForWarehouse(sql: Sql, warehouseId: string) {
  try {
    return await sql`
      SELECT id::text AS id, invoice_no, warehouse_id::text AS warehouse_id, lot_key, lot_no,
             goods_name, billing_month, currency, storage_box_days, storage_amount,
             goods_in_qty, goods_in_amount, goods_out_qty, goods_out_amount,
             total_amount, paid_amount, due_amount, closing_qty, unit,
             bill_to_name, bill_to_account, lines_json, movements_json, created_at
      FROM public.warehouse_charge_invoices
      WHERE warehouse_id = ${warehouseId}::uuid
      ORDER BY billing_month DESC, created_at DESC
    `;
  } catch {
    return [];
  }
}

export async function computeWarehouseSummaryBundle(
  sql: Sql,
  warehouseId: string,
  accountId: string | null,
  options: { lotKey?: string; dateFrom?: string; dateTo?: string; fallbackCurrency?: string } = {}
): Promise<{
  rates: WarehouseRateConfig & { capacity: string };
  summary: WarehouseChargesSummary;
  payments: WarehousePaymentInput[];
  invoices: any[];
  movements: WarehouseChargeMovementInput[];
  traceability: ReturnType<typeof computeReceiptAllocations>;
}> {
  const [rates, movements, payments, invoices] = await Promise.all([
    loadWarehouseRateMaster(sql, warehouseId, options.fallbackCurrency || "AED"),
    loadWarehouseMovementsForCharges(sql, warehouseId, options.lotKey),
    loadWarehousePayments(sql, warehouseId, accountId),
    loadStoredInvoicesForWarehouse(sql, warehouseId),
  ]);

  const summary = calculateMonthlyWarehouseCharges({
    movements,
    rates,
    payments,
    dateFrom: options.dateFrom,
    dateTo: options.dateTo,
  });

  // Keep stored invoice balances live-reconciled with verified Roznamcha ledger payments
  // without creating duplicate payment or financial postings.
  const monthByKey = new Map(summary.months.map((m) => [m.month, m]));
  const reconciledInvoices = invoices.map((inv: any) => {
    const liveMonth = monthByKey.get(String(inv.billing_month || ""));
    if (!liveMonth) return inv;
    const total = Number(inv.total_amount ?? liveMonth.totalAmount ?? 0);
    const paid = round2(Math.min(total, Number(liveMonth.paidAmount ?? inv.paid_amount ?? 0)));
    const due = round2(Math.max(0, total - paid));
    return {
      ...inv,
      paid_amount: paid,
      due_amount: due,
    };
  });

  const traceability = computeReceiptAllocations(movements);

  return { rates, summary, payments, invoices: reconciledInvoices, movements, traceability };
}

export async function createOrReuseMonthlyInvoice(
  sql: Sql,
  input: {
    warehouseId: string;
    billingMonth: string;
    lotKey: string;
    userId: string;
    warehouseName: string;
    warehouseFullName: string;
    warehouseAccountNo: string;
    warehouseBranch: string;
    billToName: string;
    billToAccount: string;
    lotNo: string;
    goodsName: string;
    unit: string;
    rates: WarehouseRateConfig;
    monthData: WarehouseChargesSummary["thisMonth"];
  }
) {
  await ensureWarehouseChargeTables(sql);
  const normLotKey = input.lotKey || "";

  const [existing] = await sql`
    SELECT id::text AS id, invoice_no, warehouse_id::text AS warehouse_id, lot_key, lot_no,
           goods_name, billing_month, currency, storage_box_days, storage_amount,
           goods_in_qty, goods_in_amount, goods_out_qty, goods_out_amount,
           total_amount, paid_amount, due_amount, closing_qty, unit,
           bill_to_name, bill_to_account, lines_json, movements_json, created_at
    FROM public.warehouse_charge_invoices
    WHERE warehouse_id = ${input.warehouseId}::uuid
      AND lot_key = ${normLotKey}
      AND billing_month = ${input.billingMonth}
    LIMIT 1
  `;
  if (existing) {
    return { created: false, invoice: existing };
  }

  const prefix = `WHI-${input.billingMonth.slice(2, 4)}${input.billingMonth.slice(5, 7)}-`;
  const [seqRow] = await sql`
    SELECT coalesce(max(substring(invoice_no from '[0-9]+$')::int), 0) + 1 AS next_seq
    FROM public.warehouse_charge_invoices
    WHERE invoice_no LIKE ${prefix + "%"}
  `;
  const nextSeq = Number(seqRow?.next_seq || 1);
  const invoiceNo = formatWarehouseInvoiceNo(input.billingMonth, nextSeq);

  const lines: WarehouseInvoiceTemplateData["lines"] = [
    {
      no: "1",
      description: `Storage of ${input.goodsName || "Goods"}${input.lotNo ? ` (Lot ${input.lotNo})` : ""}`,
      qty: `${input.monthData.storageBoxDays.toLocaleString("en-US")} box-days`,
      rate: `${input.rates.storageRatePerUnitMonth.toFixed(2)} / ${input.unit || "unit"} / month`,
      amount: input.monthData.storageAmount.toFixed(2),
    },
    {
      no: "2",
      description: "Goods in handling",
      qty: `${input.monthData.goodsInQty.toLocaleString("en-US")} ${input.unit || "UNIT"}`,
      rate: `${input.rates.goodsInRate.toFixed(2)} / ${input.unit || "unit"}`,
      amount: input.monthData.goodsInAmount.toFixed(2),
    },
    {
      no: "3",
      description: "Goods out handling",
      qty: `${input.monthData.goodsOutQty.toLocaleString("en-US")} ${input.unit || "UNIT"}`,
      rate: `${input.rates.goodsOutRate.toFixed(2)} / ${input.unit || "unit"}`,
      amount: input.monthData.goodsOutAmount.toFixed(2),
    },
  ];

  const movementsList: WarehouseInvoiceTemplateData["movements"] = input.monthData.movements.map((m) => ({
    date: m.date,
    movement: m.type === "STOCK_IN" ? "Goods in" : "Goods out",
    document: m.documentNo,
    vehicle: m.containerOrTruck,
    qty: `${m.type === "STOCK_IN" ? "+" : "-"}${m.qty.toLocaleString("en-US")}`,
  }));

  const [inserted] = await sql`
    INSERT INTO public.warehouse_charge_invoices (
      invoice_no, warehouse_id, lot_key, lot_no, goods_name, billing_month, currency,
      storage_box_days, storage_amount, goods_in_qty, goods_in_amount, goods_out_qty, goods_out_amount,
      total_amount, paid_amount, due_amount, closing_qty, unit,
      bill_to_name, bill_to_account, lines_json, movements_json, created_by
    ) VALUES (
      ${invoiceNo}, ${input.warehouseId}::uuid, ${normLotKey}, ${input.lotNo || null},
      ${input.goodsName || null}, ${input.billingMonth}, ${input.monthData.currency},
      ${input.monthData.storageBoxDays}, ${round2(input.monthData.storageAmount)},
      ${input.monthData.goodsInQty}, ${round2(input.monthData.goodsInAmount)},
      ${input.monthData.goodsOutQty}, ${round2(input.monthData.goodsOutAmount)},
      ${round2(input.monthData.totalAmount)}, ${round2(input.monthData.paidAmount)},
      ${round2(input.monthData.dueAmount)}, ${input.monthData.closingQty},
      ${input.unit || "UNIT"}, ${input.billToName || "DAMAAN GENERAL TRADING L.L.C"},
      ${input.billToAccount || ""}, ${sql.json(lines)}, ${sql.json(movementsList)},
      ${input.userId}::uuid
    )
    ON CONFLICT (warehouse_id, lot_key, billing_month) DO NOTHING
    RETURNING id::text AS id, invoice_no, warehouse_id::text AS warehouse_id, lot_key, lot_no,
              goods_name, billing_month, currency, storage_box_days, storage_amount,
              goods_in_qty, goods_in_amount, goods_out_qty, goods_out_amount,
              total_amount, paid_amount, due_amount, closing_qty, unit,
              bill_to_name, bill_to_account, lines_json, movements_json, created_at
  `;

  if (inserted) {
    return { created: true, invoice: inserted };
  }

  const [concurrentExisting] = await sql`
    SELECT id::text AS id, invoice_no, warehouse_id::text AS warehouse_id, lot_key, lot_no,
           goods_name, billing_month, currency, storage_box_days, storage_amount,
           goods_in_qty, goods_in_amount, goods_out_qty, goods_out_amount,
           total_amount, paid_amount, due_amount, closing_qty, unit,
           bill_to_name, bill_to_account, lines_json, movements_json, created_at
    FROM public.warehouse_charge_invoices
    WHERE warehouse_id = ${input.warehouseId}::uuid
      AND lot_key = ${normLotKey}
      AND billing_month = ${input.billingMonth}
    LIMIT 1
  `;
  return { created: false, invoice: concurrentExisting };
}

/** The warehouse header in the user's scope (linked enterprise account = the warehouse own account), or null. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- moved verbatim from the warehouse-charges route
export async function loadScopedWarehouseHeader(sql: any, session: ErpSession, warehouseId: string) {
  const source = warehouseRegisterSource(sql);
  const scopeCondition = warehouseRegisterScope(sql, session);
  const accountNumber = warehouseAccountNumber(sql);
  const [warehouse] = await sql`
    SELECT
      w.id::text AS warehouse_id,
      w.warehouse_name,
      coalesce(w.full_address, '') AS full_address,
      coalesce(w.owner_name, '') AS owner_name,
      coalesce(w.contact_number, '') AS contact_number,
      coalesce(w.warehouse_type, 'Warehouse') AS warehouse_type,
      coalesce(w.status, 'Active') AS status,
      coalesce(${accountNumber}, '') AS account_no,
      account.id::text AS account_id,
      coalesce(account.name, w.warehouse_name) AS account_name,
      account.country_id::text AS country_id,
      account.country_branch_id::text AS country_branch_id,
      account.city_branch_id::text AS city_branch_id,
      coalesce(c.name, '') AS country_name,
      coalesce(cb.name, '') AS main_branch_name,
      coalesce(cib.name, cib.city_name, '') AS city_branch_name,
      coalesce(c.currency_code, 'AED') AS country_currency,
      nullif(upper(trim(c.currency_code)), '') AS country_currency_code,
      upper(coalesce(nullif(trim(c.iso2), ''), nullif(trim(c.iso3), ''), '')) AS country_iso,
      -- read through jsonb: the profile's logo column is company_logo_url (there is no logo_url) — naming a missing column
      -- made this whole header query fail (42703), so the Warehouse Expenses Bill and the charges screen got no warehouse at all
      coalesce(nullif(comp.j->>'company_name', ''), 'DAMAAN GENERAL TRADING L.L.C') AS company_name,
      coalesce(nullif(comp.j->>'company_logo_url', ''), nullif(comp.j->>'logo_url', ''), '') AS company_logo
    FROM (SELECT w2.* FROM public.warehouses w2 WHERE w2.id = ${warehouseId}::uuid AND w2.deleted_at IS NULL) w
    LEFT JOIN LATERAL (
      SELECT ea.id, ea.name, ea.account_number, ea.code, ea.country_id, ea.country_branch_id, ea.city_branch_id
      FROM (
        SELECT (to_jsonb(w)->>'account_id')::uuid AS account_id, 0 AS priority
        UNION ALL
        SELECT link.account_id, CASE WHEN link.is_primary THEN 1 ELSE 2 END
        FROM public.enterprise_account_warehouses link
        WHERE link.warehouse_id = w.id
      ) candidate
      JOIN public.enterprise_accounts ea ON ea.id = candidate.account_id AND ea.deleted_at IS NULL
      ORDER BY candidate.priority, ea.id
      LIMIT 1
    ) account ON true
    LEFT JOIN public.countries c ON c.id = coalesce(account.country_id, w.country_id)
    LEFT JOIN public.country_branches cb ON cb.id = account.country_branch_id
    LEFT JOIN public.city_branches cib ON cib.id = account.city_branch_id
    LEFT JOIN LATERAL (
      SELECT to_jsonb(p) AS j FROM public.country_company_profiles p
      WHERE p.country_id = c.id
      ORDER BY (to_jsonb(p)->>'deleted_at') IS NULL DESC, coalesce((to_jsonb(p)->>'is_active')::boolean, true) DESC
      LIMIT 1
    ) comp ON true
    WHERE true ${scopeCondition}
    LIMIT 1
  `;
  void source;
  return warehouse ?? null;
}
