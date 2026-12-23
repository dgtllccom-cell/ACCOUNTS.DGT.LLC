-- allocate_purchase_order_serials(): the serial floor was taken from purchase_orders AND every
-- backup_* / cleanup_backup_* schema. Old backup copies (Oct 2026) hold serial 3, so after the live
-- test bills were removed the first real bill still got ...-0004 instead of ...-0001/0002.
-- The floor now comes from the LIVE table only. The persistent counters in transaction_serial_sequences
-- still never go backwards (GREATEST(...)), so a deleted live bill's number is never reused.
CREATE OR REPLACE FUNCTION public.allocate_purchase_order_serials(p_country_prefix text, p_branch_prefix text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_cp text := UPPER(NULLIF(TRIM(p_country_prefix), ''));
  v_bp text := UPPER(NULLIF(TRIM(p_branch_prefix), ''));
  v_floor bigint;
  v_global bigint;
  v_country bigint;
  v_branch bigint;
BEGIN
  SELECT COALESCE(MAX(super_admin_serial_number::bigint), 0) INTO v_floor
    FROM public.purchase_orders WHERE super_admin_serial_number ~ '^[0-9]+$';
  INSERT INTO public.transaction_serial_sequences (scope_type, scope_key, entity_type, prefix, next_value)
  VALUES ('global', 'GLOBAL', 'purchase_order', 'PO', v_floor + 2)
  ON CONFLICT (scope_type, scope_key, entity_type)
  DO UPDATE SET next_value = GREATEST(transaction_serial_sequences.next_value, v_floor + 1) + 1, updated_at = now()
  RETURNING next_value - 1 INTO v_global;

  IF v_cp IS NOT NULL THEN
    SELECT COALESCE(MAX(substring(country_transaction_serial_number FROM '^' || v_cp || '-([0-9]+)$')::bigint), 0) INTO v_floor
      FROM public.purchase_orders;
    INSERT INTO public.transaction_serial_sequences (scope_type, scope_key, entity_type, prefix, next_value)
    VALUES ('country', v_cp, 'purchase_order', v_cp, v_floor + 2)
    ON CONFLICT (scope_type, scope_key, entity_type)
    DO UPDATE SET next_value = GREATEST(transaction_serial_sequences.next_value, v_floor + 1) + 1, updated_at = now()
    RETURNING next_value - 1 INTO v_country;
  END IF;

  IF v_bp IS NOT NULL THEN
    SELECT COALESCE(MAX(GREATEST(
             COALESCE(substring(branch_transaction_serial_number FROM '^' || v_bp || '-([0-9]+)$')::bigint, 0),
             COALESCE(substring(purchase_order_no FROM '^' || v_bp || '-([0-9]+)$')::bigint, 0))), 0) INTO v_floor
      FROM public.purchase_orders;
    INSERT INTO public.transaction_serial_sequences (scope_type, scope_key, entity_type, prefix, next_value)
    VALUES ('prefix', v_bp, 'purchase_order', v_bp, v_floor + 2)
    ON CONFLICT (scope_type, scope_key, entity_type)
    DO UPDATE SET next_value = GREATEST(transaction_serial_sequences.next_value, v_floor + 1) + 1, updated_at = now()
    RETURNING next_value - 1 INTO v_branch;
  END IF;

  RETURN jsonb_build_object(
    'superAdminSerialNumber', lpad(v_global::text, 8, '0'),
    'countryTransactionSerialNumber', CASE WHEN v_country IS NULL THEN NULL ELSE v_cp || '-' || lpad(v_country::text, 6, '0') END,
    'branchTransactionSerialNumber', CASE WHEN v_branch IS NULL THEN NULL ELSE v_bp || '-' || lpad(v_branch::text, 4, '0') END
  );
END;
$function$;
