-- Migration: 20261267_warehouse_account_numbers.sql
-- Add permanent account_no column to warehouses for Warehouse Account Register.
-- WH-001, WH-002, ... for general warehouses; CS-001, CS-002, ... for cold stores.
-- Idempotent: safe to run multiple times.

ALTER TABLE public.warehouses
  ADD COLUMN IF NOT EXISTS account_no TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS warehouses_account_no_uidx
  ON public.warehouses (account_no)
  WHERE deleted_at IS NULL AND account_no IS NOT NULL;

-- Auto-generate account numbers for existing warehouses that don't have one yet.
-- Warehouses: WH-001, WH-002 ... Cold Stores: CS-001, CS-002 ...
DO $$
DECLARE
  r RECORD;
  wh_seq INT := 0;
  cs_seq INT := 0;
  new_no TEXT;
BEGIN
  -- Count existing to continue sequence
  SELECT coalesce(max(substring(account_no FROM 4)::int), 0) INTO wh_seq
    FROM public.warehouses WHERE account_no LIKE 'WH-%' AND deleted_at IS NULL;
  SELECT coalesce(max(substring(account_no FROM 4)::int), 0) INTO cs_seq
    FROM public.warehouses WHERE account_no LIKE 'CS-%' AND deleted_at IS NULL;

  FOR r IN
    SELECT id, warehouse_type FROM public.warehouses
    WHERE deleted_at IS NULL AND account_no IS NULL
    ORDER BY created_at
  LOOP
    IF lower(coalesce(r.warehouse_type, '')) LIKE '%cold%' THEN
      cs_seq := cs_seq + 1;
      new_no := 'CS-' || lpad(cs_seq::text, 3, '0');
    ELSE
      wh_seq := wh_seq + 1;
      new_no := 'WH-' || lpad(wh_seq::text, 3, '0');
    END IF;
    UPDATE public.warehouses SET account_no = new_no WHERE id = r.id;
  END LOOP;
END;
$$;

-- Function to auto-assign account_no on INSERT when not provided
CREATE OR REPLACE FUNCTION public.warehouse_set_account_no()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  next_seq INT;
  prefix TEXT;
BEGIN
  IF NEW.account_no IS NULL THEN
    IF lower(coalesce(NEW.warehouse_type, '')) LIKE '%cold%' THEN
      prefix := 'CS-';
      SELECT coalesce(max(substring(account_no FROM 4)::int), 0) + 1 INTO next_seq
        FROM public.warehouses WHERE account_no LIKE 'CS-%' AND deleted_at IS NULL;
    ELSE
      prefix := 'WH-';
      SELECT coalesce(max(substring(account_no FROM 4)::int), 0) + 1 INTO next_seq
        FROM public.warehouses WHERE account_no LIKE 'WH-%' AND deleted_at IS NULL;
    END IF;
    NEW.account_no := prefix || lpad(next_seq::text, 3, '0');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_warehouse_account_no ON public.warehouses;
CREATE TRIGGER trg_warehouse_account_no
  BEFORE INSERT ON public.warehouses
  FOR EACH ROW EXECUTE FUNCTION public.warehouse_set_account_no();

NOTIFY pgrst, 'reload schema';
