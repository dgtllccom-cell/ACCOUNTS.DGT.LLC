-- Truck Names list (owner 31-Dec-2026): Settings → Option Masters → Truck Names. The Purchase Booking "Truck Name"
-- dropdown reads it and its "+ New Truck Name" saves into it. Only the allowed kinds grow (truck_name is kept allowed)
-- and "Open Truck Trailer" is added when missing (production already lists Trailer 20FT / 40FT, Container / Reefer Truck, Local Pickup). No existing row is changed or deleted. Safe to run twice.
DO $$
DECLARE
  kinds text[];
BEGIN
  IF to_regclass('public.erp_option_masters') IS NOT NULL THEN
    SELECT array_agg(DISTINCT k) INTO kinds FROM (
      SELECT unnest(ARRAY['truck_name']) AS k
      UNION SELECT kind FROM public.erp_option_masters
      UNION SELECT (regexp_matches(pg_get_constraintdef(oid), '[a-z][a-z0-9_]+(?=[,}''])', 'g'))[1] FROM pg_constraint
        WHERE conrelid = 'public.erp_option_masters'::regclass AND conname = 'erp_option_masters_kind_check'
    ) all_kinds;
    ALTER TABLE public.erp_option_masters DROP CONSTRAINT IF EXISTS erp_option_masters_kind_check;
    EXECUTE format('ALTER TABLE public.erp_option_masters ADD CONSTRAINT erp_option_masters_kind_check CHECK (kind = ANY (%L::text[]))', kinds);

    INSERT INTO public.erp_option_masters (kind, code, name, sort_order, is_system)
    SELECT 'truck_name', v.code, v.code, v.sort_order, true
    FROM (VALUES ('Open Truck Trailer', 100)) AS v(code, sort_order)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.erp_option_masters m
      WHERE m.kind = 'truck_name' AND lower(m.code) = lower(v.code) AND m.deleted_at IS NULL);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
