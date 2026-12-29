-- Global ERP UI settings (owner design 29 Dec 2026): small key -> jsonb store for whole-ERP look options.
-- First key: 'menu_layout' = { "position": "side" | "top" } — main menu on the side (default) or as a top menu bar.
-- Set by Super Admin, applied to every login on desktop widths. Read/written only by the server
-- (lib/ui/menu-layout.ts, direct Postgres); the API enforces Super Admin for writes. Settings only - no business data. Idempotent.
create table if not exists public.erp_ui_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

alter table public.erp_ui_settings enable row level security;
-- Server routes use the service connection; no direct client access.
revoke all on public.erp_ui_settings from anon, authenticated;
