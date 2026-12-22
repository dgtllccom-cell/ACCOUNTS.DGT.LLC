-- One shared master for the small pick-lists the booking screens used to hard-code or keep per screen:
--   quantity_name (BAGS, CARTONS ...), divide_type (what the price is quoted per: Kg, Maund, Ton ...), price_type (P/KGs ...).
-- A value typed once on any form (or in Settings -> Option Masters) is stored here and offered everywhere.
-- Additive: new table + reference rows only. No existing table or business record is touched.
CREATE TABLE IF NOT EXISTS public.erp_option_masters (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind        text NOT NULL CHECK (kind IN ('quantity_name', 'divide_type', 'price_type')),
  code        text NOT NULL,           -- the value stored on bill lines (e.g. BAGS, D/Maund, P/KGs)
  name        text NOT NULL,           -- display name
  kg_per_unit numeric,                 -- divide_type only: default kg per unit (Maund 40, Ton 1000)
  sort_order  integer NOT NULL DEFAULT 100,
  is_system   boolean NOT NULL DEFAULT false,
  is_active   boolean NOT NULL DEFAULT true,
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS erp_option_masters_kind_code_uq
  ON public.erp_option_masters (kind, lower(code)) WHERE deleted_at IS NULL;

ALTER TABLE public.erp_option_masters ENABLE ROW LEVEL SECURITY;

INSERT INTO public.erp_option_masters (kind, code, name, kg_per_unit, sort_order, is_system) VALUES
  ('quantity_name', 'BAGS',    'Bags',    NULL, 10, true),
  ('quantity_name', 'CARTONS', 'Cartons', NULL, 20, true),
  ('quantity_name', 'Loose',   'Loose',   NULL, 30, true),
  ('quantity_name', 'KGS',     'Kgs',     NULL, 40, true),
  ('quantity_name', 'Ton',     'Ton',     NULL, 50, true),
  ('quantity_name', 'PCS',     'Pcs',     NULL, 60, true),
  ('quantity_name', 'Dozen',   'Dozen',   NULL, 70, true),
  ('quantity_name', 'Box',     'Box',     NULL, 80, true),
  ('quantity_name', 'Pallet',  'Pallet',  NULL, 90, true),
  ('divide_type', 'D/KGs',   'Kg',    1,    10, true),
  ('divide_type', 'D/LBs',   'Lb',    NULL, 20, true),
  ('divide_type', 'D/Maund', 'Maund', 40,   30, true),
  ('divide_type', 'D/Ton',   'Ton',   1000, 40, true),
  ('divide_type', 'D/Pack',  'Pack (the line''s bags / cartons)', NULL, 50, true),
  ('price_type', 'P/KGs', 'Per KG / divide unit', NULL, 10, true),
  ('price_type', 'P/MT',  'Per MT',               NULL, 20, true),
  ('price_type', 'P/Qty', 'Per quantity (pack)',  NULL, 30, true),
  ('price_type', 'P/LBs', 'Per LB',               NULL, 40, true)
ON CONFLICT DO NOTHING;
