-- Purchase Booking currency truth (2026-12-02).
-- The booking form's Final Currency (form_data.form.secondaryCurrency, e.g. "AED - UAE Dirham") is the
-- currency the bill is settled in; payment_currency is a copy that some saves left stale (Production
-- AE-001-0004 / AE-001-0006: USD while the form, the booking payments and the ledger are all AED).
-- This only realigns that copy with the form. No amount, rate, ledger or payment row changes.
-- updated_at is left alone so an open edit screen does not hit a version conflict.
-- Idempotent: rows that already match are not touched.
update purchase_orders po
set payment_currency = upper(split_part(trim(po.form_data -> 'form' ->> 'secondaryCurrency'), ' ', 1))
where po.deleted_at is null
  and jsonb_typeof(po.form_data) = 'object'
  and upper(split_part(trim(coalesce(po.form_data -> 'form' ->> 'secondaryCurrency', '')), ' ', 1)) ~ '^[A-Z]{3}$'
  and upper(coalesce(po.payment_currency, '')) <> upper(split_part(trim(po.form_data -> 'form' ->> 'secondaryCurrency'), ' ', 1));
