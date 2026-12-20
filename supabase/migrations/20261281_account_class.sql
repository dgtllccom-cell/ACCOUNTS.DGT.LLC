-- Additive only: optional account Class (A/B/C/D) shown in the Account Registry.
-- Nullable, no default, no data rewrite; existing numbering, validation and permissions are untouched.
ALTER TABLE public.enterprise_accounts
  ADD COLUMN IF NOT EXISTS account_class text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'enterprise_accounts_account_class_chk'
  ) THEN
    ALTER TABLE public.enterprise_accounts
      ADD CONSTRAINT enterprise_accounts_account_class_chk
      CHECK (account_class IS NULL OR account_class IN ('A', 'B', 'C', 'D'));
  END IF;
END $$;
