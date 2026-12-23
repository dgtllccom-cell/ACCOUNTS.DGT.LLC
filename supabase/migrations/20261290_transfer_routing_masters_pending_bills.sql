-- Owner 23-Dec-2026: P/S Journal → Transfer form.
-- 1. Three more Option Master lists, so "+ New" in the transfer form saves a name once for the whole ERP
--    (Settings → Option Masters): transfer_destination, expense_bill_type, next_action.
--    The forms keep their built-in choices; the master only holds the names users add. No rows are inserted here.
-- 2. bill_expense_pending_bills: an expense bill type saved from the transfer form WITHOUT an amount
--    (Truck, Shipping Line, Customs, Clearing Agent …). It is listed under its bill in Purchase / Sales Expenses
--    (Expense Bills (TX) column); opening it there completes the real Expenses Bill (amount, accounts, posting rules
--    unchanged) and links it back here. No posting, no money: just the pending list.
-- Additive and idempotent: no existing row or column is changed.
DO $$
BEGIN
  IF to_regclass('public.erp_option_masters') IS NOT NULL THEN
    ALTER TABLE public.erp_option_masters DROP CONSTRAINT IF EXISTS erp_option_masters_kind_check;
    ALTER TABLE public.erp_option_masters
      ADD CONSTRAINT erp_option_masters_kind_check
      CHECK (kind IN ('quantity_name', 'divide_type', 'price_type', 'quality_detail',
        'sales_payment_type', 'sales_payment_method', 'sales_payment_condition', 'container_type', 'container_size', 'sales_unit',
        'payment_condition', 'payment_method', 'send_receive_term', 'ship_type', 'truck_name', 'print_currency',
        'transfer_destination', 'expense_bill_type', 'next_action'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.bill_expense_pending_bills (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bill_expense_id    uuid NOT NULL REFERENCES public.bill_expenses(id) ON DELETE CASCADE,
  lane_id            uuid,
  seq                integer NOT NULL,
  expense_kind       text NOT NULL,
  type_label         text NOT NULL,
  party_mode         text NOT NULL DEFAULT 'direct' CHECK (party_mode IN ('direct', 'own_office', 'others')),
  country_id         uuid,
  country_branch_id  uuid,
  city_branch_id     uuid,
  agent_user_id      uuid,
  account_id         uuid,
  party_label        text,
  status             text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'cancelled')),
  expenses_bill_id   uuid REFERENCES public.expenses_bills(id),
  created_by         uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  completed_at       timestamptz,
  UNIQUE (bill_expense_id, seq)
);
CREATE INDEX IF NOT EXISTS bill_expense_pending_bills_be_idx ON public.bill_expense_pending_bills (bill_expense_id, status);
ALTER TABLE public.bill_expense_pending_bills ENABLE ROW LEVEL SECURITY;
