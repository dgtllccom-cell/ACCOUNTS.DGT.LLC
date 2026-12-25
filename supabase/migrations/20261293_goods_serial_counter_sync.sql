-- Goods serials: the 'goods' counters in transaction_serial_sequences started at 1 although goods
-- already carry GOOD-SA-00000001..N, so the next new good reused GOOD-SA-00000001 (duplicate serial).
-- 1) Re-number any later duplicate, 2) move every 'goods' counter above the highest serial in use.
DO $$
DECLARE
  v_max bigint;
  r record;
BEGIN
  SELECT COALESCE(MAX(NULLIF(regexp_replace(super_admin_serial, '\D', '', 'g'), '')::bigint), 0)
    INTO v_max FROM public.goods WHERE super_admin_serial LIKE 'GOOD-SA-%';

  FOR r IN
    SELECT id FROM (
      SELECT id, row_number() OVER (PARTITION BY super_admin_serial ORDER BY created_at, id) AS rn
      FROM public.goods WHERE super_admin_serial IS NOT NULL
    ) d WHERE rn > 1 ORDER BY id
  LOOP
    v_max := v_max + 1;
    UPDATE public.goods SET
      super_admin_serial = 'GOOD-SA-' || LPAD(v_max::text, 8, '0'),
      country_serial     = 'GLB-GOOD-' || LPAD(v_max::text, 8, '0'),
      branch_serial      = 'GLB-GOOD-' || LPAD(v_max::text, 8, '0'),
      entry_serial       = 'GOOD/GLB/' || LPAD(v_max::text, 8, '0')
    WHERE id = r.id;
  END LOOP;

  UPDATE public.transaction_serial_sequences
     SET next_value = GREATEST(next_value, v_max + 1), updated_at = NOW()
   WHERE entity_type = 'goods';
END $$;
