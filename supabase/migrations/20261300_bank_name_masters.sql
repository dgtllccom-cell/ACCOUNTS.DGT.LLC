-- Country-wise Bank Name master (names only, no account numbers). Used by the payment entry Bank dropdown.
-- File only - NOT applied by the developer; test DB first, owner reviews before any release.
create table if not exists public.bank_name_masters (
  id uuid primary key default gen_random_uuid(),
  country_id uuid not null,
  name text not null,
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index if not exists uidx_bank_name_masters_country_name
  on public.bank_name_masters (country_id, lower(name)) where deleted_at is null;
