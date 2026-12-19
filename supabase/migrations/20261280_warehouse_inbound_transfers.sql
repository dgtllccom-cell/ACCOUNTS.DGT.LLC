-- Additive migration: Pending Inbound Transfers for Warehouse Account Register
-- Tracks dispatched goods from Loading / Purchase Status Journal before physical receipt.
-- Storage charges and physical on-hand stock begin ONLY when an authorized warehouse user
-- confirms receipt with an Actual Receiving Date.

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
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_warehouse_inbound_active_source
  ON public.warehouse_inbound_transfers (source_type, source_id, warehouse_id)
  WHERE status <> 'cancelled';

CREATE INDEX IF NOT EXISTS idx_warehouse_inbound_warehouse_status
  ON public.warehouse_inbound_transfers (warehouse_id, status, expected_receiving_date);

ALTER TABLE public.warehouse_inbound_transfers ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  REVOKE ALL ON public.warehouse_inbound_transfers FROM PUBLIC;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON public.warehouse_inbound_transfers FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON public.warehouse_inbound_transfers FROM authenticated;
  END IF;
END $$;
