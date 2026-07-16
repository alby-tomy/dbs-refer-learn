---
title: "MySQL Queries"
description: "SELECT, JOINs, CTEs, window functions, and subqueries for effective MySQL SQL development."
difficulty: intermediate
tags: ["mysql", "queries"]
order: 2
---

# MySQL Queries

MySQL 8.0 brought window functions, CTEs, and improved optimizer capabilities. This guide covers the query patterns essential for application and analytics workloads.

## Sample Schema

```sql
CREATE TABLE customers (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    country CHAR(2),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE orders (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    customer_id INT UNSIGNED NOT NULL,
    amount DECIMAL(10,2),
    status VARCHAR(50),
    ordered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_customer (customer_id),
    FOREIGN KEY (customer_id) REFERENCES customers(id)
) ENGINE=InnoDB;

CREATE TABLE order_items (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id INT UNSIGNED NOT NULL,
    product_name VARCHAR(255),
    quantity INT UNSIGNED,
    unit_price DECIMAL(10,2),
    FOREIGN KEY (order_id) REFERENCES orders(id)
) ENGINE=InnoDB;
```

## SELECT and Filtering

```sql
-- Basic query with pagination
SELECT id, name, country
FROM customers
WHERE country IN ('US', 'CA', 'GB')
  AND created_at >= '2024-01-01'
ORDER BY created_at DESC
LIMIT 50 OFFSET 100;

-- Keyset pagination (preferred for large tables)
SELECT id, name, country
FROM customers
WHERE id > 1000
ORDER BY id
LIMIT 50;
```

**Production tip:** `OFFSET` forces MySQL to scan and discard rows. Keyset pagination scales linearly; offset pagination degrades with page depth.

## JOINs

```sql
-- INNER JOIN
SELECT c.name, o.id AS order_id, o.amount
FROM customers c
INNER JOIN orders o ON o.customer_id = c.id
WHERE o.status = 'completed';

-- LEFT JOIN with aggregation
SELECT
    c.name,
    COUNT(o.id) AS order_count,
    COALESCE(SUM(o.amount), 0) AS total_spent
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'completed'
GROUP BY c.id, c.name;

-- Multiple joins
SELECT
    c.name,
    o.id AS order_id,
    SUM(oi.quantity * oi.unit_price) AS line_total
FROM customers c
JOIN orders o ON o.customer_id = c.id
JOIN order_items oi ON oi.order_id = o.id
GROUP BY c.name, o.id
HAVING line_total > 100;
```

### JOIN Pitfalls

```sql
-- Filter placement matters with outer joins
-- Keeps customers without completed orders (amount = NULL)
SELECT c.name, o.amount
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'completed';

-- WHERE converts to inner join behavior
SELECT c.name, o.amount
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.status = 'completed';
```

MySQL does not support `FULL OUTER JOIN`. Emulate with `UNION`:

```sql
SELECT c.name, o.amount FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
UNION
SELECT c.name, o.amount FROM customers c
RIGHT JOIN orders o ON o.customer_id = c.id;
```

## Subqueries

```sql
-- Scalar subquery
SELECT name,
    (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS order_count
FROM customers c;

-- EXISTS (preferred for existence checks)
SELECT name FROM customers c
WHERE EXISTS (
    SELECT 1 FROM orders o
    WHERE o.customer_id = c.id AND o.amount > 500
);

-- Derived table
SELECT country, avg_order FROM (
    SELECT c.country, AVG(o.amount) AS avg_order
    FROM customers c
    JOIN orders o ON o.customer_id = c.id
    GROUP BY c.country
) stats
WHERE avg_order > 200;
```

## Common Table Expressions (CTEs)

Available in MySQL 8.0+:

