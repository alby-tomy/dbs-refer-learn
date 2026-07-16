---
title: "MySQL Indexing"
description: "B-tree indexes, composite indexes, covering indexes, and EXPLAIN analysis for MySQL performance."
difficulty: intermediate
tags: ["mysql", "indexing"]
order: 3
---

# MySQL Indexing

Indexes are the primary performance lever in MySQL. InnoDB uses B+ trees for all indexes, with crucial differences from PostgreSQL in clustering, secondary index behavior, and optimizer quirks.

## How InnoDB Indexes Work

InnoDB tables are **clustered** on the primary key — data rows are stored in primary key order. Secondary indexes store primary key values as row pointers.

```
Primary Key Index (Clustered)     Secondary Index (customer_id)
┌────┬──────────┐                 ┌─────────────┬─────────┐
│ id │ data...  │                 │ customer_id │ id (PK) │
├────┼──────────┤                 ├─────────────┼─────────┤
│  1 │ ...      │◀────────────────│     42      │    1    │
│  2 │ ...      │                 │     42      │    7    │
└────┴──────────┘                 └─────────────┴─────────┘
```

**Implication:** Secondary index lookups require two B-tree traversals (index → primary key → row). Keep primary keys narrow (`INT`/`BIGINT` over `UUID`).

## Creating Indexes

```sql
-- Single column
CREATE INDEX idx_orders_customer ON orders (customer_id);

-- Composite (leftmost prefix rule applies)
CREATE INDEX idx_orders_cust_status ON orders (customer_id, status, ordered_at);

-- Unique index
CREATE UNIQUE INDEX idx_customers_email ON customers (email);

-- Inline in CREATE TABLE
CREATE TABLE events (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_user_type (user_id, event_type),
    INDEX idx_created (created_at)
) ENGINE=InnoDB;
```

## Leftmost Prefix Rule

A composite index `(a, b, c)` can be used for:

| Query | Uses Index? |
|-------|-------------|
| `WHERE a = 1` | Yes |
| `WHERE a = 1 AND b = 2` | Yes |
| `WHERE a = 1 AND b = 2 AND c = 3` | Yes |
| `WHERE b = 2` | No (skips leading column) |
| `WHERE a = 1 AND c = 3` | Partially (a only) |
| `ORDER BY a, b` | Yes |

```sql
-- Optimizer can use idx_orders_cust_status for:
SELECT * FROM orders WHERE customer_id = 42 AND status = 'pending';

-- Cannot efficiently use it for:
SELECT * FROM orders WHERE status = 'pending';
```

## Covering Indexes

When all queried columns are in the index, InnoDB reads only the index (no table lookup):

```sql
CREATE INDEX idx_orders_covering ON orders (customer_id, status, amount, ordered_at);

-- Covering: all columns from index
EXPLAIN SELECT amount, ordered_at
FROM orders
WHERE customer_id = 42 AND status = 'completed';
-- Extra: Using index
```

**Production tip:** Add frequently selected columns to composite indexes only when the index isn't too wide. Wide indexes slow writes and consume buffer pool memory.

## Index Column Order Strategy

Place columns in this order:
1. Equality conditions (`=`, `IN`)
2. Range conditions (`>`, `<`, `BETWEEN`, `LIKE 'prefix%'`)
3. Columns used in `ORDER BY`

```sql
-- Good for: WHERE customer_id = ? AND ordered_at > ? ORDER BY ordered_at
CREATE INDEX idx_orders_cust_date ON orders (customer_id, ordered_at);

-- Bad: range column before equality
CREATE INDEX idx_bad ON orders (ordered_at, customer_id);
```

## Index Types in MySQL 8.0

### B-Tree (Default)

Handles equality, range, sorting, and `LIKE 'prefix%'`.

### Full-Text Index

```sql
CREATE FULLTEXT INDEX idx_articles_body ON articles (title, body);

SELECT * FROM articles
WHERE MATCH(title, body) AGAINST('mysql indexing' IN NATURAL LANGUAGE MODE);

-- Boolean mode
SELECT * FROM articles
WHERE MATCH(title, body) AGAINST('+mysql -oracle' IN BOOLEAN MODE);
```

InnoDB full-text requires minimum word length (default 3–4 chars). Configure `innodb_ft_min_token_size`.

### Multi-Valued Index (JSON Arrays, MySQL 8.0.17+)

```sql
CREATE TABLE products (
    id INT PRIMARY KEY,
    name VARCHAR(255),
    tags JSON
);

CREATE INDEX idx_tags ON products ((CAST(tags->'$[*]' AS CHAR(50) ARRAY)));

SELECT * FROM products WHERE 'electronics' MEMBER OF (tags->'$');
```

