ALTER TABLE sales_order_items
  DROP CONSTRAINT IF EXISTS ck_sales_item_cost_positive,
  DROP COLUMN IF EXISTS unit_cost;

CREATE TABLE IF NOT EXISTS supplier_production_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  supplier_store_id uuid NOT NULL REFERENCES stores(id),
  product_id uuid NOT NULL REFERENCES products(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_production_cost numeric(14, 2) NOT NULL CHECK (unit_production_cost >= 0),
  produced_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_supplier_production_store_produced
  ON supplier_production_batches(supplier_store_id, produced_at DESC);
CREATE INDEX IF NOT EXISTS idx_supplier_production_product_produced
  ON supplier_production_batches(product_id, produced_at DESC);
