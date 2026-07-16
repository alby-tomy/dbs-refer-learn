---
title: "PostgreSQL Queries"
description: "Master SELECT, JOINs, CTEs, window functions, and subqueries for expressive and performant SQL."
difficulty: intermediate
tags: ["postgresql", "queries"]
order: 2
---

# PostgreSQL Queries

PostgreSQL implements a rich subset of SQL:2016 with powerful extensions for analytics, recursion, and complex filtering. This guide covers the query patterns you will use daily in production.

## SELECT Fundamentals

```sql
-- Sample schema for examples
CREATE TABLE customers (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    country TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE orders (
    id SERIAL PRIMARY KEY,
    customer_id INT REFERENCES customers(id),
    amount NUMERIC(10,2),
    status TEXT,
    ordered_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE order_items (
    id SERIAL PRIMARY KEY,
    order_id INT REFERENCES orders(id),
    product_name TEXT,
    quantity INT,
    unit_price NUMERIC(10,2)
);
```

```sql
-- Filtering, ordering, pagination
SELECT id, name, country
FROM customers
WHERE country IN ('US', 'CA', 'UK')
  AND created_at >= '2024-01-01'
ORDER BY created_at DESC
LIMIT 50 OFFSET 100;

-- DISTINCT ON: pick first row per group (PostgreSQL-specific)
SELECT DISTINCT ON (customer_id)
    customer_id, id AS latest_order_id, amount, ordered_at
FROM orders
ORDER BY customer_id, ordered_at DESC;
```

**Production tip:** Prefer keyset pagination (`WHERE id > $last_id ORDER BY id LIMIT 50`) over `OFFSET` for large tables — `OFFSET` scans and discards rows.

## JOINs

```sql
-- INNER JOIN: only matching rows
SELECT c.name, o.id AS order_id, o.amount
FROM customers c
INNER JOIN orders o ON o.customer_id = c.id
WHERE o.status = 'completed';

-- LEFT JOIN: all customers, even without orders
SELECT c.name, COUNT(o.id) AS order_count, COALESCE(SUM(o.amount), 0) AS total_spent
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'completed'
GROUP BY c.id, c.name;

-- Multiple joins with aggregation
SELECT
    c.name,
    o.id AS order_id,
    SUM(oi.quantity * oi.unit_price) AS line_total
FROM customers c
JOIN orders o ON o.customer_id = c.id
JOIN order_items oi ON oi.order_id = o.id
GROUP BY c.name, o.id
HAVING SUM(oi.quantity * oi.unit_price) > 100;
```

### JOIN Types Reference

| Type | Behavior |
|------|----------|
| `INNER JOIN` | Only rows with matches in both tables |
| `LEFT JOIN` | All left rows; NULLs where no right match |
| `RIGHT JOIN` | All right rows; NULLs where no left match |
| `FULL OUTER JOIN` | All rows from both; NULLs where no match |
| `CROSS JOIN` | Cartesian product — use carefully |

**Edge case:** Placing filters in `ON` vs. `WHERE` changes results with outer joins:

```sql
-- LEFT JOIN with filter in ON: keeps customers with no completed orders
SELECT c.name, o.amount
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'completed';

-- Filter in WHERE converts LEFT JOIN to INNER JOIN behavior for non-matching rows
SELECT c.name, o.amount
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.status = 'completed';  -- excludes customers with no orders
```

## Subqueries

```sql
-- Scalar subquery
SELECT name,
       (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS order_count
FROM customers c;

-- IN / EXISTS (prefer EXISTS for correlated checks — often faster)
SELECT name
FROM customers c
WHERE EXISTS (
    SELECT 1 FROM orders o
    WHERE o.customer_id = c.id AND o.amount > 500
);

-- Subquery in FROM (derived table)
SELECT country, avg_order
FROM (
    SELECT c.country, AVG(o.amount) AS avg_order
    FROM customers c
    JOIN orders o ON o.customer_id = c.id
    GROUP BY c.country
) country_stats
WHERE avg_order > 200;
```

## Common Table Expressions (CTEs)

```sql
-- Readable multi-step query
WITH recent_orders AS (
    SELECT *
    FROM orders
    WHERE ordered_at >= NOW() - INTERVAL '30 days'
),
customer_totals AS (
    SELECT customer_id, SUM(amount) AS total
    FROM recent_orders
    WHERE status = 'completed'
    GROUP BY customer_id
)
SELECT c.name, ct.total
FROM customer_totals ct
JOIN customers c ON c.id = ct.customer_id
ORDER BY ct.total DESC
LIMIT 10;
```

