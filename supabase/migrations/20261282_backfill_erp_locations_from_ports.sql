-- Route & Location Master was empty in Production (erp_locations = 0 rows) while the legacy `ports` table holds the
-- real seaports, land borders and airports, so every Loading / Transit / Receiving Port-Border picker in the
-- Purchase / Sales booking forms showed "Select a location". Re-run the insert-only backfill from migration
-- 20260922 for any active port that is not yet indexed. Idempotent; no source row is modified or deleted.
insert into public.erp_locations
  (location_type, name, code, country_id, status, legacy_port_id, created_at, updated_at)
select
  case p.transport_type
    when 'sea' then 'seaport'
    when 'air' then 'airport'
    else 'land_border'
  end,
  p.port_name,
  p.port_code,
  p.country_id,
  'active',
  p.id,
  p.created_at,
  p.updated_at
from public.ports p
where p.deleted_at is null
  and p.is_active = true
  and p.country_id is not null
  and not exists (select 1 from public.erp_locations l where l.legacy_port_id = p.id)
on conflict do nothing;
