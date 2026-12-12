  CREATE TABLE IF NOT EXISTS manual_purchase_receipts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id uuid NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES products(id),
    supplier_name varchar(150) NOT NULL,
    quantity integer NOT NULL CHECK (quantity > 0),
    unit_cost numeric(14, 2) NOT NULL CHECK (unit_cost >= 0),
    total_amount numeric(14, 2) NOT NULL CHECK (total_amount >= 0),
    recorded_by uuid NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    note text,
    CONSTRAINT fk_manual_receipt_recorder_same_store
      FOREIGN KEY (store_id, recorded_by) REFERENCES users(store_id, id)
  );

  CREATE INDEX IF NOT EXISTS idx_manual_receipts_store_received
    ON manual_purchase_receipts(store_id, received_at DESC);
