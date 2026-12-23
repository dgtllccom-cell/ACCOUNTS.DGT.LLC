-- Option Masters: the pick-lists of the Sales Booking form (payment type / method / condition, container type / size, units with
-- their weight), so a name typed once with "+ New" is offered on every booking. Additive: widens the kind check, adds reference rows only.
-- Until it is applied the form keeps its built-in choices and "+ New" answers "not saved".
DO $$
BEGIN
  IF to_regclass('public.erp_option_masters') IS NOT NULL THEN
    ALTER TABLE public.erp_option_masters DROP CONSTRAINT IF EXISTS erp_option_masters_kind_check;
    ALTER TABLE public.erp_option_masters
      ADD CONSTRAINT erp_option_masters_kind_check
      CHECK (kind IN ('quantity_name', 'divide_type', 'price_type', 'quality_detail',
        'sales_payment_type', 'sales_payment_method', 'sales_payment_condition', 'container_type', 'container_size', 'sales_unit',
        -- kinds of the open trade option masters work (PR #951): kept valid here, so either migration may already have run
        'payment_condition', 'payment_method', 'send_receive_term', 'ship_type', 'truck_name', 'print_currency'));

    INSERT INTO public.erp_option_masters (kind, code, name, sort_order, is_system) VALUES
      ('sales_payment_type', 'Invoice', 'Invoice', 10, true),
      ('sales_payment_type', 'Advance Payment', 'Advance Payment', 20, true),
      ('sales_payment_type', 'Cash', 'Cash', 30, true),
      ('sales_payment_type', 'Credit', 'Credit', 40, true),
      ('sales_payment_type', 'Account Transfer', 'Account Transfer', 50, true),
      ('sales_payment_type', 'Bank Transfer', 'Bank Transfer', 60, true),
      ('sales_payment_type', 'Letter of Credit', 'Letter of Credit', 70, true),
      ('sales_payment_type', 'Cheque', 'Cheque', 80, true),
      ('sales_payment_method', 'cash', 'Cash', 10, true),
      ('sales_payment_method', 'bank', 'Bank', 20, true),
      ('sales_payment_method', 'transfer_account', 'Transfer Account', 30, true),
      ('sales_payment_condition', 'Advance Payment', 'Advance Payment', 10, true),
      ('sales_payment_condition', 'Partial Advance', 'Partial Advance', 20, true),
      ('sales_payment_condition', 'Cash Against Documents', 'Cash Against Documents', 30, true),
      ('sales_payment_condition', 'Letter of Credit', 'Letter of Credit', 40, true),
      ('sales_payment_condition', 'Credit Terms', 'Credit Terms', 50, true),
      ('sales_payment_condition', 'Payment on Delivery', 'Payment on Delivery', 60, true),
      ('container_type', 'Dry', 'Dry', 10, true),
      ('container_type', 'Reefer', 'Reefer', 20, true),
      ('container_type', 'Open Top', 'Open Top', 30, true),
      ('container_type', 'Flat Rack', 'Flat Rack', 40, true),
      ('container_type', 'LCL / Bulk', 'LCL / Bulk', 50, true),
      ('container_size', '20 FT', '20 FT', 10, true),
      ('container_size', '40 FT', '40 FT', 20, true),
      ('container_size', '40 FT HC', '40 FT HC', 30, true),
      ('container_size', '45 FT', '45 FT', 40, true),
      ('sales_unit', 'BAGS · 50 / 50.25 kg', 'BAGS · 50 / 50.25 kg', 10, false),
      ('sales_unit', 'CARTONS · 10 / 10.25 kg', 'CARTONS · 10 / 10.25 kg', 20, false)
    ON CONFLICT DO NOTHING;
  END IF;
END $$;
