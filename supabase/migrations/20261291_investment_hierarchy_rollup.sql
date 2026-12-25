-- Investment account hierarchy: Super Admin (USD) -> Country -> Branch.
-- Branch accounts post normally; Country and Global accounts are roll-up only (no direct entries).
-- Every branch posting rolls up automatically through enterprise_accounts.parent_id.
-- Each roznamcha line already stores the day's rate (usd_rate) and usd_amount; the view exposes them.

alter table public.enterprise_accounts add column if not exists investment_level text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'enterprise_accounts_investment_level_chk') then
    alter table public.enterprise_accounts add constraint enterprise_accounts_investment_level_chk
      check (investment_level is null or investment_level in ('global', 'country', 'branch'));
  end if;
end $$;
create index if not exists enterprise_accounts_investment_level_idx on public.enterprise_accounts (investment_level) where investment_level is not null;

-- ---------------------------------------------------------------- roll-up accounts may never receive a direct posting
create or replace function public.investment_posting_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_account uuid; v_currency text; v_level text; e record;
begin
  v_account := coalesce((select l.enterprise_account_id from ledgers l where l.id = new.ledger_id), new.enterprise_account_id);
  if v_account is null then return new; end if;

  select ea.investment_level into v_level from enterprise_accounts ea where ea.id = v_account;
  if v_level in ('global', 'country') then
    raise exception 'INVESTMENT_ROLLUP_ONLY: the % Investment account takes no direct entries; post to a branch Investment account', v_level using errcode = 'P0001';
  end if;

  if not is_investment_account(v_account) then return new; end if;

  if tg_table_name = 'roznamcha_lines' then
    select r.country_id, r.country_branch_id, r.city_branch_id, r.created_by into e from roznamcha_entries r where r.id = new.roznamcha_entry_id;
  else
    select b.country_id, b.country_branch_id, b.city_branch_id, b.created_by into e from ledger_posting_batches b where b.id = new.batch_id;
  end if;

  select upper(ea.currency) into v_currency from enterprise_accounts ea where ea.id = v_account;
  if upper(new.currency) is distinct from v_currency then
    raise exception 'INVESTMENT_CURRENCY_MISMATCH: this Investment account is kept in %', v_currency using errcode = 'P0001';
  end if;

  if investment_is_global_admin(e.created_by) then return new; end if;
  if (coalesce(new.debit, 0) > 0 and not investment_branch_may_post(v_account, e.country_id, e.country_branch_id, e.city_branch_id, 'debit'))
  or (coalesce(new.credit, 0) > 0 and not investment_branch_may_post(v_account, e.country_id, e.country_branch_id, e.city_branch_id, 'credit')) then
    raise exception 'INVESTMENT_POSTING_DENIED: the posting branch is not authorized for this Investment account' using errcode = '42501';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------- account factory (account + ledger in one step)
