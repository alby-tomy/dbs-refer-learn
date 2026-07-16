---
title: "PostgreSQL Replication"
description: "Streaming and logical replication for high availability, read scaling, and zero-downtime migrations."
difficulty: advanced
tags: ["postgresql", "replication"]
order: 6
---

# PostgreSQL Replication

Replication provides fault tolerance, read scaling, and migration flexibility. PostgreSQL offers physical (streaming) and logical replication — choose based on your requirements.

## Replication Overview

| Type | Method | Use Case |
|------|--------|----------|
| Streaming (physical) | WAL byte stream | HA failover, read replicas |
| Logical | Row-level changes | selective tables, cross-version, CDC |
| Synchronous | Commit waits for replica | Zero data loss (RPO = 0) |
| Asynchronous | Commit without replica ack | Lower latency, possible data loss on failover |

## Streaming Replication Setup

### Primary Configuration

```ini
# postgresql.conf
wal_level = replica
max_wal_senders = 10
wal_keep_size = 1GB
hot_standby = on
synchronous_commit = on
synchronous_standby_names = 'FIRST 1 (replica1)'

# pg_hba.conf — allow replication connections
# host replication replicator 10.0.0.0/8 scram-sha-256
```

```sql
-- Create replication user
CREATE ROLE replicator WITH REPLICATION LOGIN PASSWORD 'secure-password';
```

### Standby Setup (Base Backup)

```bash
# On replica server
pg_basebackup -h primary-host -D /var/lib/postgresql/data \
  -U replicator -P -R -X stream -C -S replica1_slot

# -R creates standby.signal and primary_conninfo in postgresql.auto.conf
# -C creates replication slot (prevents WAL deletion before replica consumes it)
```

```ini
# postgresql.conf on standby
hot_standby = on
primary_conninfo = 'host=primary-host port=5432 user=replicator password=... application_name=replica1'
primary_slot_name = 'replica1_slot'
```

### Monitoring Replication

```sql
-- On primary: replication status
SELECT
    client_addr,
    application_name,
    state,
    sent_lsn,
    write_lsn,
    flush_lsn,
    replay_lsn,
    pg_wal_lsn_diff(sent_lsn, replay_lsn) AS replication_lag_bytes
FROM pg_stat_replication;

-- On standby: recovery status
SELECT pg_is_in_recovery();  -- true on standby
SELECT pg_last_wal_receive_lsn(), pg_last_wal_replay_lsn();
```

**Production tip:** Alert on `replication_lag_bytes > 100MB` or lag duration > 30 seconds. Large lag means failover will lose more data or take longer to catch up.

## Read Replicas

Standbys are read-only by default:

```sql
-- On replica
SELECT * FROM orders WHERE created_at > NOW() - INTERVAL '1 day';
-- Writes fail: ERROR: cannot execute INSERT in a read-only transaction
```

**Application routing:**
- Primary: all writes and reads requiring strong consistency
- Replicas: reporting, analytics, read-heavy endpoints tolerant of lag

**Edge case:** Replication lag causes stale reads. Never route "read your own writes" to replicas without session stickiness or lag monitoring.

## Replication Slots

Slots prevent the primary from removing WAL segments the replica hasn't consumed:

```sql
SELECT slot_name, slot_type, active, restart_lsn,
       pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn) AS retained_bytes
FROM pg_replication_slots;
```

**Danger:** Inactive slots retain WAL indefinitely, filling disk. Monitor and drop stale slots:

```sql
SELECT pg_drop_replication_slot('old_unused_slot');
```

## Synchronous Replication

```sql
ALTER SYSTEM SET synchronous_standby_names = 'FIRST 1 (replica1, replica2)';
SELECT pg_reload_conf();
```

`FIRST 1` waits for any one named standby. `ANY N` waits for any N of listed standbys (quorum).

Trade-off: write latency increases (network round-trip to replica). Use for financial systems where RPO = 0 is mandatory.

## Logical Replication

Logical replication decodes WAL into row changes for specific tables. Available since PostgreSQL 10; significantly improved in 15+.

