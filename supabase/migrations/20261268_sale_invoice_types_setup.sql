-- Migration: 20261268_sale_invoice_types_setup.sql
-- Purpose: Database-driven setup table for Sale Invoice Types used on the P/S Journal
-- Lot Stock Report and Lot Stock Statement (never hard-coded in UI). Additive only.

BEGIN;

CREATE TABLE IF NOT EXISTS public.sale_invoice_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  doc_type text NOT NULL DEFAULT 'sales_invoice',
  description text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_sale_invoice_types_active_sort
  ON public.sale_invoice_types (is_active, sort_order, name)
  WHERE deleted_at IS NULL;

INSERT INTO public.sale_invoice_types (code, name, doc_type, sort_order, is_active)
VALUES
  ('sales_invoice', 'Sales Invoice', 'sales_invoice', 10, true),
  ('proforma_invoice', 'Proforma Invoice', 'proforma_invoice', 20, true),
  ('commercial_invoice', 'Commercial Invoice', 'commercial_invoice', 30, true),
  ('stock_transfer', 'Stock Transfer', 'export_invoice', 40, true)
ON CONFLICT (code) DO NOTHING;

ALTER TABLE public.sales_orders
  ADD COLUMN IF NOT EXISTS invoice_type text;

COMMIT;
