-- Owner 19-Dec-2026: more charge types for the expense bills of a load (P/S Transfer Journal → Add Expense Bill).
-- Widens the existing CHECK on expenses_bills.expense_kind. Additive and idempotent: every existing value stays valid,
-- no row is changed, no column or table is added.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.expenses_bills'::regclass AND conname = 'expenses_bills_expense_kind_check') THEN
    ALTER TABLE public.expenses_bills DROP CONSTRAINT expenses_bills_expense_kind_check;
  END IF;
  ALTER TABLE public.expenses_bills
    ADD CONSTRAINT expenses_bills_expense_kind_check
    CHECK (expense_kind IS NULL OR expense_kind IN (
      'customs','clearing_agent','truck','shipping_line','other',
      'port_terminal','warehouse_storage','loading_labour','border_transit','insurance','inspection','commission'));
END $$;
