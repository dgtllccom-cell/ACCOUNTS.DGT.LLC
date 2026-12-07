-- ============================================================================
-- 20261270 — Warehouse Rate Masters, Monthly Charge Invoices & Editable HTML Template
--
-- Strictly additive & idempotent tables supporting Stock Journal > Warehouse Register
-- and P/S Journal > Lot Stock Report warehouse storage/handling billing.
-- Zero mutations to existing ledger, Roznamcha, purchase, sales, or stock tables.
-- Zero seed/demo rows.
-- ============================================================================

BEGIN;

-- 1. Warehouse Rate Master (1 row per warehouse)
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
);

-- 2. Stored Monthly Warehouse Charge Invoices (idempotent: max 1 invoice per warehouse + lot + month)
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
);

CREATE INDEX IF NOT EXISTS idx_warehouse_charge_invoices_warehouse_month
  ON public.warehouse_charge_invoices (warehouse_id, billing_month);

-- 3. Editable HTML Document Templates (stores owner/designer custom Warehouse Invoice HTML)
CREATE TABLE IF NOT EXISTS public.document_html_templates (
  template_key text PRIMARY KEY,
  name text NOT NULL,
  html_template text NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
