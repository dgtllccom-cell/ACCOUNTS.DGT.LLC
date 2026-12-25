-- Booking forms (Purchase + Sales): Payment Condition, Payment Method, Send/Receive Term and Container Name become shared
-- Settings → Option Masters lists, so a name added with "+ New" in any booking form is offered in every one.
-- Additive: widens the kind check, adds reference rows, copies the lists Sales Booking users already built.
DO $$
BEGIN
  IF to_regclass('public.erp_option_masters') IS NOT NULL THEN
    ALTER TABLE public.erp_option_masters DROP CONSTRAINT IF EXISTS erp_option_masters_kind_check;
    ALTER TABLE public.erp_option_masters
      ADD CONSTRAINT erp_option_masters_kind_check
      CHECK (kind IN ('quantity_name', 'divide_type', 'price_type', 'quality_detail',
        'sales_payment_type', 'sales_payment_method', 'sales_payment_condition', 'container_type', 'container_size', 'sales_unit',
        'payment_condition', 'payment_method', 'send_receive_term', 'ship_type', 'truck_name', 'print_currency',
        'transfer_destination', 'expense_bill_type', 'next_action', 'container_name'));

    INSERT INTO public.erp_option_masters (kind, code, name, sort_order, is_system) VALUES
      ('payment_condition', 'Advance Payment', 'Advance', 10, true),
      ('payment_condition', 'Credit', 'Credit', 20, true),
      ('payment_condition', 'Endorsement', 'Endorse', 30, true),
      ('payment_condition', 'Cash', 'Cash', 40, true),
      ('payment_condition', 'Final Payment', 'Final Payment', 50, true),
      ('payment_condition', 'Invoice', 'Invoice', 60, true),
      ('payment_method', 'cash', 'Cash', 10, true),
      ('payment_method', 'bank', 'Bank', 20, true),
      ('payment_method', 'transfer_account', 'Transfer Account', 30, true),
      ('send_receive_term', 'send_at_origin', 'Send at Origin (Send-up)', 10, true),
      ('send_receive_term', 'receive_at_destination', 'Receive at Destination (Receive-up)', 20, true)
    ON CONFLICT DO NOTHING;

    -- Names Sales Booking users already added keep working: copy them into the shared lists.
    INSERT INTO public.erp_option_masters (kind, code, name, sort_order, is_system)
    SELECT 'payment_condition', code, name, sort_order + 100, false FROM public.erp_option_masters
     WHERE kind = 'sales_payment_condition' AND deleted_at IS NULL
    ON CONFLICT DO NOTHING;
    INSERT INTO public.erp_option_masters (kind, code, name, sort_order, is_system)
    SELECT 'payment_method', code, name, sort_order + 100, false FROM public.erp_option_masters
     WHERE kind = 'sales_payment_method' AND deleted_at IS NULL
    ON CONFLICT DO NOTHING;
  END IF;
END $$;
