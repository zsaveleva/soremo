-- +goose Up
-- Existing payments, access history and reports remain readable. A zero term
-- denotes a one-off order, never a subscription.
ALTER TABLE packages ADD COLUMN product text NOT NULL DEFAULT 'legacy';
ALTER TABLE packages DROP CONSTRAINT packages_objects_limit_months_key;
CREATE UNIQUE INDEX packages_product_key ON packages(product) WHERE product <> 'legacy';
ALTER TABLE packages ADD CONSTRAINT packages_product_check CHECK (
    product = 'legacy' OR
    (months = 0 AND objects_limit IS NOT NULL AND price_rub > 0 AND
        ((product IN ('standard', 'extended') AND objects_limit = 1) OR
         (product = 'portfolio' AND objects_limit = 5)))
);
UPDATE packages SET is_active = false WHERE product = 'legacy';
INSERT INTO packages (product, objects_limit, months, price_rub) VALUES
    ('standard', 1, 0, 150000),
    ('extended', 1, 0, 250000),
    ('portfolio', 5, 0, 500000);

ALTER TABLE payments ADD COLUMN order_items jsonb;
ALTER TABLE reports ADD COLUMN payment_id uuid REFERENCES payments(id);
CREATE UNIQUE INDEX reports_order_building ON reports(payment_id, building_id);

-- +goose Down
ALTER TABLE reports DROP COLUMN payment_id;
ALTER TABLE payments DROP COLUMN order_items;
-- Keep historical references for paid orders even after rollback.
UPDATE packages SET objects_limit = NULL, is_active = false WHERE product <> 'legacy';
UPDATE packages SET is_active = true WHERE product = 'legacy';
ALTER TABLE packages DROP COLUMN product;
ALTER TABLE packages ADD UNIQUE (objects_limit, months);
