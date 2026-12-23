-- Additive migration: Extend erp_option_masters with all 8 Trade Option Master categories
-- (Price Type, Divide Type, Payment Condition, Payment Method, Send / Receive Term, Ship Type, Truck Name, Print Currency)
-- plus existing quantity_name and quality_detail. Zero duplicates via existing unique index (kind, lower(code)).

DO $$
BEGIN
  IF to_regclass('public.erp_option_masters') IS NOT NULL THEN
    ALTER TABLE public.erp_option_masters DROP CONSTRAINT IF EXISTS erp_option_masters_kind_check;
    ALTER TABLE public.erp_option_masters
      ADD CONSTRAINT erp_option_masters_kind_check
      CHECK (kind IN (
        'quantity_name',
        'divide_type',
        'price_type',
        'quality_detail',
        'payment_condition',
        'payment_method',
        'send_receive_term',
        'ship_type',
        'truck_name',
        'print_currency'
      ));
  END IF;
END $$;

INSERT INTO public.erp_option_masters (kind, code, name, kg_per_unit, sort_order, is_system) VALUES
  -- 3. Payment Condition
  ('payment_condition', 'Cash',             'Cash',             NULL, 10, true),
  ('payment_condition', 'Credit',           'Credit',           NULL, 20, true),
  ('payment_condition', 'Advance + Balance','Advance + Balance',NULL, 30, true),
  ('payment_condition', 'LC',               'Letter of Credit (LC)', NULL, 40, true),
  -- 4. Payment Method
  ('payment_method', 'Cash',          'Cash',          NULL, 10, true),
  ('payment_method', 'Bank',          'Bank Transfer', NULL, 20, true),
  ('payment_method', 'Cheque',        'Cheque',        NULL, 30, true),
  ('payment_method', 'Hawala',        'Hawala / Exchange', NULL, 40, true),
  -- 5. Send / Receive Term
  ('send_receive_term', 'FOB', 'FOB', NULL, 10, true),
  ('send_receive_term', 'CIF', 'CIF', NULL, 20, true),
  ('send_receive_term', 'CFR', 'CFR', NULL, 30, true),
  ('send_receive_term', 'EXW', 'EXW', NULL, 40, true),
  ('send_receive_term', 'DDP', 'DDP', NULL, 50, true),
  -- 6. Ship Type
  ('ship_type', 'By Road',            'By Road',            NULL, 10, true),
  ('ship_type', 'By Sea',             'By Sea',             NULL, 20, true),
  ('ship_type', 'By Air',             'By Air',             NULL, 30, true),
  ('ship_type', 'By Road and By Sea', 'By Road and By Sea', NULL, 40, true),
  ('ship_type', 'Local Market',       'Local Market',       NULL, 50, true),
  -- 7. Truck Name
  ('truck_name', 'Trailer 40FT',  'Trailer 40FT',  NULL, 10, true),
  ('truck_name', 'Trailer 20FT',  'Trailer 20FT',  NULL, 20, true),
  ('truck_name', 'Container Truck','Container Truck',NULL, 30, true),
  ('truck_name', 'Reefer Truck',  'Reefer Truck',  NULL, 40, true),
  ('truck_name', 'Local Pickup',  'Local Pickup',  NULL, 50, true),
  -- 8. Print Currency
  ('print_currency', 'USD', 'USD', NULL, 10, true),
  ('print_currency', 'AED', 'AED', NULL, 20, true),
  ('print_currency', 'PKR', 'PKR', NULL, 30, true),
  ('print_currency', 'AFN', 'AFN', NULL, 40, true),
  ('print_currency', 'IRR', 'IRR', NULL, 50, true),
  ('print_currency', 'SAR', 'SAR', NULL, 60, true)
ON CONFLICT DO NOTHING;
