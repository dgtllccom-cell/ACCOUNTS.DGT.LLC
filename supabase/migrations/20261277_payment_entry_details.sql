-- ============================================================================
-- 20261277 — Details and files of a bill payment (bank / cash / exchange / business)
--
-- One row per posted bill payment: who received it, the transfer number, the ID and the
-- slip that were entered with it. Money stays only in purchase_order_payments,
-- sales_order_payments and the Roznamcha; this table holds no amount.
--
-- Additive and idempotent. No existing row is read or changed. Server-only table:
-- row level security is on without policies and the public API roles have no grant.
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.payment_entry_details (
  payment_id uuid PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('purchase', 'sales')),
  category text NOT NULL CHECK (category IN ('bank', 'cash', 'exchange', 'business')),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  files jsonb NOT NULL DEFAULT '[]'::jsonb,
  replaces_payment_id uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS payment_entry_details_replaces_idx
  ON public.payment_entry_details (replaces_payment_id) WHERE replaces_payment_id IS NOT NULL;

DO $$
DECLARE
  api_roles text := 'PUBLIC';
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN api_roles := api_roles || ', anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN api_roles := api_roles || ', authenticated'; END IF;
  EXECUTE 'ALTER TABLE public.payment_entry_details ENABLE ROW LEVEL SECURITY';
  EXECUTE format('REVOKE ALL ON public.payment_entry_details FROM %s', api_roles);
END
$$;

COMMIT;
