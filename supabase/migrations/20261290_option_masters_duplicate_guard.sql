-- Additive migration: Normalized DB-level duplicate prevention for all Option Masters categories
-- Prevents duplicates caused by capitalization, leading/trailing spaces, or repeated internal spaces.

DO $$
BEGIN
  IF to_regclass('public.erp_option_masters') IS NOT NULL THEN
    ALTER TABLE public.erp_option_masters DROP CONSTRAINT IF EXISTS erp_option_masters_kind_check;
    ALTER TABLE public.erp_option_masters
      ADD CONSTRAINT erp_option_masters_kind_check
      CHECK (kind IN (
        'quantity_name',
        'divide_type',
        'price_type',
        'quality_detail',
        'payment_condition',
        'payment_method',
        'send_receive_term',
        'ship_type',
        'truck_name',
        'print_currency',
        'sales_payment_type',
        'sales_payment_method',
        'sales_payment_condition',
        'container_type',
        'container_size',
        'sales_unit'
      ));

    CREATE UNIQUE INDEX IF NOT EXISTS erp_option_masters_kind_norm_code_uq
      ON public.erp_option_masters (kind, lower(regexp_replace(btrim(code), '\s+', ' ', 'g')))
      WHERE deleted_at IS NULL;

    CREATE UNIQUE INDEX IF NOT EXISTS erp_option_masters_kind_norm_name_uq
      ON public.erp_option_masters (kind, lower(regexp_replace(btrim(name), '\s+', ' ', 'g')))
      WHERE deleted_at IS NULL;
  END IF;
END $$;
