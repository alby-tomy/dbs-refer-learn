---
title: "MySQL Storage Engines"
description: "InnoDB vs MyISAM and other storage engines — choose the right engine for your workload."
difficulty: intermediate
tags: ["mysql", "storage-engines"]
order: 5
---

# MySQL Storage Engines

MySQL's pluggable storage engine architecture lets you choose how data is stored and accessed. In modern MySQL (5.5+), **InnoDB is the default and correct choice** for nearly all use cases.

## Available Engines

```sql
SHOW ENGINES;
```

| Engine | Default | Transactions | Row Locking | Crash Recovery | Use Case |
|--------|---------|-------------|-------------|----------------|----------|
| InnoDB | Yes | Yes | Yes | Yes | General purpose, OLTP |
| MyISAM | No | No | Table lock | No | Legacy read-heavy, full-text (pre-5.6) |
| MEMORY | No | No | Table lock | N/A | Temporary caches, sessions |
| CSV | No | No | Table lock | No | Data exchange |
| ARCHIVE | No | No | Row lock | No | Compressed archival |
| BLACKHOLE | No | No | N/A | N/A | Replication filtering |

## InnoDB (Production Default)

InnoDB is a transactional storage engine with MVCC, row-level locking, foreign keys, and crash recovery.

### Key Features

```sql
CREATE TABLE orders (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    customer_id BIGINT UNSIGNED NOT NULL,
    total DECIMAL(12,2) NOT NULL,
    status VARCHAR(50) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_customer (customer_id),
    FOREIGN KEY (customer_id) REFERENCES customers(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

| Feature | Details |
|---------|---------|
| Clustered index | Data stored in primary key order |
| Buffer pool | Caches data and index pages in memory |
| Redo log | Crash recovery for committed transactions |
| Undo log | Rollback and MVCC consistent reads |
| Doublewrite buffer | Protects against partial page writes |
| Foreign keys | Referential integrity enforcement |
| Online DDL | Many schema changes without full table lock |

### InnoDB Architecture

```
┌─────────────────────────────────────────┐
│              Buffer Pool                 │
│  (data pages, index pages, adaptive hash)│
├─────────────────────────────────────────┤
│  Change Buffer │ Log Buffer │ Lock System │
├─────────────────────────────────────────┤
│  Redo Log Files  │  Undo Tablespaces      │
├─────────────────────────────────────────┤
│  .ibd files (tablespaces) / ibdata1     │
└─────────────────────────────────────────┘
```

```sql
-- Monitor buffer pool
SHOW STATUS LIKE 'Innodb_buffer_pool%';

-- Hit ratio (target > 99%)
SELECT
    (1 - (Innodb_buffer_pool_reads / Innodb_buffer_pool_read_requests)) * 100
    AS hit_ratio_pct
FROM (
    SELECT
        VARIABLE_VALUE AS Innodb_buffer_pool_reads
    FROM performance_schema.global_status
    WHERE VARIABLE_NAME = 'Innodb_buffer_pool_reads'
) reads,
(
    SELECT VARIABLE_VALUE AS Innodb_buffer_pool_read_requests
    FROM performance_schema.global_status
    WHERE VARIABLE_NAME = 'Innodb_buffer_pool_read_requests'
) requests;
```

### Tablespaces

```sql
-- Per-table tablespace (default since 5.6.6)
CREATE TABLE t1 (id INT PRIMARY KEY) ENGINE=InnoDB;
-- Creates t1.ibd

-- File-per-table (recommended)
SHOW VARIABLES LIKE 'innodb_file_per_table';  -- ON

-- General tablespace (multiple tables in one file)
CREATE TABLESPACE ts1 ADD DATAFILE 'ts1.ibd' ENGINE=InnoDB;
CREATE TABLE t2 (id INT) TABLESPACE ts1 ENGINE=InnoDB;
```

**Production tip:** Keep `innodb_file_per_table = ON` for easier backup, restore, and space reclamation with `OPTIMIZE TABLE`.

## MyISAM (Legacy — Avoid for New Projects)

MyISAM was the original default engine. It lacks transactions, crash safety, and foreign keys.

### MyISAM Characteristics

| Feature | MyISAM | InnoDB |
|---------|--------|--------|
| Transactions | No | Yes |
| Locking | Table-level | Row-level |
| Crash recovery | Repair needed (`REPAIR TABLE`) | Automatic |
| Foreign keys | No | Yes |
| Full-text search | Native (older) | Native (5.6+) |
| Storage | 3 files (.frm, .MYD, .MYI) | .ibd + data dictionary |
| Concurrent writes | One writer at a time | Multiple writers |
| Count(*) speed | Instant (stores row count) | Must scan or estimate |

```sql
-- Legacy MyISAM table
CREATE TABLE legacy_logs (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    message TEXT,
    created_at DATETIME,
    FULLTEXT INDEX ft_message (message)
) ENGINE=MyISAM;
```

### When MyISAM Was Used (Historical)

- Read-heavy tables with rare writes
- Full-text search before InnoDB supported it (MySQL 5.6+)
- Simple logging where crash data loss was acceptable
- `COUNT(*)` performance on huge tables

### Why to Migrate Away

```sql
-- Check for MyISAM tables
SELECT table_schema, table_name, engine
FROM information_schema.tables
WHERE engine = 'MyISAM'
  AND table_schema NOT IN ('mysql', 'information_schema', 'performance_schema', 'sys');

