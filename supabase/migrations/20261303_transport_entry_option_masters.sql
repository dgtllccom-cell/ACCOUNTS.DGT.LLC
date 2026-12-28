-- Transport entries (BL, Truck, Air, Train): their lists stand in Settings, Option Masters. Only the allowed kinds of
-- public.erp_option_masters grow: every kind any earlier release allows, every kind already stored, and the seven new ones.
-- No row is written, changed or deleted. Safe to run twice.
DO $$
DECLARE
  kinds text[];
BEGIN
  IF to_regclass('public.erp_option_masters') IS NOT NULL THEN
    SELECT array_agg(DISTINCT k) INTO kinds FROM (
      SELECT unnest(ARRAY['quantity_name', 'divide_type', 'price_type', 'quality_detail',
        'sales_payment_type', 'sales_payment_method', 'sales_payment_condition', 'container_type', 'container_size', 'sales_unit',
        'payment_condition', 'payment_method', 'send_receive_term', 'ship_type', 'truck_name', 'print_currency',
        'transfer_destination', 'expense_bill_type', 'next_action', 'container_name',
        'order_type_import', 'order_type_export', 'order_type_transit', 'order_type_in_transit', 'order_type_re_export', 'order_type_domestic',
        'booking_company_type', 'booking_company', 'vessel_name', 'transport_company', 'airline', 'rail_operator', 'truck_type']) AS k
      UNION SELECT kind FROM public.erp_option_masters
      -- what the rule allows today, so a kind another release added stays allowed
      UNION SELECT (regexp_matches(pg_get_constraintdef(oid), '[a-z][a-z0-9_]+(?=[,}''])', 'g'))[1] FROM pg_constraint
        WHERE conrelid = 'public.erp_option_masters'::regclass AND conname = 'erp_option_masters_kind_check'
    ) all_kinds;
    ALTER TABLE public.erp_option_masters DROP CONSTRAINT IF EXISTS erp_option_masters_kind_check;
    EXECUTE format('ALTER TABLE public.erp_option_masters ADD CONSTRAINT erp_option_masters_kind_check CHECK (kind = ANY (%L::text[]))', kinds);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
