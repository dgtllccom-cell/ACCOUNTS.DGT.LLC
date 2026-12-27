-- ============================================================================
-- 20261296 — Warehouse Expenses Bill (owner design 27-Dec-2026)
--
-- One row per bill made on Daily Cash Roznamcha › Warehouse Expenses Bill, in the warehouse
-- country's own currency, numbered per country (WHB-<ISO>-NNNN): monthly or 10-day storage rent by
-- piece or CBM, optional goods in / out handling, stock statement and the optional
-- cold-store / dry-store details printed on the bill.
--
-- Posting: "Make bill" writes ONE Business Roznamcha entry through the shared posting
-- service (postRoznamchaWithErpSession) with source_module = 'warehouse_bill',
-- source_transaction_type = 'warehouse_expenses_bill', source_transaction_id = warehouse_bills.id.
-- Paying it on the same screen posts DR warehouse ledger / CR cash-bank with
-- source_transaction_type = 'warehouse_expenses_bill_payment' and voucher WHP-<bill no>-NN.
-- The existing unique index roznamcha_entries_source_unique_idx already makes a second
-- entry for the same bill impossible; roznamcha_entry_id below is UNIQUE as well.
--
-- Strictly additive & idempotent. No change to roznamcha / ledger / stock tables.
-- No seed / demo rows. Server-only table: RLS on, API grants revoked (same rule as 20261271).
-- ============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.warehouse_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_no text NOT NULL UNIQUE,
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  period_type text NOT NULL CHECK (period_type IN ('monthly', 'ten_days')),
  date_from date NOT NULL,
  date_to date NOT NULL,
  bill_date date NOT NULL,
  charge_basis text NOT NULL CHECK (charge_basis IN ('piece', 'cbm')),
  rent_rate numeric(18,4) NOT NULL DEFAULT 0,
  include_handling boolean NOT NULL DEFAULT false,
  handling_in_rate numeric(18,4) NOT NULL DEFAULT 0,
  handling_out_rate numeric(18,4) NOT NULL DEFAULT 0,
  include_stock boolean NOT NULL DEFAULT true,
  warehouse_kind text NOT NULL DEFAULT 'dry' CHECK (warehouse_kind IN ('cold', 'dry')),
  -- optional bill details (the warehouse master has no such fields): printed only when filled
  chamber text,
  temperature text,
  humidity text,
  store_bay text,
  insurance_note text,
  -- CBM per unit typed on the bill for lots whose data has no CBM: { "<lot id>": 0.045 }
  cbm_overrides jsonb NOT NULL DEFAULT '{}'::jsonb,
  debit_ledger_id uuid NOT NULL REFERENCES public.ledgers(id),
  credit_ledger_id uuid NOT NULL REFERENCES public.ledgers(id),
  currency text NOT NULL,
  rent_amount numeric(18,2) NOT NULL DEFAULT 0,
  handling_amount numeric(18,2) NOT NULL DEFAULT 0,
  total_amount numeric(18,2) NOT NULL DEFAULT 0,
  -- snapshot of the three tables as billed (rent stretches, handling, stock statement)
  lines_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  country_id uuid,
  country_branch_id uuid,
  city_branch_id uuid,
  roznamcha_entry_id uuid UNIQUE REFERENCES public.roznamcha_entries(id),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (date_to >= date_from),
  CHECK (debit_ledger_id <> credit_ledger_id),
  -- one bill per warehouse and period: re-saving never makes a second bill (or a second posting)
  UNIQUE (warehouse_id, date_from, date_to)
);

CREATE INDEX IF NOT EXISTS idx_warehouse_bills_warehouse_date ON public.warehouse_bills (warehouse_id, bill_date DESC);

DO $$
DECLARE
  api_roles text := 'PUBLIC';
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN api_roles := api_roles || ', anon'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN api_roles := api_roles || ', authenticated'; END IF;
  EXECUTE 'ALTER TABLE public.warehouse_bills ENABLE ROW LEVEL SECURITY';
  EXECUTE format('REVOKE ALL ON public.warehouse_bills FROM %s', api_roles);
END
$$;

COMMIT;
