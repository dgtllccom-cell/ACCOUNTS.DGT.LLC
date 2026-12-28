-- =============================================================================
-- HR per-country rules (owner, 28-Dec-2026: "not made for Dubai only — every country's own law")
-- Migration: 20261302_hr_country_rules.sql
--
-- One row per country: working week, daily hours, duty time, leave entitlements,
-- probation, the end-of-service gratuity rule (jsonb bands), payroll compliance
-- items, payroll currency and the employee KYC document list.
--
-- Read contract (lib/hr/country-rules.ts → HrCountryRules):
--   countryCode ← countries.iso2 · workWeekDays ← work_week_days · dailyHours ← daily_hours
--   dutyFrom ← duty_from · dutyTo ← duty_to · annualLeaveDays ← annual_leave_days
--   sickLeaveDays ← sick_leave_days · probationMonths ← probation_months
--   gratuityRule ← gratuity_rule · payrollCompliance ← payroll_compliance · currency ← currency
--
-- Additive only: CREATE TABLE / INDEX / POLICY IF NOT EXISTS. NO seed rows here —
-- the UAE / Pakistan starting values live in code (lib/hr/country-rule-defaults.ts)
-- and are saved by an admin from the HR Country Rules page after checking current
-- local law. (Testing DB was seeded separately for verification only.)
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.hr_country_rules (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_id          uuid NOT NULL REFERENCES public.countries(id) ON DELETE CASCADE,
  work_week_days      numeric(3,1) NOT NULL DEFAULT 6 CHECK (work_week_days > 0 AND work_week_days <= 7),
  daily_hours         numeric(4,2) NOT NULL DEFAULT 8 CHECK (daily_hours > 0 AND daily_hours <= 24),
  duty_from           time,
  duty_to             time,
  annual_leave_days   numeric(5,1) NOT NULL DEFAULT 0 CHECK (annual_leave_days >= 0),
  sick_leave_days     numeric(5,1) NOT NULL DEFAULT 0 CHECK (sick_leave_days >= 0),
  probation_months    numeric(4,1) NOT NULL DEFAULT 0 CHECK (probation_months >= 0),
  gratuity_rule       jsonb NOT NULL DEFAULT '{}'::jsonb,
  payroll_compliance  text[] NOT NULL DEFAULT '{}'::text[],
  currency            text,
  kyc_document_types  text[] NOT NULL DEFAULT ARRAY['passport']::text[],
  notes               text,
  updated_by          uuid,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  deleted_at          timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS hr_country_rules_country_uidx
  ON public.hr_country_rules (country_id) WHERE deleted_at IS NULL;

COMMENT ON TABLE public.hr_country_rules IS
  'Per-country HR rules (work week, hours, duty time, leave, probation, gratuity bands, payroll compliance, currency, KYC documents). Values are company-maintained starting points — verify against current local law.';
COMMENT ON COLUMN public.hr_country_rules.gratuity_rule IS
  '{"basis":"basic|gross","month_days":30,"min_service_years":1,"pro_rata":true,"cap_months":24,"bands":[{"from_years":0,"to_years":5,"days_per_year":21},{"from_years":5,"to_years":null,"days_per_year":30}],"resignation_scale":[{"up_to_years":5,"factor":1}],"reason_factors":{"termination":1}}';

-- RLS consistent with the other per-country masters: read inside your country scope,
-- write = Super Admin anywhere, a Country Admin for their own country (can_access_country).
-- The app (withLocalPg) also enforces the role in app/api/erp/hr/country-rules.
ALTER TABLE public.hr_country_rules ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'hr_country_rules' AND policyname = 'hr_country_rules_select') THEN
    CREATE POLICY hr_country_rules_select ON public.hr_country_rules FOR SELECT TO authenticated
      USING (public.is_super_admin() OR public.can_access_country(country_id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'hr_country_rules' AND policyname = 'hr_country_rules_insert') THEN
    CREATE POLICY hr_country_rules_insert ON public.hr_country_rules FOR INSERT TO authenticated
      WITH CHECK (public.is_super_admin() OR public.can_access_country(country_id));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'hr_country_rules' AND policyname = 'hr_country_rules_update') THEN
    CREATE POLICY hr_country_rules_update ON public.hr_country_rules FOR UPDATE TO authenticated
      USING (public.is_super_admin() OR public.can_access_country(country_id))
      WITH CHECK (public.is_super_admin() OR public.can_access_country(country_id));
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE ON public.hr_country_rules TO authenticated, service_role;

INSERT INTO public.erp_schema_migrations (name, status)
  VALUES ('20261302_hr_country_rules', 'applied')
  ON CONFLICT (name) DO UPDATE SET status = 'applied', applied_at = NOW();

COMMIT;

NOTIFY pgrst, 'reload schema';
