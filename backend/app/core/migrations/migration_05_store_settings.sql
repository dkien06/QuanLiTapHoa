-- Add default low-stock threshold setting to stores.
ALTER TABLE stores
  ADD COLUMN IF NOT EXISTS default_low_stock_threshold integer NOT NULL DEFAULT 30;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'ck_stores_default_low_stock_threshold_non_negative'
  ) THEN
    ALTER TABLE stores
      ADD CONSTRAINT ck_stores_default_low_stock_threshold_non_negative
      CHECK (default_low_stock_threshold >= 0);
  END IF;
END $$;
