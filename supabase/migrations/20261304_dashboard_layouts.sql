-- Dashboard layout settings (owner design 28 Dec 2026): one row per role dashboard
-- (super_admin | country_admin | branch | shipping_line). `config` jsonb:
--   { "order": [ids], "hidden": [ids], "sizes": { id: 1|2|3 }, "updated_at": iso, "updated_by": uuid, "updated_by_name": text }
-- Read/written only by the server (lib/dashboard/layout-store.ts, direct Postgres); the API enforces
-- Super Admin for writes. Settings only - no business data. Idempotent.
create table if not exists public.dashboard_layouts (
  role text primary key,
  config jsonb not null default '{}'::jsonb,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'dashboard_layouts_role_check') then
    alter table public.dashboard_layouts
      add constraint dashboard_layouts_role_check check (role in ('super_admin', 'country_admin', 'branch', 'shipping_line'));
  end if;
end
$$;

alter table public.dashboard_layouts enable row level security;
-- Server routes use the service connection (withLocalPg); no direct client access.
revoke all on public.dashboard_layouts from anon, authenticated;