create or replace function public.investment_make_account(
  p_level text, p_name text, p_code text, p_currency text,
  p_country uuid, p_country_branch uuid, p_city_branch uuid, p_parent uuid, p_domain text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_scope text; v_seq bigint; v_existing uuid; v_parent_ledger uuid;
begin
  v_scope := case p_level when 'global' then 'super_admin' when 'country' then 'country' else 'city_branch' end;
  perform pg_advisory_xact_lock(hashtext('investment_make_account'));

  select ea.id into v_existing from enterprise_accounts ea
   where ea.deleted_at is null and ea.investment_level = p_level
     and ea.country_id is not distinct from p_country and ea.city_branch_id is not distinct from p_city_branch
     and upper(ea.currency) = upper(p_currency) limit 1;
  if v_existing is not null then return v_existing; end if;

  select coalesce(max(account_serial_number), 0) + 1 into v_seq from enterprise_accounts;
  select l.id into v_parent_ledger from ledgers l where l.enterprise_account_id = p_parent and l.deleted_at is null limit 1;

  insert into enterprise_accounts (
    scope, operational_domain, category, country_id, country_branch_id, city_branch_id, parent_id,
    code, account_number, customer_number, account_serial_number, country_serial_number, branch_serial_number,
    creation_date, branch_code, branch_account_sequence, name, kind, currency, status, investment_level
  ) values (
    v_scope::ledger_scope, coalesce(p_domain, 'business'), 'AN', p_country, p_country_branch, p_city_branch, p_parent,
    p_code, p_code, p_code, v_seq, p_code, p_code,
    now(), p_code, v_seq, p_name, 'equity', upper(p_currency), 'active', p_level
  ) returning id into v_id;

  insert into ledgers (scope, country_id, country_branch_id, city_branch_id, enterprise_account_id, parent_ledger_id,
                       code, name, currency, opening_balance, current_balance, debit_total, credit_total, normal_balance, is_active)
  values (v_scope::ledger_scope, p_country, p_country_branch, p_city_branch, v_id, v_parent_ledger,
          p_code, p_name, upper(p_currency), 0, 0, 0, 0, 'credit'::ledger_direction, true);
  return v_id;
end $$;

-- ---------------------------------------------------------------- global + country accounts
create or replace function public.investment_ensure_global() returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from enterprise_accounts where investment_level = 'global' and deleted_at is null limit 1;
  if v is not null then return v; end if;
  return investment_make_account('global', 'Super Admin Investment Account', 'INV-GLOBAL', 'USD', null, null, null, null, 'business');
end $$;

create or replace function public.investment_ensure_country(p_country uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare c record; v uuid; g uuid;
begin
  select id, name, iso2, currency_code into c from countries where id = p_country and deleted_at is null;
  if c.id is null then return null; end if;
  select id into v from enterprise_accounts where investment_level = 'country' and country_id = p_country and deleted_at is null limit 1;
  if v is not null then return v; end if;
  g := investment_ensure_global();
  return investment_make_account('country', c.name || ' Investment Account', 'INV-' || upper(coalesce(nullif(c.iso2, ''), left(c.id::text, 6))),
                                 coalesce(nullif(c.currency_code, ''), 'USD'), c.id, null, null, g, 'business');
end $$;

-- ---------------------------------------------------------------- branch account, linked to its country account
create or replace function public.investment_ensure_branch(p_branch uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare b record; v uuid; cty uuid; v_domain text;
begin
  select id, name, code, country_id, country_branch_id, local_currency, coalesce(operational_domain, 'business') as domain into b
    from city_branches where id = p_branch and deleted_at is null;
  if b.id is null then return null; end if;
  cty := investment_ensure_country(b.country_id);
  -- an existing branch Investment account (new AN type, or the older Capital type named "Investment") is linked, not duplicated
  select ea.id into v from enterprise_accounts ea
   where ea.deleted_at is null and ea.city_branch_id = b.id
     and (ea.investment_level = 'branch' or (upper(coalesce(ea.category, '')) = 'AN') or lower(ea.name) like '%investment account%')
   order by (ea.investment_level = 'branch') desc, ea.created_at limit 1;
  if v is not null then
    update enterprise_accounts set parent_id = cty, investment_level = 'branch' where id = v and (parent_id is distinct from cty or investment_level is distinct from 'branch');
    update ledgers set parent_ledger_id = (select l.id from ledgers l where l.enterprise_account_id = cty and l.deleted_at is null limit 1)
      where enterprise_account_id = v and parent_ledger_id is null;
    return v;
  end if;
  return investment_make_account('branch', b.name || ' Investment Account', 'INV-' || upper(b.code), b.local_currency,
                                 b.country_id, b.country_branch_id, b.id, cty, b.domain);
end $$;

-- ---------------------------------------------------------------- automatic creation for every new country / branch
create or replace function public.investment_on_country_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform investment_ensure_country(new.id); return new; end $$;
drop trigger if exists investment_on_country_insert on public.countries;
create trigger investment_on_country_insert after insert on public.countries for each row execute function public.investment_on_country_insert();

create or replace function public.investment_on_branch_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform investment_ensure_branch(new.id); return new; end $$;
drop trigger if exists investment_on_branch_insert on public.city_branches;
create trigger investment_on_branch_insert after insert on public.city_branches for each row execute function public.investment_on_branch_insert();

-- ---------------------------------------------------------------- roll-up view: every branch posting with country, branch, date, day's rate and USD
create or replace view public.investment_rollup_entries with (security_invoker = true) as
select rl.id as line_id,
       re.id as entry_id, re.entry_date, re.voucher_no, re.narration,
       leaf.id as account_id, leaf.name as account_name, leaf.investment_level as level,
       leaf.country_id, co.name as country_name, co.iso2 as country_code,
       leaf.city_branch_id, cb.name as branch_name, cb.code as branch_code,
       upper(rl.currency) as currency, coalesce(rl.debit, 0) as debit, coalesce(rl.credit, 0) as credit,
       rl.usd_rate,
       case when coalesce(rl.debit, 0) > 0 then rl.usd_amount else 0 end as usd_debit,
       case when coalesce(rl.credit, 0) > 0 then rl.usd_amount else 0 end as usd_credit,
       parent.id as country_account_id, (select g.id from enterprise_accounts g where g.investment_level = 'global' and g.deleted_at is null limit 1) as global_account_id
from public.roznamcha_lines rl
join public.enterprise_accounts leaf on leaf.id = coalesce(rl.enterprise_account_id, (select l.enterprise_account_id from public.ledgers l where l.id = rl.ledger_id))
  and leaf.investment_level = 'branch' and leaf.deleted_at is null
join public.roznamcha_entries re on re.id = rl.roznamcha_entry_id and re.deleted_at is null and coalesce(re.status::text, 'posted') <> 'cancelled'
left join public.enterprise_accounts parent on parent.id = leaf.parent_id
left join public.countries co on co.id = leaf.country_id
left join public.city_branches cb on cb.id = leaf.city_branch_id;

-- balances of a level, in own currency and in USD (credit = money put in)
create or replace function public.investment_rollup_summary(p_level text default 'country')
returns table (account_id uuid, account_name text, country_name text, currency text, debit numeric, credit numeric, net_credit numeric, usd_debit numeric, usd_credit numeric, usd_net_credit numeric, entries bigint)
language sql stable security invoker set search_path = public as $$
  with e as (select * from investment_rollup_entries),
  g as (select e.global_account_id as id, 'Super Admin Investment Account'::text as nm, null::text as cn, 'USD'::text as cur,
               0::numeric as d, 0::numeric as c, sum(e.usd_debit) as ud, sum(e.usd_credit) as uc, count(*) as n
        from e group by e.global_account_id),
  c as (select e.country_account_id as id, max(pa.name) as nm, max(e.country_name) as cn, max(e.currency) as cur,
               sum(e.debit) as d, sum(e.credit) as c, sum(e.usd_debit) as ud, sum(e.usd_credit) as uc, count(*) as n
        from e left join enterprise_accounts pa on pa.id = e.country_account_id group by e.country_account_id, e.currency),
  b as (select e.account_id as id, max(e.account_name) as nm, max(e.country_name) as cn, max(e.currency) as cur,
               sum(e.debit) as d, sum(e.credit) as c, sum(e.usd_debit) as ud, sum(e.usd_credit) as uc, count(*) as n
        from e group by e.account_id)
  select x.id, x.nm, x.cn, x.cur, x.d, x.c, x.c - x.d, x.ud, x.uc, x.uc - x.ud, x.n
  from (select * from g where p_level = 'global' union all select * from c where p_level = 'country' union all select * from b where p_level = 'branch') x
$$;

-- ---------------------------------------------------------------- backfill existing countries and branches
do $$ declare r record; begin
  perform investment_ensure_global();
  for r in select id from countries where deleted_at is null loop perform investment_ensure_country(r.id); end loop;
  for r in select id from city_branches where deleted_at is null loop perform investment_ensure_branch(r.id); end loop;
end $$;
