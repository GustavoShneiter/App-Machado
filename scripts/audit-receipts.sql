-- psql -X -v spreadsheet_id=... -v start_date=2026-12-01 -v end_date=2026-12-28 -f scripts/audit-receipts.sql
-- Valores em centavos. Usa uma única conexão anual e recusa unidade ambígua.
\set ON_ERROR_STOP on
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'America/Sao_Paulo';
SET LOCAL statement_timeout='30s';
SELECT tenant_id AS unit FROM spreadsheet_connections
 WHERE spreadsheet_id=:'spreadsheet_id' AND year=extract(year FROM :'start_date'::date)
 AND year=extract(year FROM :'end_date'::date) AND :'start_date'::date<=:'end_date'::date
\gset

-- Primeiro agregar cada origem. Cruzar itens com parcelas diretamente multiplicaria os dois.
WITH days AS (
 SELECT :'start_date'::date + n AS day FROM generate_series(0,:'end_date'::date-:'start_date'::date) n
), commands_in_period AS (
 SELECT c.id, coalesce(a.starts_at,c.closed_at,c.created_at)::date AS day,
        c.surcharge_cents-c.discount_cents AS adjustment,
        a.is_additional_service, a.expected_price_cents
 FROM commands c LEFT JOIN appointments a ON a.id=c.appointment_id AND a.tenant_id=c.tenant_id
 WHERE c.tenant_id=:'unit' AND c.status IN ('closed','awaiting_payment')
 AND coalesce(a.starts_at,c.closed_at,c.created_at)::date BETWEEN :'start_date' AND :'end_date'
), lines AS (
 SELECT c.id,c.day,c.adjustment,
   coalesce(sum(amount) FILTER (WHERE NOT covered AND i.type='service'),0) AS services,
   coalesce(sum(amount) FILTER (WHERE NOT covered AND i.type='product'),0) AS products,
   coalesce(sum(amount) FILTER (WHERE covered),0) AS redeemed,
   c.is_additional_service AND count(*) FILTER (WHERE i.type='service')>1
    AND bool_or(i.unit_price_cents=c.expected_price_cents AND i.type='service')
    AND sum(amount) FILTER (WHERE i.type='service')>c.expected_price_cents AS review_price
 FROM commands_in_period c LEFT JOIN command_items i ON i.command_id=c.id AND i.tenant_id=:'unit'
 CROSS JOIN LATERAL (SELECT i.quantity::bigint*i.unit_price_cents AS amount,
    EXISTS(SELECT FROM package_redemptions r WHERE r.command_item_id=i.id AND r.tenant_id=:'unit') AS covered) v
 GROUP BY c.id,c.day,c.adjustment,c.is_additional_service,c.expected_price_cents
), receipts AS (
 SELECT command_id,paid_at::date AS day,sum(amount_cents) AS paid
 FROM payments WHERE tenant_id=:'unit' AND reversed_at IS NULL
 AND paid_at::date BETWEEN :'start_date' AND :'end_date' GROUP BY 1,2
), ledger AS (
 SELECT coalesce(l.day,r.day) AS day,sum(services) AS services,sum(products) AS products,
 sum(adjustment) AS adjustments,sum(redeemed) AS covered,sum(paid) AS paid,
 count(*) FILTER (WHERE coalesce(services+products+adjustment,0)<>coalesce(paid,0)) AS check_command_date,
 count(*) FILTER (WHERE review_price) AS check_price
 FROM lines l FULL JOIN receipts r ON r.command_id=l.id AND r.day=l.day GROUP BY 1
), plans AS (
 SELECT sold_at::date AS day,sum(amount_cents) AS plans FROM package_sales
 WHERE tenant_id=:'unit' AND status<>'cancelled' AND sold_at::date BETWEEN :'start_date' AND :'end_date' GROUP BY 1
), drawer AS (
 SELECT created_at::date AS day,sum(amount_cents) AS net FROM cash_movements
 WHERE tenant_id=:'unit' AND (command_id IS NOT NULL OR package_sale_id IS NOT NULL)
 AND type IN ('sale','expense') AND created_at::date BETWEEN :'start_date' AND :'end_date' GROUP BY 1
)
SELECT day,coalesce(services,0) AS services,coalesce(products,0) AS products,coalesce(adjustments,0) AS adjustments,
 coalesce(covered,0) AS covered_excluded,coalesce(paid,0) AS paid,coalesce(plans,0) AS plans,
 coalesce(paid,0)+coalesce(plans,0) AS received,coalesce(net,0) AS drawer,
 coalesce(check_command_date,0) AS check_command_date,coalesce(check_price,0) AS check_price
FROM days LEFT JOIN ledger USING(day) LEFT JOIN plans USING(day) LEFT JOIN drawer USING(day) ORDER BY day;
ROLLBACK;
