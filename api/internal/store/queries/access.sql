-- name: ListPackages :many
SELECT * FROM packages WHERE is_active AND product <> 'legacy' ORDER BY price_rub;

-- name: GetPackage :one
SELECT * FROM packages WHERE id = $1 AND is_active AND product <> 'legacy';

-- name: CreatePayment :one
INSERT INTO payments (user_id, package_id, amount_rub, status, provider, order_items)
VALUES ($1, $2, $3, 'pending', 'mock', $4)
RETURNING *;

-- name: GetPaymentForUpdate :one
SELECT * FROM payments WHERE id = $1 AND user_id = $2 FOR UPDATE;

-- name: CompletePayment :exec
UPDATE payments SET status = 'succeeded', access_id = $2 WHERE id = $1;

-- name: GetCurrentAccess :one
SELECT a.*, p.months
FROM accesses a JOIN packages p ON p.id = a.package_id
WHERE a.user_id = $1 AND a.status = 'active' AND a.ends_at > now()
ORDER BY a.starts_at DESC LIMIT 1;

-- name: ListPayments :many
SELECT p.id, p.amount_rub, p.status, p.provider, p.created_at, u.email, u.company_name,
       pk.objects_limit, pk.months, pk.product
FROM payments p JOIN users u ON u.id = p.user_id JOIN packages pk ON pk.id = p.package_id
ORDER BY p.created_at DESC LIMIT 500;
