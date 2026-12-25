-- A country Investment account exists only for a country that has a branch (created with the first branch, not with the country).
drop trigger if exists investment_on_country_insert on public.countries;
drop function if exists public.investment_on_country_insert();

-- Retire the empty country accounts created by the first backfill of 20261291 (no branch below, no posting ever).
with empty as (
  select ea.id from public.enterprise_accounts ea
  where ea.investment_level = 'country' and ea.deleted_at is null
    and not exists (select 1 from public.enterprise_accounts b where b.parent_id = ea.id and b.deleted_at is null)
    and not exists (select 1 from public.roznamcha_lines rl where rl.enterprise_account_id = ea.id)
), l as (
  update public.ledgers set deleted_at = now(), is_active = false where enterprise_account_id in (select id from empty) and deleted_at is null returning 1
)
update public.enterprise_accounts set deleted_at = now() where id in (select id from empty);
