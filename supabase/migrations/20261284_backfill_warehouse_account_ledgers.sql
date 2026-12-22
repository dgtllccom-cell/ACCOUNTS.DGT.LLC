-- Warehouse (category WH) accounts must have their own ledger for warehouse expenses and similar postings.
-- Purchase and Sales bills never post to them (the Local Purchase pickers no longer offer WH accounts).
-- Idempotent: only accounts that have no live ledger get one; existing ledgers are untouched.
INSERT INTO public.ledgers (
  scope, country_id, country_branch_id, city_branch_id, enterprise_account_id,
  code, name, currency, opening_balance, current_balance, debit_total, credit_total,
  normal_balance, is_active
)
SELECT
  a.scope, a.country_id, a.country_branch_id, a.city_branch_id, a.id,
  a.code, a.name, upper(coalesce(nullif(a.currency, ''), 'USD')), 0, 0, 0, 0,
  CASE WHEN a.kind IN ('liability', 'equity', 'income') THEN 'credit'::ledger_direction ELSE 'debit'::ledger_direction END,
  true
FROM public.enterprise_accounts a
WHERE a.category = 'WH'
  AND a.deleted_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.ledgers l
    WHERE l.enterprise_account_id = a.id AND l.deleted_at IS NULL
  );
