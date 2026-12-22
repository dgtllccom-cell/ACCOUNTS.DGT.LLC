-- Option Masters: one more pick-list kind, quality_detail (the "Quality / Extra Details" texts of a goods line),
-- written once and offered again in the drop-down on every bill. Additive: widens the kind check only.
DO $$
BEGIN
  IF to_regclass('public.erp_option_masters') IS NOT NULL THEN
    ALTER TABLE public.erp_option_masters DROP CONSTRAINT IF EXISTS erp_option_masters_kind_check;
    ALTER TABLE public.erp_option_masters
      ADD CONSTRAINT erp_option_masters_kind_check
      CHECK (kind IN ('quantity_name', 'divide_type', 'price_type', 'quality_detail'));
  END IF;
END $$;