```sql
WITH recent_orders AS (
    SELECT * FROM orders
    WHERE ordered_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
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
CREATE TABLE employees (
    id INT PRIMARY KEY,
    name VARCHAR(255),
    manager_id INT,
    FOREIGN KEY (manager_id) REFERENCES employees(id)
) ENGINE=InnoDB;

WITH RECURSIVE org_tree AS (
    SELECT id, name, manager_id, 1 AS depth
    FROM employees
    WHERE manager_id IS NULL

    UNION ALL

    SELECT e.id, e.name, e.manager_id, ot.depth + 1
    FROM employees e
    JOIN org_tree ot ON e.manager_id = ot.id
)
SELECT * FROM org_tree ORDER BY depth, name;
```

**Edge case:** MySQL limits recursive CTE iterations (default `cte_max_recursion_depth = 1000`). Increase if needed:

```sql
SET SESSION cte_max_recursion_depth = 10000;
```

## Window Functions

```sql
-- Ranking
SELECT
    customer_id,
    amount,
    ordered_at,
    ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY ordered_at DESC) AS rn,
    RANK() OVER (ORDER BY amount DESC) AS amount_rank,
    DENSE_RANK() OVER (ORDER BY amount DESC) AS dense_rank
FROM orders;

-- Running totals
SELECT
    DATE(ordered_at) AS day,
    amount,
    SUM(amount) OVER (ORDER BY ordered_at ROWS UNBOUNDED PRECEDING) AS running_total,
    AVG(amount) OVER (
        ORDER BY ordered_at
        ROWS BETWEEN 6 PRECEDING AND CURRENT ROW
    ) AS moving_avg_7
FROM orders
WHERE status = 'completed';

-- LAG / LEAD
SELECT
    DATE(ordered_at) AS day,
    SUM(amount) AS daily_total,
    LAG(SUM(amount)) OVER (ORDER BY DATE(ordered_at)) AS prev_day,
    SUM(amount) - LAG(SUM(amount)) OVER (ORDER BY DATE(ordered_at)) AS delta
FROM orders
GROUP BY DATE(ordered_at);
```

### Top-N Per Group

```sql
-- Latest order per customer
SELECT * FROM (
    SELECT
        o.*,
        ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY ordered_at DESC) AS rn
    FROM orders o
) ranked
WHERE rn = 1;
```

## EXPLAIN Analysis

```sql
EXPLAIN FORMAT=TREE
SELECT c.name, SUM(o.amount)
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE c.country = 'US'
GROUP BY c.name;

-- Traditional format
EXPLAIN ANALYZE
SELECT * FROM orders WHERE customer_id = 42 AND status = 'completed';
```

### Key EXPLAIN Columns (traditional format)

| Column | Meaning |
|--------|---------|
| `type` | `ALL` (worst) → `index` → `range` → `ref` → `eq_ref` → `const` |
| `key` | Index actually used |
| `rows` | Estimated rows examined |
| `Extra` | `Using filesort`, `Using temporary`, `Using index` |

**Red flags:** `type: ALL` on large tables, `Using filesort` + `Using temporary` on big result sets.

## Anti-Patterns

1. **`SELECT *`** — fetch only needed columns
2. **Functions on indexed columns** — `WHERE YEAR(ordered_at) = 2024` prevents index use
3. **`OR` across columns** — `WHERE a = 1 OR b = 2` often can't use indexes; try `UNION ALL`
4. **`NOT IN` with NULLs** — returns empty set if subquery contains NULL; use `NOT EXISTS`
5. **Implicit conversions** — match parameter types to column types

```sql
-- Bad: converts column
WHERE phone = 5551234567

-- Good
WHERE phone = '5551234567'
```

## Edge Cases

- **`ONLY_FULL_GROUP_BY`:** Every non-aggregated SELECT column must appear in GROUP BY
- **`sql_mode` affects behavior:** Test queries with production sql_mode
- **Empty string vs NULL:** Both exist; `'' IS NULL` is false
- **Division:** Integer division in MySQL — `5/2` = `2.5000` in DECIMAL context but `2` with integers; use `5/2.0`

Master these patterns, then pair with proper **Indexing** and **EXPLAIN** analysis for production-grade query performance.
