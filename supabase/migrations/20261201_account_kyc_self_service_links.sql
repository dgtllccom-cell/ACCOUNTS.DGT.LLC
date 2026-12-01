-- =============================================================================
-- Migration: 20261201_account_kyc_self_service_links
-- Purpose  : Extend external_form_links to support account KYC self-service
--            Owner generates a link → customer fills company/bank/customer/
--            warehouse/contract details without logging in
-- =============================================================================

-- ── 1. Add account KYC columns ────────────────────────────────────────────────
alter table external_form_links
  add column if not exists account_id uuid,
  add column if not exists kyc_sections jsonb
    default '["company","bank","customer","warehouse","contract"]'::jsonb,
  add column if not exists submitted_sections jsonb
    default '{}'::jsonb;

-- ── 2. Relax form_type CHECK to include account_kyc ───────────────────────────
alter table external_form_links
  drop constraint if exists external_form_links_form_type_check;

alter table external_form_links
  add constraint external_form_links_form_type_check
    check (form_type in ('customer','employee','company','agent','account_kyc'));

-- ── 3. Index on account_id ────────────────────────────────────────────────────
create index if not exists idx_external_form_links_account_id
  on external_form_links (account_id)
  where account_id is not null;

-- ── 4. Verification ───────────────────────────────────────────────────────────
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_name = 'external_form_links'
      and column_name = 'account_id'
  ) then
    raise notice 'account_kyc columns added to external_form_links';
  else
    raise exception 'account_id column not found after migration';
  end if;
end $$;
