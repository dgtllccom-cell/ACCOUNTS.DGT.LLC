-- HR B (owner decision 28-Dec-2026): monthly salary tick → Business Roznamcha.
--
-- One row per employee per month that was ticked on the Payroll register. The Roznamcha entry itself is written by the
-- existing post_roznamcha_entry() RPC (same serial allocation as every other module); this table only remembers which
-- entry belongs to which employee + month so a second tick can never post twice.
--   DR = the employee's company salary-expense account (set when the employee was created)
--   CR = the employee's own account
-- Un-tick = a controlled contra entry (status 'reversed'); nothing is ever deleted.
-- Additive only: a new table + indexes. No change to existing tables or data.

create table if not exists public.hr_payroll_postings (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id),
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  attempt integer not null default 1,
  country_id uuid null,
  country_branch_id uuid null,
  city_branch_id uuid null,
  amount numeric(18, 4) not null check (amount > 0),
  currency text not null,
  exchange_rate numeric(18, 8) not null default 1,
  expense_ledger_id uuid not null,
  employee_ledger_id uuid not null,
  roznamcha_entry_id uuid null,
  voucher_no text not null,
  status text not null default 'posted' check (status in ('posted', 'reversed')),
  posted_by uuid null,
  posted_at timestamptz not null default now(),
  reversal_roznamcha_entry_id uuid null,
  reversal_reason text null,
  reversed_by uuid null,
  reversed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The idempotency guard: only ONE live (posted) salary entry per employee per month.
create unique index if not exists hr_payroll_postings_live_uidx
  on public.hr_payroll_postings (employee_id, period) where status = 'posted';
create unique index if not exists hr_payroll_postings_attempt_uidx
  on public.hr_payroll_postings (employee_id, period, attempt);
create index if not exists hr_payroll_postings_period_idx on public.hr_payroll_postings (period, country_id);

alter table public.hr_payroll_postings enable row level security;
-- Server routes use the service connection (withLocalPg); no direct client access.
revoke all on public.hr_payroll_postings from anon, authenticated;
