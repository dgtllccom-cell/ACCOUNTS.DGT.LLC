-- Warehouse Expenses Bill: the four serials every bill carries (owner 27-Dec-2026), from the shared allocator
-- public.allocate_4level_serials('warehouse_bills', country, branch, 'WHB'): global (super admin), country, branch, entry.
-- Additive only. The app writes them after the bill is saved and tolerates their absence until this migration is applied.
ALTER TABLE public.warehouse_bills ADD COLUMN IF NOT EXISTS super_admin_serial text;
ALTER TABLE public.warehouse_bills ADD COLUMN IF NOT EXISTS country_serial text;
ALTER TABLE public.warehouse_bills ADD COLUMN IF NOT EXISTS branch_serial text;
ALTER TABLE public.warehouse_bills ADD COLUMN IF NOT EXISTS entry_serial text;