### Functional Indexes (MySQL 8.0.13+)

```sql
CREATE INDEX idx_users_email_lower ON users ((LOWER(email)));

SELECT * FROM users WHERE LOWER(email) = 'user@example.com';
```

## Invisible Indexes

Test index removal without dropping:

```sql
CREATE INDEX idx_status ON orders (status) INVISIBLE;

-- Optimizer ignores invisible indexes by default
-- Force usage for testing:
SELECT /*+ INDEX(orders idx_status) */ * FROM orders WHERE status = 'pending';

ALTER TABLE orders ALTER INDEX idx_status VISIBLE;
DROP INDEX idx_status ON orders;
```

## EXPLAIN for Index Analysis

```sql
EXPLAIN FORMAT=JSON
SELECT * FROM orders WHERE customer_id = 42 AND status = 'completed'\G

EXPLAIN ANALYZE
SELECT c.name, COUNT(o.id)
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE c.country = 'US'
GROUP BY c.id\G
```

### Reading EXPLAIN Output

| type | Quality | Description |
|------|---------|-------------|
| `const` | Best | Single row by primary key or unique index |
| `eq_ref` | Excellent | One row per joined table (unique index join) |
| `ref` | Good | Multiple rows matching index value |
| `range` | OK | Index range scan |
| `index` | Poor | Full index scan |
| `ALL` | Worst | Full table scan |

### Warning Signs in Extra

- `Using filesort` — sort not covered by index; expensive for large results
- `Using temporary` — temp table created; common with `DISTINCT` or certain `GROUP BY`
- `Using where` — filter applied after index scan (may be fine)
- `Using index condition` — Index Condition Pushdown (ICP) — generally good

## Index Maintenance

```sql
-- Index usage statistics (MySQL 8.0, performance_schema)
SELECT
    object_schema, object_name, index_name,
    count_star AS rows_read
FROM performance_schema.table_io_waits_summary_by_index_usage
WHERE object_schema = 'app_production'
  AND index_name IS NOT NULL
ORDER BY count_star ASC;

-- Unused indexes (zero reads, excluding PRIMARY)
-- Candidates for removal after verification

-- Analyze table to update statistics
ANALYZE TABLE orders;

-- Rebuild table and indexes (locks table)
OPTIMIZE TABLE orders;
```

**Production tip:** Use `pt-online-schema-change` or `gh-ost` for index changes on large tables in production — native `ALTER TABLE` can lock for hours.

## Foreign Keys and Indexes

InnoDB requires an index on referencing columns. MySQL auto-creates one if missing, but name it explicitly:

```sql
CREATE TABLE order_items (
    order_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (order_id, product_id),
    INDEX idx_product (product_id),
    FOREIGN KEY (order_id) REFERENCES orders(id),
    FOREIGN KEY (product_id) REFERENCES products(id)
) ENGINE=InnoDB;
```

## Index Design Checklist

1. Index every foreign key column
2. Match composite index order to query patterns (leftmost prefix)
3. Use covering indexes for hot read queries
4. Keep primary keys monotonic (`AUTO_INCREMENT`) for insert performance
5. Avoid redundant indexes: `(a)` is redundant if `(a, b)` exists
6. Remove unused indexes — each index slows INSERT/UPDATE/DELETE
7. Run `EXPLAIN` on all production queries with realistic data volumes

## Redundant Index Detection

```sql
-- (a) is redundant when (a, b) exists
CREATE INDEX idx_a ON t (a);        -- redundant
CREATE INDEX idx_ab ON t (a, b);    -- covers queries on (a) alone
```

## Edge Cases

- **Low cardinality indexes:** Index on `gender` or `is_active` alone rarely helps; combine with selective columns.
- **UUID primary keys:** Random UUIDs cause page splits and fragmentation. Use `UUID()` at app layer with `AUTO_INCREMENT` PK, or `UUID_TO_BIN(uuid, swap_flag=true)` for better locality.
- **`LIKE '%suffix'`:** Cannot use B-tree index. Consider full-text or external search (Elasticsearch).
- **Hash indexes:** Only available in Memory engine, not InnoDB. No range queries.
- **Index merge:** MySQL may use multiple indexes (`index_merge=union`) — often slower than one good composite index.

```sql
-- Check if index merge is happening
EXPLAIN SELECT * FROM orders WHERE customer_id = 1 OR status = 'pending';
-- type: index_merge
-- Consider: CREATE INDEX idx_cust_status ON orders (customer_id, status);
```

Indexes are not free — they accelerate reads at the cost of write amplification and storage. Design indexes from measured query patterns, not speculation.
