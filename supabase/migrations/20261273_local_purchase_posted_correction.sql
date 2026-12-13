-- A posted Local Purchase can be corrected by an authorised admin. Its lot keeps the same identity; only the
-- purchased quantity may change, and only while the correction transaction has asked for it.
-- Replaces one trigger function; no table or data is changed.
CREATE OR REPLACE FUNCTION public.purchase_lots_immutable_qty() RETURNS trigger AS $$
BEGIN
  IF NEW.local_purchase_id IS DISTINCT FROM OLD.local_purchase_id
     OR NEW.line_key IS DISTINCT FROM OLD.line_key OR NEW.goods_id IS DISTINCT FROM OLD.goods_id
     OR (NEW.qty_purchased IS DISTINCT FROM OLD.qty_purchased
         AND COALESCE(current_setting('app.purchase_lot_correction', true), '') <> 'on') THEN
    RAISE EXCEPTION 'A purchase lot identity (purchase, line, goods, quantity) is permanent and cannot be changed.';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
