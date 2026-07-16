---
title: "Indexing Fundamentals"
description: "How indexes work under the hood — B-trees, hash indexes, composite and covering indexes, and when each helps or hurts."
difficulty: intermediate
tags: ["indexing", "performance", "b-tree", "query-optimization"]
order: 3
---

# Indexing Fundamentals

Indexes are data structures that speed up data retrieval at the cost of additional storage and slower writes. Without indexes, the database performs full table scans. With the wrong indexes, you waste disk space and degrade insert/update performance. This guide covers index types, internals, and production decision-making.

## How Indexes Work (Conceptual)

Think of a database index like a book's index: instead of reading every page to find a topic, you look up the topic and jump directly to the page number.

```
Without index:  Scan 1M rows → O(n)
With B-tree:    Tree traversal → O(log n)
```

Every index is a separate structure the database maintains alongside the table (heap). When you `INSERT`, `UPDATE`, or `DELETE`, the database must update both the table and every index on affected columns.

## B-Tree Indexes

B-trees (technically B+ trees in most databases) are the default index type in PostgreSQL, MySQL (InnoDB), SQL Server, and Oracle.

### Structure

- **Balanced tree** — all leaf nodes at the same depth
- **Leaf nodes** contain sorted key values + pointers to table rows (or row IDs)
- **Internal nodes** guide traversal without scanning all data

```
                    [50]
                   /    \
              [20,35]  [70,90]
              /  |  \    /  |  \
         leaves with row pointers
```

### When B-Trees Excel

| Query Pattern | Example |
|---------------|---------|
| Equality | `WHERE user_id = 42` |
| Range | `WHERE created_at BETWEEN '2025-01-01' AND '2025-12-31'` |
| Prefix match | `WHERE email LIKE 'alice%'` (not `'%alice'`) |
| Sorting | `ORDER BY created_at DESC` (can avoid sort step) |
| MIN/MAX | `SELECT MAX(id) FROM orders` on indexed column |

```sql
-- PostgreSQL
CREATE INDEX idx_orders_user_id ON orders(user_id);
CREATE INDEX idx_orders_created_at ON orders(created_at DESC);

-- Verify index usage
EXPLAIN ANALYZE
SELECT * FROM orders
WHERE user_id = 42
  AND created_at >= '2025-01-01';
```

### Production Considerations

- **Selectivity matters:** An index on `gender` (2 values) rarely helps. An index on `email` (unique) almost always helps.
- **Write amplification:** Each index adds overhead per write. A table with 8 indexes inserts ~8x more index pages than a table with 1.
- **Index bloat:** Heavy updates cause page splits and dead space. Schedule `REINDEX` or use autovacuum tuning (PostgreSQL).

## Hash Indexes

Hash indexes map keys to buckets via a hash function. Lookup is O(1) average case for **exact equality** only.

```sql
-- PostgreSQL (persistent since PG 10)
CREATE INDEX idx_sessions_token ON sessions USING HASH (token);

-- MySQL: MEMORY engine supports HASH; InnoDB uses B-tree by default
```

### B-Tree vs. Hash

| Feature | B-Tree | Hash |
|---------|--------|------|
| Equality (`=`) | Fast | Fastest |
| Range (`<`, `>`, `BETWEEN`) | Yes | No |
| Sorting | Yes | No |
| Prefix `LIKE` | Yes | No |
| Collision handling | N/A | Chaining/open addressing |

### Real-World Use Cases

- Session token lookup (`WHERE token = $1`)
- UUID primary key point lookups (B-tree is still fine; hash marginal gain)
- In-memory caches (Redis uses hash tables natively)

### Edge Cases

- Hash indexes cannot satisfy `ORDER BY` or range predicates — the planner will ignore them.
- After crashes (older PostgreSQL versions), hash indexes required rebuild. Modern versions are WAL-logged and durable.

## Composite (Multi-Column) Indexes

A composite index spans multiple columns. **Column order matters** — a lot.

```sql
CREATE INDEX idx_orders_user_status_date
ON orders(user_id, status, created_at);
```

### Left-Prefix Rule

This index supports:

```sql
-- Uses index (left prefix)
WHERE user_id = 1
WHERE user_id = 1 AND status = 'active'
WHERE user_id = 1 AND status = 'active' AND created_at > '2025-06-01'

-- Does NOT use index efficiently
WHERE status = 'active'                    -- skips leading column
WHERE created_at > '2025-06-01'            -- skips leading columns
WHERE user_id = 1 AND created_at > '...'  -- status skipped; partial use
```

### Column Ordering Strategy

Place columns in this priority:

1. **Equality columns first** (`=`, `IN`)
2. **Range columns last** (`>`, `<`, `BETWEEN`, `LIKE 'prefix%'`)
3. **Higher selectivity first** among equality columns (usually)

```sql
-- Good: status has few values but is equality; created_at is range
CREATE INDEX idx_events_status_created
ON events(status, created_at)
WHERE status = 'pending';  -- partial index (see below)
```

### Real-World Example: E-Commerce

```sql
-- Query: active orders for a user, newest first
SELECT * FROM orders
WHERE user_id = $1 AND status = 'active'
ORDER BY created_at DESC
LIMIT 20;

-- Optimal index
CREATE INDEX idx_orders_user_status_created
ON orders(user_id, status, created_at DESC);
```

