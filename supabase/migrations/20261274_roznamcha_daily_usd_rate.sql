-- USD value of a local-currency Roznamcha line always uses the approved Daily Exchange Rate
-- (units of local currency per 1 USD) of the entry's country on the entry date, or the latest before it.
-- Foreign-currency lines, USD countries and countries without a rate are left exactly as posted.
create or replace function public.roznamcha_daily_rate(
  p_country uuid, p_branch uuid, p_date date, p_currency text, p_is_debit boolean
) returns numeric language sql stable as $$
  select case when p_is_debit then coalesce(r.debit_rate, r.buying_rate) else coalesce(r.credit_rate, r.selling_rate) end
  from public.daily_usd_rates r
  join public.countries c on c.id = r.country_id
  where r.country_id = p_country
    and upper(p_currency) = upper(c.currency_code) and upper(c.currency_code) <> 'USD'
    and upper(r.currency_code) = upper(c.currency_code)
    and (r.country_branch_id is null or r.country_branch_id = p_branch)
    and r.rate_date <= p_date and r.deleted_at is null and r.superseded_at is null
  order by r.rate_date desc, (r.country_branch_id is not null) desc, r.effective_from desc
  limit 1
$$;

create or replace function public.roznamcha_line_apply_daily_rate() returns trigger language plpgsql as $$
declare v_rate numeric;
begin
  select public.roznamcha_daily_rate(e.country_id, e.country_branch_id, e.entry_date::date, new.currency, coalesce(new.debit, 0) > 0)
    into v_rate from public.roznamcha_entries e where e.id = new.roznamcha_entry_id;
  if v_rate > 0 then
    new.usd_rate := v_rate;
    new.usd_amount := round((coalesce(new.debit, 0) + coalesce(new.credit, 0)) / v_rate, 4);
  end if;
  return new;
end $$;

drop trigger if exists roznamcha_lines_daily_usd on public.roznamcha_lines;
create trigger roznamcha_lines_daily_usd
  before insert or update of debit, credit, currency on public.roznamcha_lines
  for each row execute function public.roznamcha_line_apply_daily_rate();
