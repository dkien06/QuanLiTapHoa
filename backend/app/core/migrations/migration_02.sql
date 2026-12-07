ALTER TABLE purchase_orders
ADD COLUMN IF NOT EXISTS note text,
ADD COLUMN IF NOT EXISTS cancellation_reason text;
