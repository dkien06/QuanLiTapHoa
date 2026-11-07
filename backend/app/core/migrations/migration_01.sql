-- Persist the discount amount submitted at POS checkout.
ALTER TABLE sales_orders
ADD COLUMN IF NOT EXISTS discount_amount numeric(14, 2) NOT NULL DEFAULT 0
CHECK (discount_amount >= 0);
ALTER TABLE products
ADD CONSTRAINT fk_products_category
FOREIGN KEY (category_id)
REFERENCES categories(id)
ON UPDATE CASCADE
ON DELETE SET NULL;
