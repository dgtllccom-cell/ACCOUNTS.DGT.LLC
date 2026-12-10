-- Link a standalone expense bill to the source bill (Purchase / Sales Expenses register row)
-- it belongs to, and record its kind. Additive, nullable, idempotent: existing rows and code
-- keep working untouched. No new table. Mirrors what the Testing DB already carries.
ALTER TABLE public.expenses_bills
  ADD COLUMN IF NOT EXISTS bill_expense_id uuid,
  ADD COLUMN IF NOT EXISTS expense_kind text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.expenses_bills'::regclass AND conname = 'expenses_bills_bill_expense_id_fkey') THEN
    ALTER TABLE public.expenses_bills
      ADD CONSTRAINT expenses_bills_bill_expense_id_fkey
      FOREIGN KEY (bill_expense_id) REFERENCES public.bill_expenses(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.expenses_bills'::regclass AND conname = 'expenses_bills_expense_kind_check') THEN
    ALTER TABLE public.expenses_bills
      ADD CONSTRAINT expenses_bills_expense_kind_check
      CHECK (expense_kind IS NULL OR expense_kind IN ('customs','clearing_agent','truck','shipping_line','other'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS expenses_bills_bill_expense_idx
  ON public.expenses_bills (bill_expense_id)
  WHERE bill_expense_id IS NOT NULL AND deleted_at IS NULL;
