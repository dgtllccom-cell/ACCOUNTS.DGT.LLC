-- Sales Loading — Load Details Form (owner brief, Dec 2026): per Sales Booking, the DR company (chosen under the
-- purchase / DR account), the CR company (under the sales / CR account) and the notify parties printed on the Bill of
-- Loading. Additive only: one new table, nothing existing changes. Operational data — never posts to the ledger.
create table if not exists public.sales_loading_bill_parties (
  sales_order_id uuid primary key references public.sales_orders(id) on delete cascade,
  dr_company_id uuid references public.companies(id) on delete set null,
  cr_company_id uuid references public.companies(id) on delete set null,
  -- [{ accountId, accountNo, accountName, companyId, companyName, location }] — one company at most once.
  notify_parties jsonb not null default '[]'::jsonb check (jsonb_typeof(notify_parties) = 'array' and jsonb_array_length(notify_parties) <= 20),
  updated_by uuid,
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Internal API only (same as sales_loading_records): no PostgREST access.
alter table public.sales_loading_bill_parties enable row level security;
revoke all on public.sales_loading_bill_parties from public, anon, authenticated;
