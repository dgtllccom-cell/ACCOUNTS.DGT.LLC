-- Purchase Expenses — Bill Flow (owner brief 2026-12-04)
--
-- A Purchase Expenses bill is an ordinary Expenses Bill (public.expenses_bills + expenses_bill_lines) that is LINKED to
-- the purchase bill it was raised against (the bill_expenses register row of that Purchase Booking / Local Purchase /
-- Shipping-BL / Clearing bill). Nothing new is posted here: saving and "Transfer to Journal" keep using the existing
-- POST /api/erp/expenses and POST /api/erp/expenses/transfer (balanced Roznamcha posting).
--
-- Additive only: two nullable columns + one index. Existing expense bills keep NULL in both (= stand-alone bills).

ALTER TABLE public.expenses_bills
  ADD COLUMN IF NOT EXISTS bill_expense_id uuid REFERENCES public.bill_expenses(id),
  ADD COLUMN IF NOT EXISTS expense_kind text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expenses_bills_expense_kind_chk') THEN
    ALTER TABLE public.expenses_bills
      ADD CONSTRAINT expenses_bills_expense_kind_chk
      CHECK (expense_kind IS NULL OR expense_kind IN ('clearing_agent', 'shipping_line', 'other'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS expenses_bills_bill_expense_idx
  ON public.expenses_bills (bill_expense_id)
  WHERE bill_expense_id IS NOT NULL AND deleted_at IS NULL;

COMMENT ON COLUMN public.expenses_bills.bill_expense_id IS 'Purchase bill (bill_expenses register row) this expense bill was raised against; NULL = stand-alone expense bill.';
COMMENT ON COLUMN public.expenses_bills.expense_kind IS 'Purchase-expense bill type chosen in the Add Expense flow: clearing_agent | shipping_line | other.';
