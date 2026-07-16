---
title: "Replication and Sharding"
description: "Replication strategies for availability and read scaling, plus sharding patterns for horizontal write scaling in production databases."
difficulty: advanced
tags: ["replication", "sharding", "high-availability", "distributed-systems"]
order: 7
---

# Replication and Sharding

As data volume and traffic grow, a single database server becomes a bottleneck. Replication adds copies of data for availability and read scaling. Sharding splits data across multiple servers for write scaling. Together they form the backbone of scalable database architecture — but each introduces complexity that must be managed deliberately.

## Replication Fundamentals

Replication copies data from a **primary** (leader) to one or more **replicas** (followers/standbys).

```
                    ┌─────────────┐
         Writes ──► │   Primary   │
                    └──────┬──────┘
                           │ replication stream
              ┌────────────┼────────────┐
              ▼            ▼            ▼
        ┌──────────┐ ┌──────────┐ ┌──────────┐
        │ Replica 1│ │ Replica 2│ │ Replica 3│
        └──────────┘ └──────────┘ └──────────┘
              ▲            ▲            ▲
              └────────────┴────────────┘
                         Reads
```

### Why Replicate?

| Goal | How Replication Helps |
|------|----------------------|
| High availability | Failover to replica when primary dies |
| Read scaling | Distribute SELECT queries across replicas |
| Geographic proximity | Local replicas reduce read latency |
| Backup / DR | Standby in another region for disaster recovery |
| Zero-downtime maintenance | Upgrade replicas, promote, repeat |

## Replication Strategies

### Synchronous Replication

Primary waits for replica acknowledgment before confirming the write to the client.

```
Client ──► Primary ──► Replica (ack) ──► Primary ──► Client (confirmed)
```

```sql
-- PostgreSQL synchronous replication
-- postgresql.conf on primary:
-- synchronous_standby_names = 'replica1'
-- synchronous_commit = on

-- Verify sync state
SELECT application_name, sync_state
FROM pg_stat_replication;
-- sync_state: 'sync' (synchronous) or 'async'
```

| Pros | Cons |
|------|------|
| Zero data loss on failover (RPO = 0) | Higher write latency |
| Replica always current | Primary blocked if replica is slow/down |

**Use when:** Financial data, critical metadata, small replica lag tolerance.

### Asynchronous Replication

Primary confirms write without waiting for replica.

```
Client ──► Primary ──► Client (confirmed)
              │
              └──► Replica (catches up later)
```

| Pros | Cons |
|------|------|
| Low write latency | Data loss possible on failover (RPO > 0) |
| Primary unaffected by slow replicas | Stale reads from replicas |

**Use when:** Read scaling, analytics replicas, acceptable seconds of data loss.

### Semi-Synchronous Replication

MySQL's compromise: at least one replica acknowledges, but not all.

```sql
-- MySQL semi-sync
SHOW VARIABLES LIKE 'rpl_semi_sync%';
-- rpl_semi_sync_source_enabled = ON
```

### Logical vs. Physical Replication

| Type | Mechanism | Use Case |
|------|-----------|----------|
| Physical (streaming WAL) | Byte-for-byte copy | Same version, full replica |
| Logical (row changes) | Replays DML on subscriber | Cross-version, selective tables, CDC |

```sql
CREATE PUBLICATION my_pub FOR TABLE orders, order_items;
CREATE SUBSCRIPTION my_sub CONNECTION 'host=replica dbname=mydb' PUBLICATION my_pub;
```

## Failover and High Availability

### Manual Failover

Detect failure → promote most current replica → redirect connections → rebuild old primary as replica. Tools: Patroni, repmgr, Orchestrator, or managed HA (RDS Multi-AZ).

### Split-Brain Prevention

Use quorum-based leader election (Patroni + etcd), STONITH fencing, or managed HA services. Application connects through HAProxy/PgBouncer to the current leader only.

## Read Replica Routing

```python
# Application-level routing (pseudocode)
class DatabaseRouter:
    def write(self, query, params):
        return self.primary.execute(query, params)

    def read(self, query, params, consistency='eventual'):
        if consistency == 'strong':
            return self.primary.execute(query, params)
        return self.replica_pool.execute(query, params)
```

### Replica Lag Management

```sql
-- PostgreSQL: replication lag
SELECT client_addr,
       state,
       sent_lsn,
       write_lsn,
       flush_lsn,
       replay_lsn,
       pg_wal_lsn_diff(sent_lsn, replay_lsn) AS lag_bytes
FROM pg_stat_replication;
```

| Lag | Action |
|-----|--------|
| < 1s | Normal — route reads freely |
| 1–10s | Monitor — may affect read-your-writes |
| > 10s | Alert — investigate replica load, network, long queries on replica |
| Growing unbounded | Replica may be broken — remove from pool |

## Sharding Fundamentals

Sharding (horizontal partitioning) splits data across independent database instances. Each shard holds a subset of rows.

