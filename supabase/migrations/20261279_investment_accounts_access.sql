-- Issue #753: Investment accounts - Shipping Line category, per-account ledger visibility, cross-branch posting grants.
-- Additive and idempotent. Creates NO account, NO balance and NO transaction; the existing Business category is not touched.
-- Rollback: scripts/investment/rollback-20261279.sql
--
-- One decision, used by RLS, by the posting trigger and by the application server (lib/investment/access.ts):
--   READ  : home branch always; other branches by the account's visibility mode + an active grant.
--   POST  : home branch, or an active grant for the posting branch and direction. Posting never implies reading.
--   ADMIN : Global Super Admin everywhere; Country Admin for the accounts of the own country (both domains).
--   DATES : users without history access see only entries of the current business date of the entry's country.

insert into public.account_categories (code, name, description, operational_domain, is_active, sort_order)
select 'AN', 'Investment', 'Investment accounts', d.domain, true, 0
from (values ('business'), ('shipping')) d(domain)
where not exists (
  select 1 from public.account_categories c
  where c.deleted_at is null and c.operational_domain = d.domain and lower(btrim(c.name)) = 'investment'
);

alter table public.countries add column if not exists business_timezone text;
update public.countries c set business_timezone = m.tz
from (values
  ('AE','Asia/Dubai'),('PK','Asia/Karachi'),('AF','Asia/Kabul'),('IR','Asia/Tehran'),('SA','Asia/Riyadh'),
  ('IN','Asia/Kolkata'),('CN','Asia/Shanghai'),('OM','Asia/Muscat'),('TR','Europe/Istanbul'),('UZ','Asia/Tashkent'),
  ('TJ','Asia/Dushanbe'),('TM','Asia/Ashgabat'),('KZ','Asia/Almaty'),('VN','Asia/Ho_Chi_Minh'),('QA','Asia/Qatar'),
  ('KW','Asia/Kuwait'),('BH','Asia/Bahrain'),('IQ','Asia/Baghdad'),('KG','Asia/Bishkek'),('AZ','Asia/Baku'),
  ('RU','Europe/Moscow'),('GB','Europe/London'),('DE','Europe/Berlin'),('MY','Asia/Kuala_Lumpur'),('TH','Asia/Bangkok'),
  ('SG','Asia/Singapore'),('ID','Asia/Jakarta'),('BD','Asia/Dhaka'),('LK','Asia/Colombo'),('KE','Africa/Nairobi')
) m(iso, tz)
where upper(c.iso2) = m.iso and c.business_timezone is null;

