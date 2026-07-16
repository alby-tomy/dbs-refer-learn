---
title: "PostgreSQL Performance Tuning"
description: "Query optimization, vacuum management, and connection pooling for production workloads."
difficulty: advanced
tags: ["postgresql", "performance"]
order: 7
---

# PostgreSQL Performance Tuning

Performance tuning in PostgreSQL spans query design, index strategy, server configuration, vacuum management, and connection architecture. This guide focuses on production-proven techniques.

## Performance Tuning Workflow

1. **Identify** slow queries (`pg_stat_statements`, logs)
2. **Explain** execution plans (`EXPLAIN ANALYZE`)
3. **Fix** queries, indexes, or schema
4. **Configure** server parameters if I/O or memory bound
5. **Verify** improvement under load; monitor regressions

## pg_stat_statements

The essential extension for query analysis:

```sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

-- Top queries by total time
SELECT
    calls,
    round(total_exec_time::numeric, 2) AS total_ms,
    round(mean_exec_time::numeric, 2) AS mean_ms,
    round((100 * total_exec_time / SUM(total_exec_time) OVER ())::numeric, 2) AS pct,
    rows,
    LEFT(query, 120) AS query
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 20;

-- Reset stats after deployment
SELECT pg_stat_statements_reset();
```

**Production tip:** Enable in `shared_preload_libraries`:

```ini
shared_preload_libraries = 'pg_stat_statements'
pg_stat_statements.track = all
pg_stat_statements.max = 10000
```

## Query Tuning Techniques

### 1. Index the Right Columns

```sql
-- Before: Seq Scan on 10M rows
EXPLAIN ANALYZE
SELECT * FROM orders WHERE customer_id = 12345 AND status = 'pending';

-- After: composite index matching filter
CREATE INDEX idx_orders_cust_status ON orders (customer_id, status)
WHERE status = 'pending';  -- partial index if most rows aren't pending
```

### 2. Rewrite Correlated Subqueries

```sql
-- Slow: runs subquery per row
SELECT c.name,
    (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS cnt
FROM customers c;

-- Fast: single aggregation
SELECT c.name, COALESCE(o.cnt, 0)
FROM customers c
LEFT JOIN (
    SELECT customer_id, COUNT(*) AS cnt
    FROM orders GROUP BY customer_id
) o ON o.customer_id = c.id;
```

### 3. Batch Operations

```sql
-- Slow: N individual inserts
-- Fast: COPY or multi-row INSERT
INSERT INTO events (type, payload) VALUES
    ('click', '{"page": "/home"}'),
    ('view', '{"page": "/pricing"}'),
    ('click', '{"page": "/signup"}');

-- Fastest bulk load
COPY events (type, payload) FROM '/tmp/events.csv' WITH (FORMAT csv);
```

### 4. Avoid Functions on Indexed Columns

```sql
-- Index cannot be used
SELECT * FROM orders WHERE DATE(ordered_at) = '2024-06-01';

-- Index-friendly range query
SELECT * FROM orders
WHERE ordered_at >= '2024-06-01' AND ordered_at < '2024-06-02';
```

## Memory Configuration

```ini
# postgresql.conf — starting points for 32 GB RAM dedicated server

shared_buffers = 8GB              # 25% of RAM
effective_cache_size = 24GB       # 75% of RAM (planner hint)
work_mem = 32MB                   # per sort/hash operation
maintenance_work_mem = 1GB        # VACUUM, CREATE INDEX
wal_buffers = 64MB
random_page_cost = 1.1            # SSD storage (default 4.0 is HDD-era)
effective_io_concurrency = 200    # SSD parallelism
```

**Critical:** `work_mem` is per operation per query per connection. `work_mem = 64MB` × 100 connections × 3 sort operations = 19.2 GB. Size conservatively.

```sql
-- Per-session override for heavy analytics
SET work_mem = '256MB';
SELECT ... complex aggregation ...;
RESET work_mem;
```

## Vacuum and Autovacuum

PostgreSQL MVCC leaves dead tuples that must be vacuumed. Bloat degrades performance and can cause transaction ID wraparound.

```sql
-- Table bloat estimate
SELECT
    schemaname, relname,
    n_live_tup, n_dead_tup,
    round(100.0 * n_dead_tup / NULLIF(n_live_tup + n_dead_tup, 0), 2) AS dead_pct,
    last_vacuum, last_autovacuum
FROM pg_stat_user_tables
ORDER BY n_dead_tup DESC
LIMIT 20;
```

### Autovacuum Tuning for Large Tables

```sql
-- Aggressive autovacuum for high-churn table
ALTER TABLE orders SET (
    autovacuum_vacuum_scale_factor = 0.02,    -- vacuum at 2% dead tuples (default 20%)
    autovacuum_analyze_scale_factor = 0.01,
    autovacuum_vacuum_cost_delay = 2         -- faster vacuum (default 2ms, was 20ms pre-PG 12)
);
```

