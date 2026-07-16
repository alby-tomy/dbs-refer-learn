---
title: "MySQL Performance Tuning"
description: "Query optimization, InnoDB tuning, connection pooling, and monitoring for production MySQL."
difficulty: advanced
tags: ["mysql", "performance"]
order: 7
---

# MySQL Performance Tuning

MySQL performance depends on query design, indexing, InnoDB configuration, schema choices, and infrastructure. This guide covers systematic tuning for production workloads.

## Tuning Methodology

1. **Measure** — identify slow queries and resource bottlenecks
2. **Analyze** — EXPLAIN plans, `performance_schema`, `sys` schema
3. **Fix** — queries, indexes, schema, configuration
4. **Validate** — load test, compare before/after metrics
5. **Monitor** — continuous alerting on regressions

## Slow Query Identification

### slow_query_log

```ini
# my.cnf
slow_query_log = ON
slow_query_log_file = /var/log/mysql/slow.log
long_query_time = 1
log_queries_not_using_indexes = ON
```

```sql
-- Enable at runtime
SET GLOBAL slow_query_log = ON;
SET GLOBAL long_query_time = 0.5;
```

### performance_schema

```sql
-- Enable (usually on by default in MySQL 8.0)
UPDATE performance_schema.setup_instruments
SET ENABLED = 'YES', TIMED = 'YES'
WHERE NAME LIKE 'statement/%';

-- Top queries by total latency
SELECT
    DIGEST_TEXT,
    COUNT_STAR AS exec_count,
    ROUND(AVG_TIMER_WAIT / 1e12, 3) AS avg_sec,
    ROUND(SUM_TIMER_WAIT / 1e12, 3) AS total_sec,
    SUM_ROWS_EXAMINED AS rows_examined
FROM performance_schema.events_statements_summary_by_digest
ORDER BY SUM_TIMER_WAIT DESC
LIMIT 20;
```

### sys Schema

```sql
-- Statements with full table scans
SELECT * FROM sys.statements_with_full_table_scans LIMIT 10;

-- Unused indexes
SELECT * FROM sys.schema_unused_indexes
WHERE object_schema = 'app_production';

-- Tables with redundant indexes
SELECT * FROM sys.schema_redundant_indexes;
```

## Query Optimization

### Index Fixes

```sql
-- Before: type=ALL, rows=5000000
EXPLAIN SELECT * FROM orders WHERE customer_id = 42 AND status = 'pending';

-- After
CREATE INDEX idx_orders_cust_status ON orders (customer_id, status);
```

### Rewrite Expensive Queries

```sql
-- Correlated subquery → JOIN
-- Slow
SELECT c.name, (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id)
FROM customers c;

-- Fast
SELECT c.name, COALESCE(o.cnt, 0)
FROM customers c
LEFT JOIN (SELECT customer_id, COUNT(*) AS cnt FROM orders GROUP BY customer_id) o
    ON o.customer_id = c.id;
```

### Pagination

```sql
-- Slow on page 10000
SELECT * FROM orders ORDER BY id LIMIT 50 OFFSET 500000;

-- Fast: keyset pagination
SELECT * FROM orders WHERE id > 500000 ORDER BY id LIMIT 50;
```

### Batch Operations

```sql
-- Multi-row insert
INSERT INTO events (type, data) VALUES
    ('click', '{"page":"home"}'),
    ('view', '{"page":"pricing"}');

-- Avoid N+1 queries in application code
-- Bad: 1 query + N queries for each parent row
-- Good: JOIN or IN clause with all IDs
SELECT o.*, oi.*
FROM orders o
JOIN order_items oi ON oi.order_id = o.id
WHERE o.id IN (1, 2, 3, 4, 5);
```

## InnoDB Buffer Pool

The single most important tuning parameter:

```ini
innodb_buffer_pool_size = 24G        # 50-70% of RAM on dedicated server
innodb_buffer_pool_instances = 8     # 1 per GB, max ~64
innodb_buffer_pool_dump_at_shutdown = ON
innodb_buffer_pool_load_at_startup = ON
```

```sql
-- Buffer pool hit ratio (target > 99%)
SELECT
    (1 - (SELECT VARIABLE_VALUE FROM performance_schema.global_status
          WHERE VARIABLE_NAME = 'Innodb_buffer_pool_reads') /
         (SELECT VARIABLE_VALUE FROM performance_schema.global_status
          WHERE VARIABLE_NAME = 'Innodb_buffer_pool_read_requests')
    ) * 100 AS hit_ratio;
```

## InnoDB I/O Tuning

```ini
innodb_log_file_size = 2G
innodb_log_files_in_group = 2
innodb_flush_log_at_trx_commit = 1
innodb_flush_method = O_DIRECT        # Linux: bypass OS cache
innodb_io_capacity = 2000             # SSD: 2000-5000
innodb_io_capacity_max = 4000
innodb_read_io_threads = 8
innodb_write_io_threads = 8
innodb_page_cleaners = 4
```

