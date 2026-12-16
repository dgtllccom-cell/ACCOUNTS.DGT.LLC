-- Rollback of 20261277_investment_accounts_access.sql. Keeps every account, posting, grant and audit row (tables are left in place,
-- unused) and puts the previous get_ledger_statement back. Run only together with the previous application build.
begin;
drop trigger if exists investment_posting_guard on public.roznamcha_lines;
drop trigger if exists investment_posting_guard on public.ledger_posting_lines;
do $$ declare t text; begin
  foreach t in array array['enterprise_accounts','ledgers','roznamcha_entries','roznamcha_lines','ledger_posting_lines','ledger_balances','inter_branch_ledger_transfers'] loop
    execute format('drop policy if exists investment_restrict on public.%I', t);
    execute format('drop policy if exists investment_granted_read on public.%I', t);
  end loop;
end $$;
CREATE OR REPLACE FUNCTION public.get_ledger_statement(p_ledger_id uuid, p_from_date date, p_to_date date)
 RETURNS TABLE(entry_date date, source_table text, source_id uuid, reference_no text, description text, debit numeric, credit numeric, currency text, usd_rate numeric, usd_amount numeric, running_balance numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with ledger_scope_check as (
    select l.*
    from ledgers l
    where l.id = p_ledger_id
      and l.deleted_at is null
      and (
        is_super_admin()
        or (l.country_id is not null and can_access_country(l.country_id))
        or (l.country_branch_id is not null and can_access_country_branch(l.country_branch_id))
        or (l.city_branch_id is not null and can_access_city_branch(l.city_branch_id))
      )
  ),
  statement_lines as (
    select
      b.entry_date,
      'ledger_posting_batches'::text as source_table,
      b.id as source_id,
      b.reference_no,
      lpl.description,
      lpl.debit,
      lpl.credit,
      lpl.currency,
      lpl.usd_rate,
      lpl.usd_amount,
      lpl.created_at
    from ledger_posting_lines lpl
    join ledger_posting_batches b on b.id = lpl.batch_id
    where lpl.ledger_id = p_ledger_id
      and b.deleted_at is null
      and b.entry_date between p_from_date and p_to_date

    union all

    select
      r.entry_date,
      'roznamcha_entries'::text as source_table,
      r.id as source_id,
      r.voucher_no as reference_no,
      rl.description,
      rl.debit,
      rl.credit,
      rl.currency,
      rl.usd_rate,
      rl.usd_amount,
      r.created_at
    from roznamcha_lines rl
    join roznamcha_entries r on r.id = rl.roznamcha_entry_id
    where rl.ledger_id = p_ledger_id
      and r.deleted_at is null
      and r.entry_date between p_from_date and p_to_date
  )
  select
    sl.entry_date,
    sl.source_table,
    sl.source_id,
    sl.reference_no,
    sl.description,
    sl.debit,
    sl.credit,
    sl.currency,
    sl.usd_rate,
    sl.usd_amount,
    (select opening_balance from ledger_scope_check)
      + sum(sl.debit - sl.credit) over (order by sl.entry_date, sl.created_at, sl.source_id) as running_balance
  from statement_lines sl
  where exists (select 1 from ledger_scope_check)
  order by sl.entry_date, sl.created_at, sl.source_id;
$function$
;
commit;
