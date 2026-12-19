-- Persist the discount amount submitted at POS checkout.
ALTER TABLE sales_orders
ADD COLUMN IF NOT EXISTS discount_amount numeric(14, 2) NOT NULL DEFAULT 0
CHECK (discount_amount >= 0);
ALTER TABLE products
ADD COLUMN IF NOT EXISTS category_id uuid;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'fk_products_category'
    ) THEN
        ALTER TABLE products
        ADD CONSTRAINT fk_products_category
        FOREIGN KEY (category_id)
        REFERENCES categories(id)
        ON UPDATE CASCADE
        ON DELETE SET NULL;
    END IF;
END $$;

ALTER TABLE purchase_orders
ADD COLUMN IF NOT EXISTS note text,
ADD COLUMN IF NOT EXISTS cancellation_reason text;