```
                    ┌──────────────┐
                    │ Router / App │
                    └──────┬───────┘
           ┌───────────────┼───────────────┐
           ▼               ▼               ▼
    ┌────────────┐  ┌────────────┐  ┌────────────┐
    │  Shard 1   │  │  Shard 2   │  │  Shard 3   │
    │ users 1-1M │  │ users 1M-2M│  │ users 2M-3M│
    └────────────┘  └────────────┘  └────────────┘
```

### When to Shard

| Signal | Threshold (Rule of Thumb) |
|--------|--------------------------|
| Write throughput | Single primary maxed despite optimization |
| Storage | Approaching disk limits (multi-TB) |
| Connection count | Pool exhausted on single instance |
| Geographic requirements | Data residency laws require regional storage |

**Shard last.** Exhaust vertical scaling, read replicas, connection pooling, caching, and partitioning first.

## Sharding Strategies

### Range-Based Sharding

Partition by key range.

```
Shard 1: user_id 1       – 1,000,000
Shard 2: user_id 1,000,001 – 2,000,000
Shard 3: user_id 2,000,001 – 3,000,000
```

| Pros | Cons |
|------|------|
| Range queries within shard are efficient | Hot spots (latest range gets all new users) |
| Simple to understand | Rebalancing requires data migration |

```sql
-- Application routes by range
def get_shard(user_id):
    if user_id <= 1_000_000: return shard_1
    elif user_id <= 2_000_000: return shard_2
    else: return shard_3
```

### Hash-Based Sharding

`shard = hash(shard_key) % num_shards` — even distribution, no hot spots, but range queries span all shards. Use consistent hashing to minimize data movement when adding shards.

### Directory-Based Sharding

Lookup table maps keys to shards — flexible for uneven tenant sizes but the map itself is a bottleneck; cache aggressively.

## Sharding Key Selection

The sharding key determines data distribution and query routing.

### Good Sharding Keys

- High cardinality (many unique values)
- Even distribution
- Used in most queries (avoids scatter-gather)
- Immutable (changing shard key requires migration)

| Domain | Good Key | Bad Key |
|--------|----------|---------|
| Social app | `user_id` | `country` (skewed) |
| E-commerce | `customer_id` | `order_date` (hot latest) |
| Multi-tenant SaaS | `tenant_id` | `created_at` |
| IoT | `device_id` | `sensor_type` (few values) |

### Cross-Shard Queries

The hardest problem in sharding. Queries without the shard key hit every shard.

```sql
-- This query needs ALL shards (expensive)
SELECT COUNT(*) FROM orders WHERE status = 'pending';

-- Solutions:
-- 1. Denormalized summary table on separate DB
-- 2. Search index (Elasticsearch) for cross-shard queries
-- 3. Restrict query patterns to include shard key
```

## Sharding Architectures

| Approach | Examples | Trade-off |
|----------|----------|-----------|
| Application-level | Custom routing in app code | Full control, complex code |
| Proxy-based | Vitess, Citus, ProxySQL | Transparent to app, ops overhead |
| Database-native | MongoDB, CockroachDB, Spanner | Automatic sharding, vendor lock-in |

```sql
-- Citus: distribute and co-locate related tables by tenant
SELECT create_distributed_table('orders', 'tenant_id');
SELECT create_distributed_table('order_items', 'tenant_id',
    colocate_with => 'orders');
```

## Replication + Sharding Together

Production systems typically combine both:

```
                    ┌─────────────┐
                    │  App Layer  │
                    └──────┬──────┘
                           │
              ┌────────────┼────────────┐
              ▼            ▼            ▼
        ┌──────────┐ ┌──────────┐ ┌──────────┐
        │ Shard 1  │ │ Shard 2  │ │ Shard 3  │
        │ P + R    │ │ P + R    │ │ P + R    │
        └──────────┘ └──────────┘ └──────────┘
        Primary + Replica per shard
```

Each shard has its own primary-replica pair for HA and read scaling within the shard.

## Resharding and Rebalancing

Growing shard count requires data migration. Strategies: dual-write (zero downtime, complex), copy-then-switch (brief read-only window), or consistent hashing (minimal data movement). Plan resharding before you need it.

## Production Checklist

Replication: monitor lag, test failover quarterly, document RPO/RTO, use PgBouncer + HA proxy. Sharding: choose shard key from access patterns, plan cross-shard alternatives, design resharding before you need it.

## Edge Cases

- **Global sequences:** Use UUIDs or Snowflake IDs across shards — auto-increment won't work.
- **Cross-shard FKs:** Impossible — co-locate related data or enforce in application.
- **Cascading failover:** Always check `replay_lag` before promoting a replica.

## Summary

Replication copies data for availability and read scaling — synchronous for zero data loss, asynchronous for performance. Failover requires careful tooling to prevent split-brain. Sharding horizontally partitions data for write scaling using range, hash, or directory strategies. Choose shard keys with high cardinality and even distribution. Cross-shard queries are expensive — design access patterns to include the shard key. Combine replication within each shard for a resilient, scalable architecture. Shard only when simpler optimizations are exhausted.
