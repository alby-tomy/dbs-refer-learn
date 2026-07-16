---
title: "MySQL Replication"
description: "Binary log replication, GTID, failover strategies, and read replica management for MySQL."
difficulty: advanced
tags: ["mysql", "replication"]
order: 6
---

# MySQL Replication

MySQL replication copies data from a primary (source) server to one or more replicas (slaves/secondaries). It enables read scaling, high availability, and zero-downtime maintenance.

## Replication Architecture

```
┌──────────────┐    Binary Log (WAL)    ┌──────────────┐
│   Primary    │ ─────────────────────▶ │   Replica 1  │
│  (read/write)│                        │  (read-only) │
└──────────────┘                        └──────────────┘
       │                                ┌──────────────┐
       └────────────────────────────────▶│   Replica 2  │
                                        │  (read-only) │
                                        └──────────────┘
```

| Component | Role |
|-----------|------|
| Binary log (binlog) | Records all data-changing events on primary |
| Replication I/O thread | Replica fetches events from primary's binlog |
| Relay log | Replica stores received events locally |
| Replication SQL thread | Replica applies events to its data |

## Binary Log Formats

```sql
SHOW VARIABLES LIKE 'binlog_format';
```

| Format | Content | Pros | Cons |
|--------|---------|------|------|
| STATEMENT | SQL statements | Small log | Non-deterministic functions break replication |
| ROW | Row-level changes | Safe, accurate | Larger log size |
| MIXED | Auto-select | Balance | Unpredictable |

**Production standard:** `ROW` format for reliable replication.

```ini
# my.cnf — primary
server-id = 1
log_bin = mysql-bin
binlog_format = ROW
binlog_row_image = FULL
expire_logs_days = 7
max_binlog_size = 1G
sync_binlog = 1
```

## Setting Up Replication

### Primary Configuration

```sql
-- Create replication user
CREATE USER 'repl'@'%' IDENTIFIED BY 'repl-secure-password';
GRANT REPLICATION SLAVE ON *.* TO 'repl'@'%';

-- Get current position (non-GTID)
SHOW MASTER STATUS;
-- File: mysql-bin.000003, Position: 1547

-- Or GTID position (preferred)
SHOW MASTER STATUS;
-- Executed_Gtid_Set: 1-1-1000-1050
```

### Replica Configuration

```ini
# my.cnf — replica
server-id = 2
relay_log = relay-bin
read_only = ON
super_read_only = ON
log_slave_updates = ON  # for chained replication
```

```sql
-- Non-GTID setup
CHANGE REPLICATION SOURCE TO
    SOURCE_HOST = 'primary-host',
    SOURCE_USER = 'repl',
    SOURCE_PASSWORD = 'repl-secure-password',
    SOURCE_LOG_FILE = 'mysql-bin.000003',
    SOURCE_LOG_POS = 1547;

START REPLICA;
```

### GTID-Based Replication (Recommended)

```ini
# Both primary and replica
gtid_mode = ON
enforce_gtid_consistency = ON
```

```sql
-- Replica setup with GTID (no file/position needed)
CHANGE REPLICATION SOURCE TO
    SOURCE_HOST = 'primary-host',
    SOURCE_USER = 'repl',
    SOURCE_PASSWORD = 'repl-secure-password',
    SOURCE_AUTO_POSITION = 1;

START REPLICA;
```

**Production tip:** GTID simplifies failover — promote a replica without calculating binlog positions. Required for InnoDB Cluster and most managed HA solutions.

## Monitoring Replication

```sql
-- Replica status
SHOW REPLICA STATUS\G

-- Key fields:
-- Replica_IO_Running: Yes
-- Replica_SQL_Running: Yes
-- Seconds_Behind_Source: 0
-- Last_Error: (should be empty)
```

```sql
-- MySQL 8.0 performance_schema
SELECT * FROM performance_schema.replication_connection_status\G
SELECT * FROM performance_schema.replication_applier_status\G

-- GTID lag
SELECT
    RECEIVED_TRANSACTION_SET,
    LAST_ERROR_NUMBER,
    LAST_ERROR_MESSAGE
FROM performance_schema.replication_connection_status;
```

### Replication Lag

`Seconds_Behind_Source` is an estimate, not exact:

- **0** does not guarantee real-time sync
- Large transactions cause lag spikes
- Monitor with heartbeat tables for accurate measurement

```sql
-- Heartbeat table on primary
CREATE TABLE heartbeat (
    id INT PRIMARY KEY,
    ts TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6)
);
INSERT INTO heartbeat (id) VALUES (1) ON DUPLICATE KEY UPDATE id = 1;

-- On replica: compare heartbeat.ts with NOW()
```

**Alert thresholds:** Warn at > 10 seconds, critical at > 60 seconds (adjust per SLA).

## Read Replicas

