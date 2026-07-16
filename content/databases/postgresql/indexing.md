---
title: "PostgreSQL Indexing"
description: "B-tree, GIN, GiST, partial indexes, and EXPLAIN analysis for optimal query performance."
difficulty: intermediate
tags: ["postgresql", "indexing"]
order: 3
---

# PostgreSQL Indexing

Indexes are the primary tool for accelerating reads in PostgreSQL. Choosing the right index type and definition can mean the difference between millisecond and minute-long queries.

## How PostgreSQL Uses Indexes

PostgreSQL's query planner estimates costs and chooses between sequential scan, index scan, bitmap index scan, or index-only scan. An index is beneficial when it eliminates enough heap fetches to justify random I/O.

```sql
-- Check if an index is being used
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM orders WHERE customer_id = 42 AND status = 'completed';
```

## B-Tree Indexes (Default)

B-tree is the default and handles equality, range, `IN`, `IS NULL`, and sorting.

```sql
CREATE INDEX idx_orders_customer_id ON orders (customer_id);
CREATE INDEX idx_orders_status_ordered ON orders (status, ordered_at DESC);

-- Composite index column order matters: leading column must be in WHERE for efficiency
-- Good: WHERE customer_id = 1 AND status = 'completed'
-- Bad:  WHERE status = 'completed'  (cannot use customer_id-leading index efficiently)
```

### Covering Indexes (Index-Only Scans)

```sql
CREATE INDEX idx_orders_covering ON orders (customer_id) INCLUDE (amount, status);

-- Planner can satisfy query entirely from index if visibility map allows
SELECT amount, status FROM orders WHERE customer_id = 42;
```

**Production tip:** `INCLUDE` columns are stored in leaf pages only — they cannot be used in index conditions but enable index-only scans for SELECT lists.

## Partial Indexes

Index a subset of rows to save space and improve write performance:

```sql
-- Only index active, non-deleted rows
CREATE INDEX idx_orders_active ON orders (customer_id, ordered_at)
WHERE status NOT IN ('cancelled', 'archived');

-- Unique partial index: one active subscription per user
CREATE UNIQUE INDEX idx_one_active_sub ON subscriptions (user_id)
WHERE status = 'active' AND cancelled_at IS NULL;
```

Partial indexes shine when queries consistently filter on the same predicate. The query's `WHERE` clause must match the index predicate (or be more restrictive).

## GIN Indexes (Generalized Inverted Index)

GIN excels at composite values: arrays, JSONB, full-text search.

```sql
-- JSONB containment and key existence
CREATE INDEX idx_users_metadata ON users USING GIN (metadata jsonb_path_ops);
-- jsonb_path_ops: smaller, faster for @> containment; no support for ? key ops

CREATE INDEX idx_users_metadata_full ON users USING GIN (metadata);
-- Default jsonb_ops: supports @>, ?, ?&, ?|

SELECT * FROM users WHERE metadata @> '{"plan": "enterprise"}';
SELECT * FROM users WHERE metadata ? 'verified';

-- Array containment
CREATE INDEX idx_users_tags ON users USING GIN (tags);
SELECT * FROM users WHERE tags @> ARRAY['admin', 'beta'];

-- Full-text search
CREATE INDEX idx_articles_fts ON articles USING GIN (to_tsvector('english', body));
SELECT * FROM articles
WHERE to_tsvector('english', body) @@ plainto_tsquery('english', 'postgresql indexing');
```

**Edge case:** GIN indexes are expensive to update. High-write tables with GIN indexes may see insert slowdowns. Consider `fastupdate` (default on) and periodic `REINDEX` for bloat.

## GiST Indexes (Generalized Search Tree)

GiST supports geometric data, ranges, and nearest-neighbor queries:

```sql
CREATE TABLE locations (
    id SERIAL PRIMARY KEY,
    name TEXT,
    coords POINT,
    availability TSRANGE
);

CREATE INDEX idx_locations_coords ON locations USING GIST (coords);
CREATE INDEX idx_locations_availability ON locations USING GIST (availability);

-- Nearest neighbor
SELECT name, coords <-> POINT(40.7, -74.0) AS distance
FROM locations
ORDER BY coords <-> POINT(40.7, -74.0)
LIMIT 5;

-- Range overlap
SELECT * FROM locations
WHERE availability && TSRANGE('2024-06-01', '2024-06-30');
```

