-- Truck Master: Permanent vs Temporary registration, shown in the loading truck search (Local Purchase / Local Sales).
-- File only - NOT applied by the developer; the owner reviews it before any release. Existing rows default to 'permanent'.
alter table public.trucks add column if not exists registration_kind text not null default 'permanent';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'trucks_registration_kind_check') then
    alter table public.trucks add constraint trucks_registration_kind_check check (registration_kind in ('permanent','temporary'));
  end if;
end $$;