```sql
-- Route read queries to replica
-- Application connection pool points reads to replica host

-- Verify read-only
SELECT @@read_only;  -- 1 on replica
```

**Stale read risks:**
- Replication lag means recently written data may not appear on replicas
- Never read-your-writes from replicas without lag-aware routing
- Use primary for consistency-critical reads after writes

## Semi-Synchronous Replication

Primary waits for at least one replica to receive the event before committing:

```sql
-- Primary
INSTALL PLUGIN rpl_semi_sync_source SONAME 'semisync_source.so';
SET GLOBAL rpl_semi_sync_source_enabled = 1;
SET GLOBAL rpl_semi_sync_source_timeout = 10000;  -- fallback to async after 10s

-- Replica
INSTALL PLUGIN rpl_semi_sync_replica SONAME 'semisync_replica.so';
SET GLOBAL rpl_semi_sync_replica_enabled = 1;
```

Trade-off: higher write latency, lower risk of data loss on primary failure.

## Multi-Source Replication

A replica can replicate from multiple primaries (MySQL 5.7+):

```sql
CHANGE REPLICATION SOURCE TO ... FOR CHANNEL 'source_a';
CHANGE REPLICATION SOURCE TO ... FOR CHANNEL 'source_b';

START REPLICA FOR CHANNEL 'source_a';
START REPLICA FOR CHANNEL 'source_b';
```

Use case: merge shards into analytics replica, or consolidate microservice databases.

## Failover Strategies

### Manual Failover

```sql
-- On chosen replica
STOP REPLICA;
-- Verify all events applied
SELECT @@gtid_executed;

-- Promote: remove read_only
SET GLOBAL read_only = OFF;
SET GLOBAL super_read_only = OFF;

-- Repoint other replicas to new primary
CHANGE REPLICATION SOURCE TO SOURCE_HOST = 'new-primary' ...;
```

### Automated Failover Tools

| Tool | Type |
|------|------|
| Orchestrator | Topology management, failover |
| MHA (Master High Availability) | Automatic failover |
| InnoDB Cluster / Group Replication | Native MySQL HA |
| ProxySQL | Connection routing with health checks |
| Cloud RDS/Aurora | Managed failover |

**Split-brain prevention:** Ensure old primary is isolated (STONITH/fencing) before promoting replica.

## Replication Filters

```sql
-- Replicate only specific databases
CHANGE REPLICATION FILTER REPLICATE_DO_DB = (app_production);

-- Ignore specific tables
CHANGE REPLICATION FILTER REPLICATE_IGNORE_TABLE = (app.logs);
```

**Caution:** Filtering on primary (`binlog_do_db`) is error-prone with cross-database statements. Prefer replica-side filtering.

## Row-Based Replication Considerations

```ini
binlog_row_image = FULL  # Replicate full row (safest, largest)
# MINIMAL: only changed columns + PK (smaller, requires PK on all tables)
# NOBLOB: like FULL but excludes unchanged BLOB/TEXT
```

**Requirement:** Every replicated table needs a primary key for efficient row identification:

```sql
-- MySQL 8.0.13+: warn/error without PK
SET SESSION sql_require_primary_key = ON;
```

## Delayed Replica

Safety net against accidental `DROP TABLE` or bad migrations:

```sql
CHANGE REPLICATION SOURCE TO SOURCE_DELAY = 3600;  -- 1 hour delay
START REPLICA;
```

The delayed replica applies events 1 hour behind — time to detect and stop bad changes before they propagate.

## Binary Log Management

```sql
-- Current binlog files
SHOW BINARY LOGS;

-- Purge old logs (careful: replicas need them)
PURGE BINARY LOGS TO 'mysql-bin.000010';
PURGE BINARY LOGS BEFORE '2024-06-01 00:00:00';

-- Auto-expire
SET GLOBAL binlog_expire_logs_seconds = 604800;  -- 7 days
```

## Edge Cases

1. **Errant transactions:** Replica has GTID transactions not on primary (from former primary role). Clean with `RESET MASTER` on promoted replica or `inject empty transactions`.
2. **Circular replication:** Multi-primary setups need `log_slave_updates` and careful conflict resolution.
3. **Non-InnoDB tables:** MyISAM replication works but lacks crash safety — converted tables may be inconsistent after crash.
4. **DDL replication:** Large `ALTER TABLE` creates one big binlog event — can cause significant lag. Use online schema change tools.
5. **Character set mismatches:** Ensure `utf8mb4` on both primary and replica.

```sql
-- Skip single error (dangerous — use only in emergencies)
SET GLOBAL sql_replica_skip_counter = 1;
START REPLICA;
-- Better: use replication error handling in MySQL 8.0.26+
```

Replication is essential for production MySQL. Start with async GTID replication to read replicas; add semi-sync and automated failover as your availability requirements grow.