## BRIN Indexes (Block Range INdexes)

BRIN is tiny and effective for naturally ordered data (timestamps, auto-increment IDs):

```sql
CREATE INDEX idx_events_created_brin ON events USING BRIN (created_at)
WITH (pages_per_range = 128);

-- Ideal for: WHERE created_at BETWEEN '2024-01-01' AND '2024-01-31'
-- on a table where rows are inserted chronologically
```

## Hash Indexes

Rarely used since PostgreSQL 10 added WAL logging for hash indexes. B-tree handles equality well; hash offers no significant advantage in most cases.

## Expression and Functional Indexes

```sql
-- Case-insensitive email lookup
CREATE INDEX idx_users_email_lower ON users (LOWER(email));
SELECT * FROM users WHERE LOWER(email) = LOWER('User@Example.com');

-- Date truncation for daily reports
CREATE INDEX idx_orders_day ON orders ((ordered_at::date));
SELECT * FROM orders WHERE ordered_at::date = '2024-06-15';
```

## EXPLAIN Deep Dive

```sql
EXPLAIN (ANALYZE, BUFFERS, VERBOSE, FORMAT TEXT)
SELECT o.*
FROM orders o
JOIN customers c ON c.id = o.customer_id
WHERE c.country = 'US'
  AND o.ordered_at >= '2024-01-01';
```

### Key EXPLAIN Nodes

| Node | Meaning |
|------|---------|
| `Seq Scan` | Full table scan — OK for small tables or most rows needed |
| `Index Scan` | Traverse index, fetch heap tuples |
| `Bitmap Index Scan` | Build TID bitmap from index, then heap fetch in order |
| `Index Only Scan` | All columns from index; no heap fetch if visibility map set |
| `Nested Loop` | For each outer row, scan inner — good with index on inner |
| `Hash Join` | Build hash table on smaller side |
| `Merge Join` | Both sides sorted; efficient for large equi-joins |

### Red Flags

- `Seq Scan` on millions of rows with selective `WHERE`
- `Rows Removed by Filter` >> `Rows Returned`
- `Buffers: shared read` much higher than `hit` (cold cache or too much data)
- Estimated rows wildly different from actual (stale statistics)

## Index Maintenance

```sql
-- Update statistics after bulk loads
ANALYZE orders;

-- Check index bloat and usage
SELECT
    schemaname, relname AS table_name, indexrelname AS index_name,
    idx_scan, idx_tup_read, idx_tup_fetch,
    pg_size_pretty(pg_relation_size(indexrelid)) AS index_size
FROM pg_stat_user_indexes
ORDER BY idx_scan ASC;

-- Unused indexes (candidates for removal)
SELECT indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid))
FROM pg_stat_user_indexes
WHERE idx_scan = 0 AND schemaname = 'public';

-- Rebuild bloated index (PostgreSQL 12+, non-blocking)
REINDEX INDEX CONCURRENTLY idx_orders_customer_id;
```

**Production tip:** Every index slows writes (INSERT/UPDATE/DELETE must update index pages). Audit indexes quarterly; remove unused ones.

## Index Design Checklist

1. Index foreign keys — PostgreSQL does not auto-index them.
2. Match composite index column order to query filter + sort patterns.
3. Use partial indexes for skewed access patterns (soft deletes, status filters).
4. Use GIN for JSONB, arrays, and full-text — not B-tree.
5. Run `EXPLAIN ANALYZE` on production-like data volumes.
6. Set `log_min_duration_statement` and `pg_stat_statements` to find missing indexes.

## Edge Cases

- **Too many indexes:** Write amplification and planner confusion (more paths to estimate).
- **Low cardinality columns alone:** Index on `BOOLEAN` or `gender` rarely helps; combine with selective columns.
- **`LIKE 'prefix%'`:** B-tree works. `LIKE '%suffix'` needs `pg_trgm` GIN/GiST extension.
- **NULL in unique index:** Multiple NULLs allowed unless `UNIQUE NULLS NOT DISTINCT` (PostgreSQL 15+).

```sql
CREATE UNIQUE INDEX idx_unique_email ON users (email) NULLS NOT DISTINCT;
```
