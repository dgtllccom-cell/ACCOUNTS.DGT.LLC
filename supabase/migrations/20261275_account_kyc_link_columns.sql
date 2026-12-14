-- Account KYC self-fill link: the columns it needs on external_form_links.
-- (20261201 was never applied on every server.) Additive only; no data is changed.
alter table public.external_form_links
  add column if not exists account_id uuid,
  add column if not exists kyc_sections jsonb default '["company","bank","customer","warehouse","contract"]'::jsonb,
  add column if not exists submitted_sections jsonb default '{}'::jsonb,
  add column if not exists submission_data jsonb;

alter table public.external_form_links
  drop constraint if exists external_form_links_form_type_check;
alter table public.external_form_links
  add constraint external_form_links_form_type_check
  check (form_type in ('customer','employee','company','agent','account_kyc'));

create index if not exists idx_external_form_links_account_id
  on public.external_form_links (account_id) where account_id is not null;
