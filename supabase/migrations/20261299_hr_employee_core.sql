-- HR — simple per-country employee form: the three fields the employees table did not have yet.
--
-- Additive only: nullable columns, IF NOT EXISTS, no data rewritten, no row touched.
-- Everything else the simple form saves already exists on public.employees:
--   country_id / country_branch_id / city_branch_id   (placement)
--   basic_salary + salary_currency                    (pay)
--   employee_payable_account_id                       (the employee's own ledger — CR on salary posting)
--   salary_expense_account_id                         (company salary-expense ledger — DR on salary posting)
--   joining_date, duty_start_time, duty_end_time      (duty)
--
-- New:
--   working_days       text     — "MON,TUE,WED,THU,FRI" (ISO weekday codes), defaulted from hr_country_rules
--   annual_leave_days  numeric  — the employee's annual leave entitlement (days / year), defaulted from the country rules
--   sick_leave_days    numeric  — the employee's sick leave entitlement (days / year), defaulted from the country rules
--
-- The app checks these columns exist before writing them, so code deployed before this migration keeps working.
-- Rollback (owner approval required):
--   ALTER TABLE public.employees DROP COLUMN IF EXISTS working_days,
--     DROP COLUMN IF EXISTS annual_leave_days, DROP COLUMN IF EXISTS sick_leave_days;

ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS working_days text;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS annual_leave_days numeric(6, 2);
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS sick_leave_days numeric(6, 2);

COMMENT ON COLUMN public.employees.working_days IS
  'Working days of the week as ISO codes, e.g. MON,TUE,WED,THU,FRI. Defaulted from hr_country_rules for the employee country; editable.';
COMMENT ON COLUMN public.employees.annual_leave_days IS
  'Annual leave entitlement in days per year. Defaulted from hr_country_rules for the employee country; editable.';
COMMENT ON COLUMN public.employees.sick_leave_days IS
  'Sick leave entitlement in days per year. Defaulted from hr_country_rules for the employee country; editable.';
