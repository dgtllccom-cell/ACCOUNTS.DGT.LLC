-- Sales bills: the booking voucher (Dr customer / Cr sales) is not money received.
-- recalc_sales_order_payment_totals() counted it as paid, so a Cash booking with a 30 % receipt showed as fully paid
-- (SO-00000007: total 2,644,400, received 793,320, shown paid 3,437,720). Same function, one extra filter; no ledger row changes.
do $mig$
declare
  v_def text;
  v_new text;
begin
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'recalc_sales_order_payment_totals';
  if v_def is null then return; end if;
  if v_def ~ 'payment_kind,''''\) <> ''booking''' then return; end if; -- already applied
  v_new := regexp_replace(v_def, '(from sales_order_payments\s+where sales_order_id = p_sales_order_id)',
                          E'\\1\n    and coalesce(payment_kind,'''') <> ''booking''');
  if v_new = v_def then raise exception 'recalc_sales_order_payment_totals has an unexpected body; not changed'; end if;
  execute v_new;
end
$mig$;

-- Correct only the bills whose stored paid amount is larger than the bill itself because of that count.
do $fix$
declare r record;
begin
  for r in
    select so.id from public.sales_orders so
    where so.deleted_at is null
      and so.paid_amount > coalesce(nullif(so.total_goods_original, 0), so.order_total) + 0.05
      and exists (select 1 from public.sales_order_payments p
                  where p.sales_order_id = so.id and p.deleted_at is null and p.status = 'posted' and p.payment_kind = 'booking')
  loop
    perform public.recalc_sales_order_payment_totals(r.id);
  end loop;
end
$fix$;
