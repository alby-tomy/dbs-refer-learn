---
title: "MySQL Partitioning"
description: "Table partitioning strategies, management, and query optimization for large MySQL datasets."
difficulty: advanced
tags: ["mysql", "partitioning"]
order: 8
---

# MySQL Partitioning

Partitioning divides a table into smaller, manageable pieces while presenting a single logical table to applications. It improves query performance through partition pruning, simplifies data lifecycle management, and can parallelize operations.

## When to Partition

| Good Use Cases | Poor Use Cases |
|----------------|----------------|
| Time-series data (logs, events, metrics) | Small tables (< 10M rows) |
| Archiving old data by dropping partitions | Tables without partition key in queries |
| Very large tables where indexes aren't enough | High-cardinality random access patterns |
| Compliance data retention (drop old months) | Tables with many foreign keys |

**Rule of thumb:** Partition when you have a clear access pattern aligned with the partition key, typically time-based range queries.

## Partition Types

```sql
-- RANGE: contiguous ranges (dates, IDs)
-- LIST: discrete values (regions, categories)
-- HASH: even distribution via hash function
-- KEY: MySQL's internal hash (similar to HASH)
-- LINEAR HASH/KEY: incremental hash for easier splits
```

## RANGE Partitioning (Most Common)

```sql
CREATE TABLE events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id BIGINT UNSIGNED NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    payload JSON,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id, created_at)  -- partition key must be part of PK/UK
) ENGINE=InnoDB
PARTITION BY RANGE (UNIX_TIMESTAMP(created_at)) (
    PARTITION p202401 VALUES LESS THAN (UNIX_TIMESTAMP('2024-02-01')),
    PARTITION p202402 VALUES LESS THAN (UNIX_TIMESTAMP('2024-03-01')),
    PARTITION p202403 VALUES LESS THAN (UNIX_TIMESTAMP('2024-04-01')),
    PARTITION p_future VALUES LESS THAN MAXVALUE
);
```

**Critical:** All unique keys (including PRIMARY KEY) must include the partition key columns.

### Partition Pruning

```sql
-- Scans only p202402 partition
EXPLAIN SELECT * FROM events
WHERE created_at >= '2024-02-01' AND created_at < '2024-03-01';

-- Scans ALL partitions (no pruning)
EXPLAIN SELECT * FROM events WHERE user_id = 42;
```

```sql
-- Verify pruning in EXPLAIN
EXPLAIN SELECT * FROM events WHERE created_at >= '2024-02-15'\G
-- partitions: p202402,p_future
```

**Production tip:** Always include the partition key in `WHERE` clauses. Queries without it scan every partition — worse than an unpartitioned table.

## LIST Partitioning

```sql
CREATE TABLE sales (
    id INT NOT NULL,
    region ENUM('north', 'south', 'east', 'west') NOT NULL,
    amount DECIMAL(10,2),
    sold_at DATE NOT NULL,
    PRIMARY KEY (id, region)
) ENGINE=InnoDB
PARTITION BY LIST COLUMNS(region) (
    PARTITION p_north VALUES IN ('north'),
    PARTITION p_south VALUES IN ('south'),
    PARTITION p_east VALUES IN ('east'),
    PARTITION p_west VALUES IN ('west')
);

SELECT * FROM sales WHERE region = 'north';  -- prunes to p_north
```

## HASH Partitioning

```sql
CREATE TABLE sessions (
    session_id VARCHAR(64) NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    data JSON,
    PRIMARY KEY (session_id)
) ENGINE=InnoDB
PARTITION BY HASH(user_id)
PARTITIONS 8;

-- Distributes rows across 8 partitions by hash(user_id)
SELECT * FROM sessions WHERE user_id = 42;  -- prunes to one partition
```

HASH provides even distribution but doesn't support range queries across partitions. Use for sharding-like access patterns where queries always filter on the hash key.

## Managing Partitions