**SSD vs HDD:** Set `innodb_io_capacity` based on storage. Default 200 is HDD-era. SSDs need 2000+.

## Connection Management

MySQL traditionally uses one thread per connection:

```ini
max_connections = 300
thread_cache_size = 50
```

**Always use connection pooling:**

| Tool | Notes |
|------|-------|
| ProxySQL | Advanced routing, query caching, failover |
| MySQL Router | InnoDB Cluster integration |
| HikariCP / pgBouncer equivalent | Application-side pooling |
| RDS Proxy | AWS managed pooling |

```sql
-- Monitor connections
SHOW STATUS LIKE 'Threads_connected';
SHOW STATUS LIKE 'Max_used_connections';

SELECT * FROM sys.session
WHERE command != 'Sleep'
ORDER BY time DESC;
```

**Production tip:** `max_connections × per-thread memory` can exceed available RAM. Size connections conservatively; pool at application layer.

## Table and Schema Optimization

### Choose Appropriate Types

```sql
-- Bad: oversized types
status VARCHAR(255)    -- when values are 'active'/'inactive'
id VARCHAR(36)         -- UUID as string (36 bytes vs 16 binary)

-- Good
status VARCHAR(20)
id BINARY(16)          -- UUID_TO_BIN(uuid, swap_flag=true)
created_at TIMESTAMP   -- 4 bytes vs DATETIME 8 bytes
```

### Normalization vs Denormalization

Normalize for writes; denormalize measured read bottlenecks:

```sql
-- Cached aggregate column
ALTER TABLE customers ADD COLUMN order_count INT UNSIGNED DEFAULT 0;

-- Maintain with trigger
CREATE TRIGGER trg_order_count_insert
AFTER INSERT ON orders
FOR EACH ROW
UPDATE customers SET order_count = order_count + 1
WHERE id = NEW.customer_id;
```

## Caching Strategies

| Layer | Tool | When |
|-------|------|------|
| Query cache | Removed in MySQL 8.0 | N/A |
| Application cache | Redis/Memcached | Hot keys, session data |
| InnoDB buffer pool | Automatic | All data/index pages |
| Materialized views | Manual tables + refresh | Expensive aggregations |

## Temporary Tables and Sorts

```sql
-- Monitor temp table creation
SHOW STATUS LIKE 'Created_tmp%';
-- Created_tmp_disk_tables high → increase tmp_table_size / max_heap_table_size
```

```ini
tmp_table_size = 64M
max_heap_table_size = 64M
sort_buffer_size = 4M
join_buffer_size = 4M
read_rnd_buffer_size = 2M
```

**Warning:** `sort_buffer_size` and `join_buffer_size` are per-connection, per-operation. Large values × many connections = memory exhaustion.

## Table Maintenance

```sql
-- Update statistics
ANALYZE TABLE orders;

-- Reclaim space and defragment (locks table)
OPTIMIZE TABLE orders;

-- Check table integrity
CHECK TABLE orders;
```

For large tables in production, use `pt-online-schema-change` instead of native `ALTER TABLE` for index additions and column changes.

## Monitoring Dashboard Metrics

| Metric | Target | Alert |
|--------|--------|-------|
| Buffer pool hit ratio | > 99% | < 95% |
| Replication lag | < 1s | > 30s |
| Slow queries/min | Near 0 | Trending up |
| Connections used | < 70% max | > 85% |
| InnoDB rows read/second | Stable | 10× spike |
| Disk I/O utilization | < 70% | > 90% |

```sql
-- Current load
SHOW GLOBAL STATUS LIKE 'Questions';
SHOW GLOBAL STATUS LIKE 'Innodb_rows_read';
SHOW GLOBAL STATUS LIKE 'Innodb_rows_inserted';
```

## Common Production Mistakes

1. **No indexes on foreign keys** — JOINs and cascades scan full tables
2. **`SELECT *`** — wastes buffer pool and network bandwidth
3. **Missing `WHERE` on `UPDATE`/`DELETE`** — locks entire table
4. **Oversized `max_connections`** without pooling
5. **Not monitoring replication lag** — stale reads in production
6. **Running `OPTIMIZE TABLE` on large InnoDB tables during peak hours**
7. **Using MyISAM** for transactional data

## Edge Cases

- **Statistics staleness:** After bulk load, run `ANALYZE TABLE` — bad stats cause wrong plans
- **Invisible columns:** MySQL 8.0 `INVISIBLE` columns are excluded from `SELECT *` but still stored
- **Adaptive hash index:** InnoDB builds in-memory hash for hot pages — usually leave enabled

Performance tuning is continuous. Establish baselines, change one variable at a time, and validate under realistic load before deploying to production.