## Covering Indexes (Index-Only Scans)

A **covering index** includes all columns needed by a query, so the database never touches the table heap.

```sql
-- Query only needs user_id and total
SELECT user_id, total FROM orders WHERE status = 'shipped';

-- Covering index: INCLUDE adds non-key columns (PostgreSQL 11+)
CREATE INDEX idx_orders_status_covering
ON orders(status) INCLUDE (user_id, total);

-- MySQL alternative: add columns to index (no INCLUDE syntax)
CREATE INDEX idx_orders_status_covering
ON orders(status, user_id, total);
```

### Benefits

- Eliminates heap fetches (random I/O)
- Dramatically faster for read-heavy reporting queries
- Smaller working set if indexed columns are narrower than full rows

### Trade-offs

| Pro | Con |
|-----|-----|
| Faster reads | Larger index size |
| Less buffer cache pressure | Slower writes (more index data to update) |
| Enables index-only scans | Must match query column list precisely |

```sql
EXPLAIN ANALYZE
SELECT user_id, total FROM orders WHERE status = 'shipped';
-- Look for: "Index Only Scan" (PostgreSQL) or "Using index" (MySQL)
```

## Partial Indexes

Index only a subset of rows — smaller, faster, cheaper.

```sql
-- Only index unpaid invoices (maybe 5% of rows)
CREATE INDEX idx_invoices_unpaid
ON invoices(due_date)
WHERE paid = false;
```

**Use when:** Queries always filter on the same condition and the subset is small.

## Unique Indexes

Enforce uniqueness and serve lookups.

```sql
CREATE UNIQUE INDEX idx_users_email ON users(LOWER(email));
-- Case-insensitive unique email
```

Unique indexes are also the backing structure for `PRIMARY KEY` and `UNIQUE` constraints.

## Index Types by Database

| Database | Notable Index Types |
|----------|---------------------|
| PostgreSQL | B-tree, Hash, GIN, GiST, BRIN, SP-GiST |
| MySQL/InnoDB | B-tree (default), FULLTEXT, SPATIAL |
| SQL Server | Clustered, Non-clustered, Columnstore |
| MongoDB | Single, Compound, Multikey, Text, Geospatial |

### GIN (PostgreSQL) — Worth Mentioning

Inverted index for composite values: arrays, JSONB, full-text search.

```sql
CREATE INDEX idx_posts_tags ON posts USING GIN (tags);
SELECT * FROM posts WHERE tags @> ARRAY['database', 'sql'];
```

### BRIN (PostgreSQL) — Block Range INdex

Tiny index for naturally ordered data (timestamps in append-only tables).

```sql
CREATE INDEX idx_logs_created_brin ON logs USING BRIN (created_at);
-- 1000x smaller than B-tree for time-series; good for coarse filtering
```

## Clustered vs. Non-Clustered

| Type | Behavior | Example |
|------|----------|---------|
| Clustered | Table data stored in index order | SQL Server clustered PK; InnoDB PK |
| Non-clustered | Separate structure pointing to rows | SQL Server non-clustered; PostgreSQL all indexes |

In PostgreSQL, the heap is unordered; only index order is defined. In InnoDB, the primary key **is** the table storage order.

## Monitoring and Maintenance

```sql
-- PostgreSQL: find unused indexes
SELECT schemaname, relname, indexrelname, idx_scan
FROM pg_stat_user_indexes
WHERE idx_scan = 0 AND indexrelname NOT LIKE '%_pkey'
ORDER BY pg_relation_size(indexrelid) DESC;

-- PostgreSQL: index size
SELECT indexrelname, pg_size_pretty(pg_relation_size(indexrelid))
FROM pg_stat_user_indexes
WHERE relname = 'orders';
```

### Production Checklist

1. **EXPLAIN before and after** — confirm the planner uses your index.
2. **Avoid over-indexing** — audit unused indexes quarterly.
3. **Match indexes to real queries** — not hypothetical ones.
4. **Consider partial indexes** for skewed data distributions.
5. **Monitor bloat** — reindex during maintenance windows.
6. **Statistics matter** — run `ANALYZE` after bulk loads; stale stats cause bad plans.

## Common Mistakes

| Mistake | Fix |
|---------|-----|
| Index every column | Index query predicates and join keys only |
| Wrong column order in composite | Equality first, range last |
| Function in WHERE without index | `CREATE INDEX ON users(LOWER(email))` |
| Implicit type cast prevents index | `WHERE id = '42'` when id is integer |
| OR conditions | Often can't use single index; consider UNION |
| `SELECT *` prevents covering | Select only needed columns |

## Edge Cases

- **Low cardinality + high concurrency:** Bitmap index scans (PostgreSQL) combine multiple weak indexes — can be slower than one good composite.
- **Hot rows:** Indexing a frequently updated column (e.g., `view_count`) creates write contention on index pages.
- **UUID v4 as PK:** Random insertion causes B-tree page splits. Consider UUID v7 (time-ordered) or `SERIAL` for insert-heavy tables.

## Summary

Indexes are the primary lever for read performance. B-trees handle the vast majority of workloads — equality, range, and sort. Hash indexes serve exact-match lookups only. Composite indexes demand careful column ordering following the left-prefix rule. Covering indexes eliminate heap access for read-heavy queries. Measure with `EXPLAIN`, index deliberately, and prune unused indexes to keep writes fast.