### Add New Partitions

```sql
-- RANGE: split MAXVALUE partition
ALTER TABLE events REORGANIZE PARTITION p_future INTO (
    PARTITION p202404 VALUES LESS THAN (UNIX_TIMESTAMP('2024-05-01')),
    PARTITION p_future VALUES LESS THAN MAXVALUE
);

-- Add partition (LIST)
ALTER TABLE sales ADD PARTITION (
    PARTITION p_central VALUES IN ('central')
);
```

### Drop Old Partitions (Fast Data Removal)

```sql
-- Instant removal — no row-by-row DELETE
ALTER TABLE events DROP PARTITION p202401;
-- Much faster than: DELETE FROM events WHERE created_at < '2024-02-01'
```

**Production tip:** Automate partition management with scheduled events or external cron jobs. Always maintain a `MAXVALUE` catch-all for RANGE partitions.

```sql
-- Automated monthly partition creation (event scheduler)
CREATE EVENT create_monthly_partition
ON SCHEDULE EVERY 1 MONTH
STARTS '2024-05-01 00:00:00'
DO
BEGIN
    SET @sql = CONCAT(
        'ALTER TABLE events REORGANIZE PARTITION p_future INTO (',
        'PARTITION p', DATE_FORMAT(DATE_ADD(NOW(), INTERVAL 1 MONTH), '%Y%m'),
        ' VALUES LESS THAN (UNIX_TIMESTAMP(''',
        DATE_FORMAT(DATE_ADD(NOW(), INTERVAL 2 MONTH), '%Y-%m-01'), ''')),',
        'PARTITION p_future VALUES LESS THAN MAXVALUE)'
    );
    PREPARE stmt FROM @sql;
    EXECUTE stmt;
    DEALLOCATE PREPARE stmt;
END;
```

### Exchange Partitions

Swap a partition with a standalone table — useful for ETL and archiving:

```sql
-- Prepare archive table (same structure, no partitioning)
CREATE TABLE events_archive LIKE events;
ALTER TABLE events_archive REMOVE PARTITIONING;

-- Swap partition data to archive table (near-instant)
ALTER TABLE events EXCHANGE PARTITION p202401 WITH TABLE events_archive;

-- events_archive now has January data; p202401 is empty
-- Drop or move archive table
ALTER TABLE events DROP PARTITION p202401;
```

## Subpartitioning

Combine partitioning strategies:

```sql
CREATE TABLE metrics (
    id BIGINT NOT NULL AUTO_INCREMENT,
    server_id INT NOT NULL,
    metric_name VARCHAR(100) NOT NULL,
    value DOUBLE,
    recorded_at TIMESTAMP NOT NULL,
    PRIMARY KEY (id, recorded_at, server_id)
) ENGINE=InnoDB
PARTITION BY RANGE (UNIX_TIMESTAMP(recorded_at))
SUBPARTITION BY HASH(server_id)
SUBPARTITIONS 4 (
    PARTITION p202401 VALUES LESS THAN (UNIX_TIMESTAMP('2024-02-01')),
    PARTITION p202402 VALUES LESS THAN (UNIX_TIMESTAMP('2024-03-01')),
    PARTITION p_future VALUES LESS THAN MAXVALUE
);
```

Each range partition is further divided into 4 hash subpartitions.

## Partitioning vs Sharding

| Aspect | Partitioning | Sharding |
|--------|-------------|----------|
| Scope | Single server | Multiple servers |
| Transparency | Application sees one table | Application routes to shards |
| Cross-partition queries | Supported (but slow) | Cross-shard joins are hard |
| Scaling | Vertical (bigger server) | Horizontal (more servers) |
| Management | `ALTER TABLE` DDL | Application/infrastructure logic |

Partition first on a single server; shard when you exceed single-server capacity.

## Indexing with Partitions

Each partition has its own local indexes. Global indexes don't exist in MySQL.