### Requirements

```ini
# postgresql.conf (both primary and subscriber)
wal_level = logical
max_replication_slots = 10
max_wal_senders = 10
```

### Publisher Setup

```sql
CREATE PUBLICATION app_pub FOR TABLE orders, order_items, customers;

-- Publish all tables in schema
CREATE PUBLICATION analytics_pub FOR ALL TABLES IN SCHEMA analytics;

-- Row filtering (PostgreSQL 15+)
CREATE PUBLICATION us_orders FOR TABLE orders
WHERE (country = 'US');
```

### Subscriber Setup

```sql
-- Subscriber must have matching table definitions (no data required)
CREATE SUBSCRIPTION app_sub
CONNECTION 'host=primary-host dbname=app user=replicator password=...'
PUBLICATION app_pub
WITH (copy_data = true, create_slot = true);
```

```sql
-- Monitor logical replication
SELECT subname, subenabled, subslotname FROM pg_subscription;

SELECT relid::regclass, srsubstate, srsublsn
FROM pg_subscription_rel;
-- srsubstate: 'i' initializing, 'd' copying, 's' synchronized, 'r' ready
```

### Logical Replication Limitations

- No DDL replication (schema changes must be applied manually to subscriber)
- `TRUNCATE` support added in PG 15 (must be in publication)
- Sequences not replicated — use `IDENTITY` with different ranges or application-generated IDs
- Large objects not replicated
- Conflicts on subscriber require manual resolution

## Failover with Patroni / repmgr

Manual failover steps (use HA tools in production):

```bash
# Promote standby to primary
pg_ctl promote -D /var/lib/postgresql/data

# Or SQL on standby
SELECT pg_promote();
```

Tools like **Patroni**, **repmgr**, and cloud managed services (RDS, Cloud SQL, Aurora) automate failover, leader election, and DNS/proxy updates.

## Logical Replication for Migrations

Zero-downtime migration pattern:

1. Create schema on new cluster
2. Set up logical replication (initial copy)
3. Wait for `srsublsn` to show synchronized state
4. Brief maintenance window: stop writes, verify lag = 0, cut over
5. Drop subscription on old cluster

```sql
-- Verify sync before cutover
SELECT * FROM pg_stat_subscription;
-- Until sublsn catches up to latest changes
```

## Change Data Capture (CDC)

Logical replication slots feed CDC pipelines:

```sql
-- Debezium, pg_logical, or custom consumers read from replication slots
SELECT slot_name, plugin, active,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), confirmed_flush_lsn)) AS lag
FROM pg_replication_slots
WHERE slot_type = 'logical';
```

**Production tip:** Monitor logical slot lag. A stalled consumer causes WAL bloat on the primary, same as physical replication slots.

## Backup Integration

Replication is not a backup strategy:

| Replication | Backup |
|-------------|--------|
| Real-time copy | Point-in-time snapshot |
| No protection against DROP TABLE | Can restore to any PITR timestamp |
| Corruption propagates | Independent copy |

Use `pg_basebackup` + WAL archiving for PITR:

```ini
archive_mode = on
archive_command = 'aws s3 cp %p s3://backups/wal/%f'
```

## Edge Cases

1. **Cascading replication:** Replica of a replica reduces primary load for geographically distributed standbys.
2. **Hot standby conflicts:** Long queries on replica can cancel if they conflict with vacuum on primary-applied WAL. Tune `max_standby_streaming_delay`.
3. **Version upgrades:** Logical replication supports cross-major-version upgrades (PG 15 → 16).
4. **Split-brain:** Never promote a standby while primary is still accepting writes. Use fencing (STONITH) or managed HA.

```sql
-- Temporarily pause replication on standby
ALTER SUBSCRIPTION app_sub DISABLE;
ALTER SUBSCRIPTION app_sub ENABLE;
```

Replication is foundational for production PostgreSQL. Start with async streaming replicas for read scaling; add sync replication and automated failover as your RPO/RTO requirements tighten.