```ini
# Global autovacuum settings
autovacuum_max_workers = 4
autovacuum_naptime = 30s
autovacuum_vacuum_cost_limit = 2000
```

**Production tip:** Long-running transactions block vacuum from reclaiming dead tuples. Monitor `pg_stat_activity.xact_start` and set `idle_in_transaction_session_timeout`.

### Manual Vacuum

```sql
VACUUM (VERBOSE, ANALYZE) orders;
VACUUM FULL orders;  -- rewrites table, exclusive lock — avoid in production
```

## Connection Pooling

PostgreSQL connections are expensive (~5–10 MB each). Use **PgBouncer** between applications and PostgreSQL.

| Pool Mode | Behavior | Use Case |
|-----------|----------|----------|
| Session | Connection held for entire client session | Prepared statements, temp tables, advisory locks |
| Transaction | Connection returned after each transaction | Most web applications |
| Statement | Connection returned after each statement | Simple read-only; breaks multi-statement transactions |

```ini
# pgbouncer.ini
[databases]
app = host=127.0.0.1 port=5432 dbname=app_production

[pgbouncer]
pool_mode = transaction
max_client_conn = 1000
default_pool_size = 25
reserve_pool_size = 5
server_reset_query = DISCARD ALL
```

**Edge case:** Transaction pooling breaks `SET` commands, prepared statements, and `LISTEN/NOTIFY`. Use session pooling for those workloads or reset state per transaction.

## Parallel Query

PostgreSQL can parallelize scans, joins, and aggregates:

```sql
SET max_parallel_workers_per_gather = 4;
SET parallel_tuple_cost = 0.01;
SET parallel_setup_cost = 100;

EXPLAIN ANALYZE
SELECT customer_id, SUM(amount)
FROM orders
GROUP BY customer_id;
-- Look for Gather, Parallel Seq Scan nodes
```

```ini
max_parallel_workers_per_gather = 4
max_parallel_workers = 8
max_worker_processes = 8
min_parallel_table_scan_size = 8MB
```

Parallel query helps large scans; it adds overhead for small tables. The planner decides automatically.

## I/O and Checkpoint Tuning

```ini
checkpoint_completion_target = 0.9
max_wal_size = 4GB
min_wal_size = 1GB
```

Larger `max_wal_size` spreads checkpoint I/O over time, reducing write spikes.

## Table Partitioning for Scale

```sql
CREATE TABLE events (
    id BIGSERIAL,
    created_at TIMESTAMPTZ NOT NULL,
    event_type TEXT,
    payload JSONB
) PARTITION BY RANGE (created_at);

CREATE TABLE events_2024_01 PARTITION OF events
    FOR VALUES FROM ('2024-01-01') TO ('2024-02-01');

CREATE TABLE events_2024_02 PARTITION OF events
    FOR VALUES FROM ('2024-02-01') TO ('2024-03-01');

-- Queries with created_at filter prune irrelevant partitions
EXPLAIN SELECT * FROM events WHERE created_at >= '2024-01-15' AND created_at < '2024-01-20';
```

## Caching Layers

| Layer | Tool | When |
|-------|------|------|
| Application | Redis/Memcached | Hot keys, session data, computed results |
| PostgreSQL shared buffers | Automatic | Frequently accessed pages |
| OS page cache | Automatic | Remaining data files |
| Materialized views | PostgreSQL | Expensive aggregations |

Don't cache prematurely. Fix slow queries first; add Redis when you've measured repeated expensive reads.

## Monitoring Checklist

```sql
-- Cache hit ratio (target > 99% for OLTP)
SELECT
    sum(heap_blks_hit) / nullif(sum(heap_blks_hit) + sum(heap_blks_read), 0) AS cache_hit_ratio
FROM pg_statio_user_tables;

-- Index hit ratio
SELECT
    sum(idx_blks_hit) / nullif(sum(idx_blks_hit) + sum(idx_blks_read), 0) AS index_hit_ratio
FROM pg_statio_user_indexes;

-- Lock contention
SELECT * FROM pg_stat_database WHERE datname = current_database();
-- Look at deadlocks, conflicts counters
```

## Common Production Mistakes

1. **`max_connections` too high** without pooling — memory exhaustion
2. **Missing `ANALYZE` after bulk load** — stale statistics cause bad plans
3. **Ignoring bloat** — tables 3× larger than necessary
4. **Over-indexing** — every index slows writes
5. **Running analytics on primary** — use replicas or materialized views

## Edge Cases

- **Prepared statement plan caching:** Plans can become stale after data distribution changes. Use `DEALLOCATE ALL` or connection pooler `server_reset_query`.
- **JIT compilation:** Enabled by default for expensive queries (PG 11+). Disable for OLTP if overhead exceeds benefit: `SET jit = off;`
- **Temp file spills:** Sorts/hashes exceeding `work_mem` write to disk. Check `EXPLAIN` for `Sort Method: external merge`.

Performance tuning is iterative. Instrument first, change one variable at a time, and measure under realistic load.