```sql
-- Index created on all partitions automatically
CREATE INDEX idx_events_user ON events (user_id, created_at);

-- Local index only helps if partition pruning reduces partitions scanned
EXPLAIN SELECT * FROM events
WHERE created_at >= '2024-02-01' AND user_id = 42;
```

**Edge case:** Secondary indexes without the partition key in the query may scan all partitions even with an index — the index is per-partition.

## Partition Maintenance Queries

```sql
-- List partitions and sizes
SELECT
    partition_name,
    partition_method,
    partition_expression,
    table_rows,
    ROUND(data_length / 1024 / 1024, 2) AS data_mb
FROM information_schema.partitions
WHERE table_schema = 'app_production'
  AND table_name = 'events'
  AND partition_name IS NOT NULL
ORDER BY partition_ordinal_position;

-- Check partition pruning
EXPLAIN PARTITIONS
SELECT * FROM events WHERE created_at BETWEEN '2024-02-01' AND '2024-02-28';
```

## Converting Existing Tables

```sql
-- Partition existing table (locks table, rewrites data)
ALTER TABLE events
PARTITION BY RANGE (UNIX_TIMESTAMP(created_at)) (
    PARTITION p202401 VALUES LESS THAN (UNIX_TIMESTAMP('2024-02-01')),
    PARTITION p202402 VALUES LESS THAN (UNIX_TIMESTAMP('2024-03-01')),
    PARTITION p_future VALUES LESS THAN MAXVALUE
);
```

For large tables, use `pt-online-schema-change` or create a new partitioned table and migrate data:

```sql
-- Migration pattern
CREATE TABLE events_new (...) PARTITION BY RANGE ...;
INSERT INTO events_new SELECT * FROM events;
RENAME TABLE events TO events_old, events_new TO events;
DROP TABLE events_old;
```

## Limitations

1. **Foreign keys:** Partitioned tables cannot reference or be referenced by foreign keys (MySQL 8.0 still has this limitation for most partition types)
2. **Primary key must include partition key** — affects schema design
3. **Maximum 8192 partitions** per table (including subpartitions)
4. **Full table lock** on some `ALTER TABLE` partition operations
5. **Triggers:** Work fine but be aware of which partition receives inserted rows
6. **Unique constraints** must include all partition key columns

```sql
-- This FAILS: unique on id alone when partitioned by created_at
-- PRIMARY KEY (id) -- Error!

-- This WORKS:
-- PRIMARY KEY (id, created_at)
```

## Performance Tips

1. **Align queries with partition key** — every production query should enable pruning
2. **Don't over-partition** — hundreds of partitions add metadata overhead; monthly is typical for time-series
3. **Use `MAXVALUE` catch-all** — prevents insert failures when you forget to add partitions
4. **Monitor partition sizes** — uneven distribution means bad hash key choice
5. **Drop, don't delete** — `DROP PARTITION` is O(1) metadata operation vs O(n) row deletion
6. **Combine with archiving** — `EXCHANGE PARTITION` + cold storage for compliance

## Edge Cases

- **NULL in RANGE:** NULL values go to the lowest partition (or error with strict mode) — use `MAXVALUE` partition or disallow NULL on partition key
- **TIMESTAMP partition key:** Use `UNIX_TIMESTAMP()` in partition expression for reliable boundaries
- **Query cache:** Removed in 8.0 — not a concern
- **Partition-wise joins:** MySQL can join two similarly partitioned tables partition-by-partition — rare optimization, requires identical partitioning

```sql
-- Verify partition-wise join (EXPLAIN should show partitioned join)
SELECT e.*, s.server_name
FROM events e
JOIN servers s ON e.server_id = s.id
WHERE e.created_at >= '2024-02-01';
```

Partitioning is a powerful lifecycle and performance tool for large, time-oriented datasets. Design the partition key into your schema from the start — retrofitting is painful on large tables.
