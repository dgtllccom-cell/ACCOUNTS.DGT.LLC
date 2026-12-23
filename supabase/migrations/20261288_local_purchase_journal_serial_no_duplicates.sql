-- Local Purchase bill numbers (LP-JRN-xxxxxxxx) could repeat: the global counter had been reset after test bills were
-- removed, so a newly accepted bill was issued a number an older posted bill already held. next_entity_serial() now skips
-- any LP-JRN number that is already on a live local_purchases row (same loop/skip approach as DRV/CRV/BUS/CSH/BNK), and a
-- unique index makes a repeat impossible. Existing data was corrected first (no duplicates remain).
CREATE OR REPLACE FUNCTION public.next_entity_serial(p_scope_type text, p_scope_key text, p_entity_type text, p_prefix text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_next bigint;
  v_prefix text;
  v_scope_key text;
  v_scope_type text;
  v_entity_type text;
  v_result text;
  v_attempt int := 0;
BEGIN
  v_prefix := UPPER(COALESCE(NULLIF(TRIM(p_prefix), ''), 'SER'));
  v_entity_type := LOWER(COALESCE(NULLIF(TRIM(p_entity_type), ''), 'general'));

  IF v_prefix IN ('DRV', 'CRV') THEN
    v_scope_type := 'global';
    v_scope_key := 'GLOBAL';
  ELSE
    v_scope_type := LOWER(COALESCE(NULLIF(TRIM(p_scope_type), ''), 'global'));
    v_scope_key := COALESCE(NULLIF(TRIM(p_scope_key), ''), 'GLOBAL');
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    IF v_attempt > 1000 THEN
      RAISE EXCEPTION 'next_entity_serial: Exceeded 1000 attempts allocating unique serial for %', v_prefix;
    END IF;

    INSERT INTO public.transaction_serial_sequences (scope_type, scope_key, entity_type, prefix, next_value)
    VALUES (v_scope_type, v_scope_key, v_entity_type, v_prefix, 2)
    ON CONFLICT (scope_type, scope_key, entity_type)
    DO UPDATE SET
      next_value = transaction_serial_sequences.next_value + 1,
      prefix = EXCLUDED.prefix,
      updated_at = NOW()
    RETURNING transaction_serial_sequences.next_value - 1 INTO v_next;

    v_result := v_prefix || '-' || LPAD(v_next::text, 8, '0');

    IF v_prefix IN ('DRV', 'CRV') THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.roznamcha_entries
        WHERE voucher_no = v_result AND deleted_at IS NULL
      ) THEN
        EXIT;
      END IF;
    ELSIF v_prefix IN ('BUS', 'CSH', 'BNK') THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.roznamcha_entries
        WHERE journal_no = v_result AND deleted_at IS NULL
      ) THEN
        EXIT;
      END IF;
    ELSIF v_prefix = 'LP-JRN' THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.local_purchases
        WHERE journal_serial_no = v_result AND deleted_at IS NULL
      ) THEN
        EXIT;
      END IF;
    ELSE
      EXIT;
    END IF;
  END LOOP;

  RETURN v_result;
END;
$function$;

CREATE UNIQUE INDEX IF NOT EXISTS local_purchases_journal_serial_no_uq
  ON public.local_purchases (journal_serial_no)
  WHERE journal_serial_no IS NOT NULL AND deleted_at IS NULL;
