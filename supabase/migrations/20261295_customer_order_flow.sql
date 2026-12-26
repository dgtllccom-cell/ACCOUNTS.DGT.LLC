-- Customer Order rework (owner 27-Dec-2026). Additive and idempotent: no existing row, value or column is changed.
-- 1. clearing_customer_orders.order_flow: what the first step and the transport step keep besides the existing columns (order type,
--    countries in between, truck / container of every part of the way, office tasks, the order's expense bills until they are posted).
-- 2. clearing_expense_accounts: the company expense account (DR) of each kind of order bill, one set per branch.
-- 3. Six more Option Master lists: the order types under Import / Export / Transit / In-Transit / Re-Export / Domestic.
ALTER TABLE public.clearing_customer_orders ADD COLUMN IF NOT EXISTS order_flow jsonb;

CREATE TABLE IF NOT EXISTS public.clearing_expense_accounts (
  city_branch_id uuid NOT NULL REFERENCES public.city_branches(id),
  kind        text NOT NULL CHECK (kind IN ('customer', 'customs', 'truck', 'warehouse', 'other')),
  account_id  uuid NOT NULL REFERENCES public.enterprise_accounts(id),
  updated_by  uuid,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (city_branch_id, kind)
);
ALTER TABLE public.clearing_expense_accounts ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  kinds text[];
BEGIN
  IF to_regclass('public.erp_option_masters') IS NOT NULL THEN
    -- every kind any earlier release allows, every kind already stored, and the six new ones
    SELECT array_agg(DISTINCT k) INTO kinds FROM (
      SELECT unnest(ARRAY['quantity_name', 'divide_type', 'price_type', 'quality_detail',
        'sales_payment_type', 'sales_payment_method', 'sales_payment_condition', 'container_type', 'container_size', 'sales_unit',
        'payment_condition', 'payment_method', 'send_receive_term', 'ship_type', 'truck_name', 'print_currency',
        'transfer_destination', 'expense_bill_type', 'next_action', 'container_name',
        'order_type_import', 'order_type_export', 'order_type_transit', 'order_type_in_transit', 'order_type_re_export', 'order_type_domestic']) AS k
      UNION SELECT kind FROM public.erp_option_masters
    ) all_kinds;
    ALTER TABLE public.erp_option_masters DROP CONSTRAINT IF EXISTS erp_option_masters_kind_check;
    EXECUTE format('ALTER TABLE public.erp_option_masters ADD CONSTRAINT erp_option_masters_kind_check CHECK (kind = ANY (%L::text[]))', kinds);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