### Recursive CTEs

```sql
-- Organizational hierarchy
CREATE TABLE employees (
    id INT PRIMARY KEY,
    name TEXT,
    manager_id INT REFERENCES employees(id)
);

WITH RECURSIVE org_tree AS (
    SELECT id, name, manager_id, 1 AS depth, ARRAY[id] AS path
    FROM employees
    WHERE manager_id IS NULL

    UNION ALL

    SELECT e.id, e.name, e.manager_id, ot.depth + 1, ot.path || e.id
    FROM employees e
    JOIN org_tree ot ON e.manager_id = ot.id
    WHERE NOT e.id = ANY(ot.path)  -- cycle prevention
)
SELECT * FROM org_tree ORDER BY path;
```

**Production tip (PostgreSQL 12+):** CTEs are inlined by default. Use `WITH ... AS MATERIALIZED (...)` to force spooling when the CTE is referenced multiple times and inlining hurts performance.

```sql
WITH big_filter AS MATERIALIZED (
    SELECT id FROM orders WHERE ordered_at >= '2024-01-01'
)
SELECT * FROM big_filter bf JOIN order_items oi ON oi.order_id = bf.id;
```

## Window Functions

Window functions compute aggregates over a "window" of rows without collapsing them into a single output row.

```sql
-- Ranking
SELECT
    customer_id,
    amount,
    ordered_at,
    ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY ordered_at DESC) AS rn,
    RANK() OVER (ORDER BY amount DESC) AS amount_rank
FROM orders;

-- Running totals and moving averages
SELECT
    ordered_at::date AS day,
    amount,
    SUM(amount) OVER (ORDER BY ordered_at ROWS UNBOUNDED PRECEDING) AS running_total,
    AVG(amount) OVER (
        ORDER BY ordered_at
        ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
    ) AS seven_order_avg
FROM orders
WHERE status = 'completed';

-- LAG / LEAD for period-over-period comparison
SELECT
    ordered_at::date AS day,
    SUM(amount) AS daily_total,
    LAG(SUM(amount)) OVER (ORDER BY ordered_at::date) AS prev_day,
    SUM(amount) - LAG(SUM(amount)) OVER (ORDER BY ordered_at::date) AS delta
FROM orders
GROUP BY ordered_at::date;
```

### Key Window Functions

| Function | Purpose |
|----------|---------|
| `ROW_NUMBER()` | Unique sequential number per partition |
| `RANK()` / `DENSE_RANK()` | Ranking with/without gaps |
| `LAG()` / `LEAD()` | Access previous/next row |
| `FIRST_VALUE()` / `LAST_VALUE()` | First/last in window frame |
| `NTILE(n)` | Divide into n buckets |

## Advanced Filtering

```sql
-- FILTER clause (cleaner than CASE in aggregates)
SELECT
    COUNT(*) AS total_orders,
    COUNT(*) FILTER (WHERE status = 'completed') AS completed,
    COUNT(*) FILTER (WHERE status = 'cancelled') AS cancelled
FROM orders;

-- Array operations
SELECT * FROM customers WHERE country = ANY(ARRAY['US', 'CA']);

-- Pattern matching (use indexes with pg_trgm for LIKE '%foo%')
SELECT * FROM customers WHERE name ILIKE '%smith%';
```

## EXPLAIN Your Queries

Always verify execution plans for production queries:

```sql
EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT c.name, SUM(o.amount)
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE c.country = 'US'
GROUP BY c.name;
```

Look for sequential scans on large tables, high "Rows Removed by Filter" counts, and nested loop joins on unindexed foreign keys.

## Anti-Patterns to Avoid

1. **`SELECT *` in application code** — fetch only needed columns; reduces I/O and memory.
2. **Correlated subqueries in SELECT lists** — runs once per row; rewrite as JOIN or window function.
3. **OR conditions on different columns** — often prevents index use; consider `UNION ALL` of separate indexed queries.
4. **Implicit type coercion** — `WHERE id = '123'` may cast the column and skip indexes; match parameter types.

## Edge Cases

- **`NULLS FIRST` / `NULLS LAST`:** Default sort places NULLs last for `ASC`, first for `DESC` in PostgreSQL.
- **Division:** `5 / 2` returns `2` (integer division). Use `5.0 / 2` or `NUMERIC` casting.
- **Empty string vs. NULL:** PostgreSQL treats them differently; `'' IS NULL` is false.
