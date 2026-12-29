-- Central Master Name Dictionary (owner spec 29 Dec 2026): ONE five-language (EN/UR/FA/AR/PS) dictionary of name
-- components (given names, titles, tribes, family names, places, professions) used by every module's name fields.
-- Read/written only by the server (lib/services/name-dictionary-service.ts, direct Postgres); no client access.
-- Structure only — this migration inserts NO rows (no seed / demo data). Idempotent (also upgrades an earlier
-- draft of this table on the TESTING database).
create table if not exists public.name_dictionary_components (
  id uuid primary key default gen_random_uuid(),
  component_type text not null
    check (component_type in ('given','title','tribe','family','place','profession','descriptor','unclassified')),
  en text not null,
  ur text,
  fa text,
  ar text,
  ps text,
  -- match keys (lib/name-dictionary/normalize.ts nameKey); search only, never displayed
  key_en text not null,
  key_ur text,
  key_fa text,
  key_ar text,
  key_ps text,
  -- approved alternative spellings per language: {"en":["Mohammad"],"ur":[...]} and their keys ("en|mohamad")
  variants jsonb not null default '{}'::jsonb,
  variant_keys text[] not null default '{}',
  status text not null default 'needs_review' check (status in ('approved','needs_review','owner_confirmation','rejected')),
  review_reasons text[] not null default '{}',
  -- stable key of the source file row (e.g. PN-00001 / INT-00943): re-import matches on it
  external_id text,
  name_group text,
  source_type text,
  origin text,
  notes text,
  source text not null default 'manual',
  source_ref text,
  created_by uuid,
  approved_by uuid,
  approved_at timestamptz,
  edited_by uuid,
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- an approved entry must carry all five languages
  constraint name_dictionary_approved_complete check (
    status <> 'approved' or (coalesce(ur,'') <> '' and coalesce(fa,'') <> '' and coalesce(ar,'') <> '' and coalesce(ps,'') <> '')
  )
);

-- upgrade of the earlier draft (TESTING only): new columns / statuses / types
alter table public.name_dictionary_components add column if not exists external_id text;
alter table public.name_dictionary_components add column if not exists name_group text;
alter table public.name_dictionary_components add column if not exists source_type text;
alter table public.name_dictionary_components add column if not exists edited_by uuid;
alter table public.name_dictionary_components add column if not exists edited_at timestamptz;
alter table public.name_dictionary_components drop constraint if exists name_dictionary_components_component_type_check;
alter table public.name_dictionary_components add constraint name_dictionary_components_component_type_check
  check (component_type in ('given','title','tribe','family','place','profession','descriptor','unclassified'));
alter table public.name_dictionary_components drop constraint if exists name_dictionary_components_status_check;
alter table public.name_dictionary_components add constraint name_dictionary_components_status_check
  check (status in ('approved','needs_review','owner_confirmation','rejected'));
drop index if exists public.name_dictionary_components_type_en_uidx;

-- no duplicate entries: one row per source key; one APPROVED row per (type, English spelling key). Review candidates
-- from different source groups may share an English spelling (flagged by the validator) until one is approved.
create unique index if not exists name_dictionary_components_external_uidx
  on public.name_dictionary_components (external_id) where external_id is not null;
create unique index if not exists name_dictionary_approved_en_uidx
  on public.name_dictionary_components (component_type, key_en) where status = 'approved';
create index if not exists name_dictionary_components_type_en_idx on public.name_dictionary_components (component_type, key_en);
create index if not exists name_dictionary_components_group_idx on public.name_dictionary_components (name_group);
-- One Arabic-script spelling may legitimately belong to several approved names (Ahmedova / Akhmetova → احمد اوفہ):
-- that is handled as an ambiguity at lookup time (the user chooses) and flagged by the import validator, not blocked.
drop index if exists public.name_dictionary_approved_ur_uidx;
drop index if exists public.name_dictionary_approved_fa_uidx;
drop index if exists public.name_dictionary_approved_ar_uidx;
drop index if exists public.name_dictionary_approved_ps_uidx;
create index if not exists name_dictionary_components_status_idx on public.name_dictionary_components (status);
create index if not exists name_dictionary_components_variant_keys_idx on public.name_dictionary_components using gin (variant_keys);

create table if not exists public.name_dictionary_audit (
  id uuid primary key default gen_random_uuid(),
  component_id uuid references public.name_dictionary_components(id) on delete set null,
  action text not null,
  before jsonb,
  after jsonb,
  actor_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists name_dictionary_audit_component_idx on public.name_dictionary_audit (component_id, created_at desc);

create table if not exists public.name_dictionary_import_runs (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  file_sha256 text,
  mode text not null check (mode in ('dry_run','commit')),
  counts jsonb not null default '{}'::jsonb,
  report jsonb not null default '{}'::jsonb,
  actor_id uuid,
  created_at timestamptz not null default now()
);

alter table public.name_dictionary_components enable row level security;
alter table public.name_dictionary_audit enable row level security;
alter table public.name_dictionary_import_runs enable row level security;
-- Server routes use the service connection; no direct client access.
revoke all on public.name_dictionary_components from anon, authenticated;
revoke all on public.name_dictionary_audit from anon, authenticated;
revoke all on public.name_dictionary_import_runs from anon, authenticated;