-- ---------------------------------------------------------------- tables
create table if not exists public.investment_account_settings (
  enterprise_account_id uuid primary key references public.enterprise_accounts(id),
  ledger_visibility text not null default 'own_branch'
    check (ledger_visibility in ('own_branch', 'selected_branches', 'all_authorized')),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.investment_account_grants (
  id uuid primary key default gen_random_uuid(),
  enterprise_account_id uuid not null references public.enterprise_accounts(id),
  country_id uuid not null references public.countries(id),
  city_branch_id uuid references public.city_branches(id),   -- null = every branch of country_id
  can_read boolean not null default false,
  can_post_debit boolean not null default false,
  can_post_credit boolean not null default false,
  can_view_history boolean not null default false,           -- only ever effective for admin roles
  granted_by uuid references public.profiles(id),
  granted_at timestamptz not null default now(),
  revoked_by uuid references public.profiles(id),
  revoked_at timestamptz
);
create unique index if not exists investment_account_grants_active_uq
  on public.investment_account_grants (enterprise_account_id, country_id, coalesce(city_branch_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where revoked_at is null;

-- One live Investment account per name, currency and branch, also under simultaneous saves.
create unique index if not exists enterprise_accounts_investment_name_uq
  on public.enterprise_accounts (country_id, coalesce(city_branch_id, country_branch_id, country_id), upper(currency), lower(btrim(name)))
  where deleted_at is null and category = 'AN';

-- ---------------------------------------------------------------- decision functions
create or replace function public.is_investment_account(p_account uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from enterprise_accounts ea
    left join account_categories ac on ac.id = ea.category_id
    where ea.id = p_account
      and (upper(coalesce(ea.category, '')) in ('AN', 'INVESTMENT')
           or (ac.code = 'AN' and lower(btrim(ac.name)) = 'investment'))
  )
$$;

create or replace function public.investment_business_date(p_country uuid) returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce((select business_timezone from countries where id = p_country), 'UTC'))::date
$$;

-- tier: 'global' | 'domain' | 'country' | 'main' | 'branch' | 'country_user'. Operations logins hold no financial access.
create or replace function public.investment_user_scopes(p_user uuid)
returns table (tier text, is_admin boolean, country_id uuid, country_branch_id uuid, city_branch_id uuid, domain text)
language sql stable security definer set search_path = public as $$
  select case
           when u.role::text = 'super_admin' and u.access_profile is null and u.operational_domain = 'both' then 'global'
           when u.role::text = 'super_admin' then 'domain'
           when u.role::text = 'country_admin' then 'country'
           when u.role::text = 'country_user' then 'country_user'
           when u.city_branch_id is not null then 'branch'
           else 'main'
         end,
         u.role::text in ('super_admin', 'country_admin', 'main_branch_admin', 'city_branch_admin', 'branch_admin'),
         coalesce(u.country_id, cb.country_id, mb.country_id), coalesce(u.country_branch_id, cb.country_branch_id), u.city_branch_id,
         case when u.role::text = 'super_admin' then coalesce(u.operational_domain, 'business')
              when u.role::text = 'country_admin' and u.access_profile = 'shipping_line' then 'shipping'
              else 'both' end
  from user_role_assignments u
  left join city_branches cb on cb.id = u.city_branch_id
  left join country_branches mb on mb.id = u.country_branch_id
  where u.user_id = p_user and u.is_active and u.deleted_at is null
    and (u.effective_from is null or u.effective_from <= current_date)
    and (u.effective_to is null or u.effective_to >= current_date)
    and coalesce(u.access_profile, '') <> 'operations'
    and (u.city_branch_id is null or (cb.deleted_at is null and cb.status::text not in ('inactive', 'closed')))
$$;

create or replace function public.investment_account_access(p_user uuid, p_account uuid)
returns table (can_read boolean, can_view_history boolean, can_manage boolean)
language sql stable security definer set search_path = public as $$
  with a as (
    select ea.id, ea.country_id, ea.country_branch_id, ea.city_branch_id, coalesce(ea.operational_domain, 'business') as domain,
           coalesce((select s.ledger_visibility from investment_account_settings s where s.enterprise_account_id = ea.id), 'own_branch') as mode
    from enterprise_accounts ea where ea.id = p_account
  ), s as (select * from investment_user_scopes(p_user)),
  own as (
    select s.is_admin as hist, s.tier in ('global', 'country') as manage
    from a join s on
         s.tier = 'global'
      or (s.tier = 'domain' and a.domain in (s.domain, 'both'))
      or (s.tier = 'country' and s.country_id = a.country_id and (s.domain = 'both' or a.domain in (s.domain, 'both')))
      or (s.tier = 'main' and s.country_branch_id = a.country_branch_id)
      or (s.tier = 'branch' and s.city_branch_id = a.city_branch_id)
  ), granted as (
    select s.is_admin and g.can_view_history as hist, false as manage
    from a
    join investment_account_grants g on g.enterprise_account_id = a.id and g.revoked_at is null
    join s on s.tier in ('country', 'country_user', 'main', 'branch') and s.country_id = g.country_id
          and (g.city_branch_id is null or s.tier in ('country', 'country_user') or g.city_branch_id = s.city_branch_id
               or (s.tier = 'main' and exists (select 1 from city_branches cb where cb.id = g.city_branch_id and cb.country_branch_id = s.country_branch_id)))
    where (a.mode = 'selected_branches' and g.can_read) or a.mode = 'all_authorized'
  ), u as (select * from own union all select * from granted)
  select count(*) > 0, coalesce(bool_or(hist), false), coalesce(bool_or(manage), false) from u
$$;

create or replace function public.investment_account_visible(p_user uuid, p_account uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_account is null or not is_investment_account(p_account)
      or coalesce((select x.can_read from investment_account_access(p_user, p_account) x), false)
$$;

-- True only for an Investment account this user may read (used to widen a domain / country filter, never to narrow one).
create or replace function public.investment_account_readable(p_user uuid, p_account uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select p_account is not null and is_investment_account(p_account)
     and coalesce((select x.can_read from investment_account_access(p_user, p_account) x), false)
$$;

-- A line of an Investment account: reader + (history access or the entry's current branch-local business date).
create or replace function public.investment_line_visible(p_user uuid, p_account uuid, p_country uuid, p_date date, p_created_by uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_account is null or not is_investment_account(p_account) or coalesce((
    select (x.can_read and x.can_view_history)
        or (p_date = investment_business_date(p_country) and (x.can_read or p_created_by = p_user))
    from investment_account_access(p_user, p_account) x), false)
$$;

-- An entry is shown only when every Investment line in it may be shown.
create or replace function public.investment_entry_visible(p_user uuid, p_entry uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from roznamcha_lines rl
    join roznamcha_entries e on e.id = rl.roznamcha_entry_id
    left join ledgers l on l.id = rl.ledger_id
    where rl.roznamcha_entry_id = p_entry
      and not investment_line_visible(p_user, coalesce(rl.enterprise_account_id, l.enterprise_account_id), e.country_id, e.entry_date::date, e.created_by)
  )
$$;

-- Bulk form for lists, reports and exports: the ids this user must not see.
create or replace function public.investment_hidden_ids(p_user uuid, p_kind text, p_ids uuid[]) returns table (id uuid)
language sql stable security definer set search_path = public as $$
  select i.id from unnest(p_ids) i(id)
  where not case p_kind
    when 'account' then investment_account_visible(p_user, i.id)
    when 'ledger' then investment_account_visible(p_user, (select l.enterprise_account_id from ledgers l where l.id = i.id))
    when 'entry' then investment_entry_visible(p_user, i.id)
    else false end
$$;

create or replace function public.investment_branch_may_post(p_account uuid, p_country uuid, p_country_branch uuid, p_city_branch uuid, p_direction text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from enterprise_accounts ea where ea.id = p_account
      and ((ea.city_branch_id is not null and ea.city_branch_id = p_city_branch)
        or (ea.city_branch_id is null and ea.country_branch_id is not null and p_city_branch is null and ea.country_branch_id = p_country_branch))
  ) or exists (
    select 1 from investment_account_grants g
    where g.enterprise_account_id = p_account and g.revoked_at is null
      and g.country_id = coalesce((select cb.country_id from city_branches cb where cb.id = p_city_branch),
                                  (select mb.country_id from country_branches mb where mb.id = p_country_branch), p_country)
      and (g.city_branch_id is null or g.city_branch_id = p_city_branch)
      and case p_direction when 'debit' then g.can_post_debit when 'credit' then g.can_post_credit else false end
  )
$$;

create or replace function public.investment_is_global_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from investment_user_scopes(p_user) s where s.tier = 'global')
$$;

create or replace function public.investment_can_post(p_user uuid, p_account uuid, p_country uuid, p_country_branch uuid, p_city_branch uuid, p_direction text)
returns boolean language sql stable security definer set search_path = public as $$
  select investment_is_global_admin(p_user) or (
    investment_branch_may_post(p_account, p_country, p_country_branch, p_city_branch, p_direction)
    and exists (
      select 1 from investment_user_scopes(p_user) s
      where (s.tier = 'country' and s.country_id = coalesce((select cb.country_id from city_branches cb where cb.id = p_city_branch), p_country))
         or (s.tier = 'main' and s.country_branch_id = coalesce((select cb.country_branch_id from city_branches cb where cb.id = p_city_branch), p_country_branch))
         or (s.tier = 'branch' and s.city_branch_id = p_city_branch)
    ))
$$;

-- ---------------------------------------------------------------- write guard (every posting path, also direct SQL)
create or replace function public.investment_posting_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_account uuid; v_currency text; e record;
begin
  v_account := coalesce((select l.enterprise_account_id from ledgers l where l.id = new.ledger_id), new.enterprise_account_id);
  if v_account is null or not is_investment_account(v_account) then return new; end if;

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
drop trigger if exists investment_posting_guard on public.roznamcha_lines;
create trigger investment_posting_guard before insert or update of ledger_id, enterprise_account_id, debit, credit, currency
  on public.roznamcha_lines for each row execute function public.investment_posting_guard();
drop trigger if exists investment_posting_guard on public.ledger_posting_lines;
create trigger investment_posting_guard before insert or update of ledger_id, enterprise_account_id, debit, credit, currency
  on public.ledger_posting_lines for each row execute function public.investment_posting_guard();

-- ---------------------------------------------------------------- audit of every permission change
create or replace function public.investment_access_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare n jsonb := to_jsonb(new); o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
begin
  insert into audit_logs (actor_id, action, entity_table, entity_id, before, after)
  values (coalesce((n->>'revoked_by')::uuid, (n->>'updated_by')::uuid, (n->>'granted_by')::uuid),
          'investment_access.' || case when tg_op = 'INSERT' then 'created' when n->>'revoked_at' is not null then 'revoked' else 'updated' end,
          tg_table_name, (n->>'enterprise_account_id')::uuid, o, n);
  return new;
end $$;
drop trigger if exists investment_access_audit on public.investment_account_settings;
create trigger investment_access_audit after insert or update on public.investment_account_settings
  for each row execute function public.investment_access_audit();
drop trigger if exists investment_access_audit on public.investment_account_grants;
create trigger investment_access_audit after insert or update on public.investment_account_grants
  for each row execute function public.investment_access_audit();

-- ---------------------------------------------------------------- RLS
-- The decision functions take a user id, so signed-in clients must not call them for somebody else:
-- RLS uses the *_me wrappers (auth.uid()); only the server roles may execute the others.
create or replace function public.investment_visible_me(p_account uuid) returns boolean
language sql stable security definer set search_path = public as $$ select investment_account_visible(auth.uid(), p_account) $$;
create or replace function public.investment_readable_me(p_account uuid) returns boolean
language sql stable security definer set search_path = public as $$ select investment_account_readable(auth.uid(), p_account) $$;
create or replace function public.investment_entry_visible_me(p_entry uuid) returns boolean
language sql stable security definer set search_path = public as $$ select investment_entry_visible(auth.uid(), p_entry) $$;
-- Header of an entry another branch posted to an Investment account this user may read (the counter lines stay hidden).
create or replace function public.investment_entry_readable_me(p_entry uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from roznamcha_lines rl where rl.roznamcha_entry_id = p_entry and investment_account_readable(auth.uid(), rl.enterprise_account_id))
     and investment_entry_visible(auth.uid(), p_entry) $$;
create or replace function public.investment_ledger_visible_me(p_ledger uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select investment_account_visible(auth.uid(), (select l.enterprise_account_id from ledgers l where l.id = p_ledger)) $$;
create or replace function public.investment_manage_me(p_account uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select x.can_manage from investment_account_access(auth.uid(), p_account) x), false) $$;

do $$ declare f text; begin
  foreach f in array array[
    'is_investment_account(uuid)', 'investment_business_date(uuid)', 'investment_user_scopes(uuid)', 'investment_account_access(uuid,uuid)',
    'investment_account_visible(uuid,uuid)', 'investment_account_readable(uuid,uuid)', 'investment_line_visible(uuid,uuid,uuid,date,uuid)',
    'investment_entry_visible(uuid,uuid)', 'investment_branch_may_post(uuid,uuid,uuid,uuid,text)', 'investment_is_global_admin(uuid)', 'investment_hidden_ids(uuid,text,uuid[])',
    'investment_can_post(uuid,uuid,uuid,uuid,uuid,text)', 'investment_posting_guard()', 'investment_access_audit()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
  foreach f in array array['investment_visible_me(uuid)', 'investment_readable_me(uuid)', 'investment_entry_visible_me(uuid)', 'investment_entry_readable_me(uuid)',
    'investment_ledger_visible_me(uuid)', 'investment_manage_me(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

alter table public.investment_account_settings enable row level security;
alter table public.investment_account_grants enable row level security;
revoke all on public.investment_account_settings, public.investment_account_grants from anon, authenticated;
grant select on public.investment_account_settings, public.investment_account_grants to authenticated;
grant all on public.investment_account_settings, public.investment_account_grants to service_role;
drop policy if exists investment_settings_admin_read on public.investment_account_settings;
create policy investment_settings_admin_read on public.investment_account_settings for select to authenticated using (public.investment_manage_me(enterprise_account_id));
drop policy if exists investment_grants_admin_read on public.investment_account_grants;
create policy investment_grants_admin_read on public.investment_account_grants for select to authenticated using (public.investment_manage_me(enterprise_account_id));

drop policy if exists investment_restrict on public.enterprise_accounts;
create policy investment_restrict on public.enterprise_accounts as restrictive for select to authenticated using (public.investment_visible_me(id));
drop policy if exists investment_granted_read on public.enterprise_accounts;
create policy investment_granted_read on public.enterprise_accounts for select to authenticated using (public.investment_readable_me(id));

drop policy if exists investment_restrict on public.ledgers;
create policy investment_restrict on public.ledgers as restrictive for select to authenticated using (public.investment_visible_me(enterprise_account_id));
drop policy if exists investment_granted_read on public.ledgers;
create policy investment_granted_read on public.ledgers for select to authenticated using (public.investment_readable_me(enterprise_account_id));

drop policy if exists investment_restrict on public.roznamcha_entries;
create policy investment_restrict on public.roznamcha_entries as restrictive for select to authenticated using (public.investment_entry_visible_me(id));
drop policy if exists investment_restrict on public.roznamcha_lines;
create policy investment_restrict on public.roznamcha_lines as restrictive for select to authenticated using (public.investment_entry_visible_me(roznamcha_entry_id));
drop policy if exists investment_granted_read on public.roznamcha_entries;
create policy investment_granted_read on public.roznamcha_entries for select to authenticated using (public.investment_entry_readable_me(id));
drop policy if exists investment_granted_read on public.roznamcha_lines;
create policy investment_granted_read on public.roznamcha_lines for select to authenticated
  using (public.investment_readable_me(enterprise_account_id) and public.investment_entry_visible_me(roznamcha_entry_id));
drop policy if exists investment_restrict on public.ledger_posting_lines;
create policy investment_restrict on public.ledger_posting_lines as restrictive for select to authenticated using (public.investment_ledger_visible_me(ledger_id));
drop policy if exists investment_restrict on public.ledger_balances;
create policy investment_restrict on public.ledger_balances as restrictive for select to authenticated using (public.investment_ledger_visible_me(ledger_id));
drop policy if exists investment_restrict on public.inter_branch_ledger_transfers;
create policy investment_restrict on public.inter_branch_ledger_transfers as restrictive for select to authenticated
  using (public.investment_ledger_visible_me(source_ledger_id) and public.investment_ledger_visible_me(destination_ledger_id));

-- Same statement as before for every other ledger; an Investment ledger follows the rules above.
create or replace function public.get_ledger_statement(p_ledger_id uuid, p_from_date date, p_to_date date)
returns table(entry_date date, source_table text, source_id uuid, reference_no text, description text, debit numeric, credit numeric,
              currency text, usd_rate numeric, usd_amount numeric, running_balance numeric)
language sql stable security definer set search_path to 'public' as $function$
  with ledger_scope_check as (
    select l.* from ledgers l
    where l.id = p_ledger_id and l.deleted_at is null
      and investment_account_visible(auth.uid(), l.enterprise_account_id)
      and (
        is_super_admin()
        or (l.country_id is not null and can_access_country(l.country_id))
        or (l.country_branch_id is not null and can_access_country_branch(l.country_branch_id))
        or (l.city_branch_id is not null and can_access_city_branch(l.city_branch_id))
        or investment_account_readable(auth.uid(), l.enterprise_account_id)
      )
  ),
  statement_lines as (
    select b.entry_date, 'ledger_posting_batches'::text as source_table, b.id as source_id, b.reference_no, lpl.description,
           lpl.debit, lpl.credit, lpl.currency, lpl.usd_rate, lpl.usd_amount, lpl.created_at, b.country_id, b.created_by
    from ledger_posting_lines lpl
    join ledger_posting_batches b on b.id = lpl.batch_id
    where lpl.ledger_id = p_ledger_id and b.deleted_at is null and b.entry_date between p_from_date and p_to_date
    union all
    select r.entry_date, 'roznamcha_entries'::text, r.id, r.voucher_no, rl.description,
           rl.debit, rl.credit, rl.currency, rl.usd_rate, rl.usd_amount, r.created_at, r.country_id, r.created_by
    from roznamcha_lines rl
    join roznamcha_entries r on r.id = rl.roznamcha_entry_id
    where rl.ledger_id = p_ledger_id and r.deleted_at is null and r.entry_date between p_from_date and p_to_date
  )
  select sl.entry_date, sl.source_table, sl.source_id, sl.reference_no, sl.description, sl.debit, sl.credit, sl.currency, sl.usd_rate, sl.usd_amount,
    (select opening_balance from ledger_scope_check)
      + sum(sl.debit - sl.credit) over (order by sl.entry_date, sl.created_at, sl.source_id) as running_balance
  from statement_lines sl
  join ledger_scope_check lsc on true
  where investment_line_visible(auth.uid(), lsc.enterprise_account_id, sl.country_id, sl.entry_date, sl.created_by)
  order by sl.entry_date, sl.created_at, sl.source_id;
$function$;
