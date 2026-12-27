#!/usr/bin/env bash
# Builds a throw-away PostgreSQL from the repository's migrations for the customer order test (tests/clearing-agent/customer-order-flow.db.test.ts).
# Usage: scripts/order-flow-test-db.sh postgresql://postgres:postgres@localhost:5432/order_flow_test   (never anything but a local server)
set -euo pipefail
URL="${1:?database url}"
[[ "$URL" =~ @(localhost|127\.0\.0\.1)[:/] ]] || { echo "Only a local database is allowed"; exit 1; }
psql "$URL" -q -v ON_ERROR_STOP=1 <<'SQL'
-- what Supabase provides before the first migration
do $$ declare r text; begin foreach r in array array['anon','authenticated','service_role','supabase_admin','authenticator'] loop
  if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I', r); end if; end loop; end $$;
create schema if not exists auth; create schema if not exists storage; create schema if not exists extensions;
create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb, raw_app_meta_data jsonb, created_at timestamptz default now(), updated_at timestamptz default now(), last_sign_in_at timestamptz, encrypted_password text, phone text, banned_until timestamptz, deleted_at timestamptz);
create or replace function auth.uid() returns uuid language sql stable as 'select null::uuid';
create or replace function auth.role() returns text language sql stable as 'select null::text';
create or replace function auth.jwt() returns jsonb language sql stable as 'select ''{}''::jsonb';
create table if not exists storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb);
create or replace function storage.foldername(name text) returns text[] language sql immutable as 'select string_to_array(name, ''/'')';
do $$ declare e text; begin foreach e in array array['pgcrypto','uuid-ossp','pg_trgm'] loop
  begin execute format('create extension if not exists %I', e); exception when others then raise notice 'extension %: %', e, sqlerrm; end; end loop; end $$;
-- made by hand in the live database; no migration creates it
create table if not exists public.banks (id uuid primary key default gen_random_uuid(), name text, country_id uuid, city_branch_id uuid, deleted_at timestamptz);
SQL
# Some old migrations only fit the live database's history, and a few need a later one first: two rounds, errors skipped.
# The check below names what the test needs.
for round in 1 2; do
  for f in $(ls supabase/migrations/*.sql | sort); do psql "$URL" -q -v ON_ERROR_STOP=0 -f "$f" >/dev/null 2>>/tmp/order-flow-migrations.log || true; done
done
# columns the live database has although no migration creates them
psql "$URL" -q -v ON_ERROR_STOP=1 <<'SQL'
alter table public.enterprise_accounts add column if not exists customer_id uuid;
alter table public.expenses_bill_lines add column if not exists tax_base numeric, add column if not exists tax_code text, add column if not exists tax_mode text;
alter table public.expenses_bills add column if not exists base_currency text, add column if not exists credit_ledger_id uuid, add column if not exists debit_ledger_id uuid;
alter table public.roznamcha_entries add column if not exists bank_id text, add column if not exists operational_domain text;
SQL
psql "$URL" -v ON_ERROR_STOP=1 -Atc "select 'ready: ' || count(*) || ' tables' from information_schema.tables where table_schema = 'public'"
for t in clearing_customer_orders clearing_customer_order_legs clearing_expense_accounts erp_locations ports ledgers trucks warehouses goods inter_country_transfers expenses_bills roznamcha_lines; do
  [ "$(psql "$URL" -Atc "select to_regclass('public.$t') is not null")" = t ] || { echo "missing table: $t"; exit 1; }
done
