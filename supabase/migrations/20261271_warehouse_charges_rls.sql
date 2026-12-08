-- ============================================================================
-- 20261271 — Close the public API path on the warehouse charge tables (20261270)
--
-- New public tables inherit Supabase default privileges, which grant the anon and
-- authenticated API roles SELECT / INSERT / UPDATE / DELETE / TRUNCATE. These three
-- tables are server-only (read and written through withLocalPg as the table owner),
-- so enable row level security with no policies and revoke the API grants — the same
-- rule as 20261269_sales_loading_bill_parties. The owner connection is unaffected.
-- Idempotent; no data is read or changed.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t text;
  api_roles text := 'PUBLIC';
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN api_roles := api_roles || ', anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN api_roles := api_roles || ', authenticated'; END IF;
  FOREACH t IN ARRAY ARRAY['warehouse_rate_masters', 'warehouse_charge_invoices', 'document_html_templates'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      EXECUTE format('REVOKE ALL ON public.%I FROM %s', t, api_roles);
    END IF;
  END LOOP;
END
$$;

COMMIT;