-- Convert to InnoDB (test in staging first — can be slow on large tables)
ALTER TABLE legacy_logs ENGINE=InnoDB;
```

**Risks of migration:**
- Table size may increase (InnoDB has more overhead per row)
- `COUNT(*)` becomes slower
- Full-text index syntax differs slightly
- `ALTER TABLE` locks table during conversion

## MEMORY Engine

Stores all data in RAM. Lost on server restart.

```sql
CREATE TABLE session_cache (
    session_id VARCHAR(64) PRIMARY KEY,
    data JSON,
    expires_at TIMESTAMP
) ENGINE=MEMORY;
```

**Use cases:** Temporary lookup tables, session storage (better handled by Redis), read-only caches populated at startup.

**Limitations:**
- Fixed-length rows (VARCHAR uses max length)
- Table-level locking
- `TEXT`/`BLOB` not supported (use `VARCHAR`)
- No persistence

## ARCHIVE Engine

Compressed storage for append-only data:

```sql
CREATE TABLE access_logs_archive (
    id INT AUTO_INCREMENT,
    url VARCHAR(500),
    accessed_at TIMESTAMP
) ENGINE=ARCHIVE;
```

High compression ratio (5–10×). Only supports `INSERT` and `SELECT` — no `UPDATE` or `DELETE`. Ideal for write-once audit logs.

## BLACKHOLE Engine

Accepts writes but stores nothing. Used in replication topologies to filter changes:

```sql
CREATE TABLE filtered_events (
    id INT PRIMARY KEY,
    event_type VARCHAR(50)
) ENGINE=BLACKHOLE;
```

Writes are logged to binary log (for replication) but not persisted locally.

## Choosing the Right Engine

| Workload | Engine | Reason |
|----------|--------|--------|
| Application data | InnoDB | ACID, concurrency, crash safety |
| High-write OLTP | InnoDB | Row-level locking |
| Analytics (read replicas) | InnoDB | Consistent, supports transactions |
| Temporary computation | MEMORY or temp tables | Speed |
| Cold archival | ARCHIVE or InnoDB partition | Compression vs query flexibility |
| Legacy full-text | InnoDB (modern) | Transactions + full-text |

**Default rule:** Use InnoDB unless you have a specific, measured reason not to.

## Engine-Specific Configuration

```ini
# my.cnf — InnoDB tuning
innodb_buffer_pool_size = 16G
innodb_buffer_pool_instances = 8
innodb_log_file_size = 2G
innodb_flush_log_at_trx_commit = 1
innodb_flush_method = O_DIRECT
innodb_io_capacity = 2000
innodb_io_capacity_max = 4000
innodb_read_io_threads = 8
innodb_write_io_threads = 8
```

```sql
-- Check InnoDB status for bottlenecks
SHOW ENGINE INNODB STATUS\G
```

## Mixed Engine Risks

```sql
-- DANGEROUS: cross-engine transaction
START TRANSACTION;
UPDATE innodb_table SET balance = balance - 100 WHERE id = 1;  -- InnoDB
UPDATE myisam_table SET count = count + 1 WHERE id = 1;        -- MyISAM (auto-committed!)
COMMIT;  -- Only InnoDB changes are transactional
```

Never mix engines in related tables. Foreign keys only work within InnoDB.

## Checking and Converting Engines

```sql
-- Table engine info
SELECT table_name, engine, row_format, table_rows,
       ROUND(data_length/1024/1024, 2) AS data_mb
FROM information_schema.tables
WHERE table_schema = 'app_production';

-- Online engine change (InnoDB supports ALGORITHM=INPLACE for engine change)
ALTER TABLE legacy_table ENGINE=InnoDB, ALGORITHM=COPY;
-- ALGORITHM=INPLACE may be available depending on MySQL version
```

For large tables, use `pt-online-schema-change`:

```bash
pt-online-schema-change --alter "ENGINE=InnoDB" D=app_production,t=legacy_table --execute
```

## Edge Cases

1. **MyISAM corruption:** Power loss can corrupt tables. Recovery: `REPAIR TABLE` or restore from backup. InnoDB recovers automatically.
2. **InnoDB tablespace corruption:** Rare but serious. Restore from backup; `innodb_force_recovery` modes for emergency reads only.
3. **Row format:** Use `DYNAMIC` (default in 5.7+) for efficient `VARCHAR`/`TEXT` storage. `COMPRESSED` for read-heavy tables with redundant data.
4. **Federated engine:** Removed in MySQL 8.0. Use application-level federation or foreign data wrappers elsewhere.

```sql
-- Verify row format
SELECT table_name, row_format
FROM information_schema.tables
WHERE table_schema = 'app_production';

-- Set default row format
SET GLOBAL innodb_default_row_format = 'DYNAMIC';
```

For new development, standardize on InnoDB with `utf8mb4` and focus tuning on buffer pool, indexes, and query design rather than engine selection.
