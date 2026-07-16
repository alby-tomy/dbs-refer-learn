---
title: "Large Scale Database Scaling Strategies"
description: "Comprehensive guide to scaling databases for high throughput, massive data volumes, and global distribution—sharding, replication, caching, and architecture patterns."
difficulty: expert
tags: ["production", "large-scale", "scaling", "sharding", "performance"]
order: 3
---

# Large Scale Database Scaling Strategies

When a single database instance can no longer meet your throughput, storage, or availability requirements, you enter the realm of large-scale architecture. This guide covers the strategies, trade-offs, and implementation patterns for systems handling millions of requests per second, petabytes of data, and global user bases.

## Defining Large Scale

| Metric | Large Scale Threshold | Example Systems |
|--------|----------------------|-----------------|
| Data volume | 100 GB – petabytes | Uber, Stripe, Instagram |
| Read throughput | 10K–1M+ RPS | E-commerce flash sales, social feeds |
| Write throughput | 1K–100K+ WPS | IoT platforms, payment processors |
| Concurrent connections | 1K–100K+ | SaaS platforms, API gateways |
| Geographic scope | Multi-region, global | CDN-backed apps, multinational SaaS |
| Availability target | 99.99%+ (52 min downtime/year) | Financial services, healthcare |

## Scaling Dimensions

Database scaling is not one-dimensional. You scale across multiple axes simultaneously:

```
                    ┌──────────────┐
                    │   Scaling    │
                    │  Dimensions  │
                    └──────┬───────┘
           ┌───────────────┼───────────────┐
           ▼               ▼               ▼
    ┌────────────┐  ┌────────────┐  ┌────────────┐
    │  Vertical  │  │ Horizontal │  │  Functional│
    │  (Scale Up)│  │ (Scale Out)│  │  (Split by│
    │            │  │            │  │   workload)│
    │ Bigger     │  │ More nodes │  │ Read/write │
    │ machine    │  │ Sharding   │  │ separation │
    └────────────┘  └────────────┘  └────────────┘
```

## Phase 1: Vertical Scaling and Optimization

Before distributing data, exhaust single-node optimization. Many systems never need to go further.

### Hardware Scaling

| Resource | Bottleneck Signal | Upgrade Path |
|----------|-------------------|--------------|
| CPU | High `pg_stat_activity` active queries, CPU > 80% | More cores, faster clock |
| Memory | Disk reads for cached data, buffer pool misses | More RAM (most impactful) |
| Disk I/O | High iowait, slow queries on indexed data | NVMe SSD, provisioned IOPS |
| Network | Replication lag, connection timeouts | Higher bandwidth NIC |

```sql
-- PostgreSQL: tune for a 64-core, 256GB RAM machine
ALTER SYSTEM SET shared_buffers = '64GB';
ALTER SYSTEM SET effective_cache_size = '192GB';
ALTER SYSTEM SET work_mem = '256MB';
ALTER SYSTEM SET maintenance_work_mem = '2GB';
ALTER SYSTEM SET max_parallel_workers_per_gather = 8;
ALTER SYSTEM SET max_parallel_workers = 32;
ALTER SYSTEM SET random_page_cost = 1.1;  -- SSD-optimized
```

### Query Optimization

```sql
-- Find the most expensive queries
SELECT query, calls,
       mean_exec_time::numeric(10,2) AS avg_ms,
       total_exec_time::numeric(10,2) AS total_ms,
       rows
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 20;

-- Find missing indexes
SELECT schemaname, relname, seq_scan, seq_tup_read,
       idx_scan, seq_tup_read / seq_scan AS avg_seq_read
FROM pg_stat_user_tables
WHERE seq_scan > 1000 AND seq_tup_read / seq_scan > 10000
ORDER BY seq_tup_read DESC;
```

### Connection Pooling with PgBouncer

At large scale, connection pooling is mandatory—not optional:

```ini
# PgBouncer for high-concurrency workloads
[pgbouncer]
pool_mode = transaction
max_client_conn = 10000
default_pool_size = 50
min_pool_size = 10
reserve_pool_size = 10
reserve_pool_timeout = 3
max_db_connections = 200
server_lifetime = 3600
server_idle_timeout = 600
```

```
10,000 app connections → PgBouncer → 200 database connections
```

## Phase 2: Read Scaling

Most applications are read-heavy (80/20 or 90/10 read/write ratio). Read replicas are the first horizontal scaling step.

### Read Replica Architecture

```
                    ┌──────────────┐
                    │   Primary    │
                    │   (writes)   │
                    └──────┬───────┘
                           │ streaming replication
              ┌────────────┼────────────┐
              ▼            ▼            ▼
        ┌──────────┐ ┌──────────┐ ┌──────────┐
        │ Replica 1│ │ Replica 2│ │ Replica 3│
        │ (reads)  │ │ (reads)  │ │ (reads)  │
        └──────────┘ └──────────┘ └──────────┘
              ▲            ▲            ▲
              └────────────┼────────────┘
                           │
                    ┌──────┴───────┐
                    │ Load Balancer│
                    │ (read traffic)│
                    └──────────────┘
```

```python
# Application: read/write splitting
class DatabaseRouter:
    def __init__(self, primary_url, replica_urls):
        self.primary = create_engine(primary_url)
        self.replicas = [create_engine(url) for url in replica_urls]
        self.replica_index = 0

    def get_writer(self):
        return self.primary

    def get_reader(self):
        replica = self.replicas[self.replica_index % len(self.replicas)]
        self.replica_index += 1
        return replica

# Usage
def get_order(order_id):
    with db.get_reader().connect() as conn:
        return conn.execute("SELECT * FROM orders WHERE id = %s", order_id)

def create_order(data):
    with db.get_writer().connect() as conn:
        return conn.execute("INSERT INTO orders ...", data)
```

### Replication Lag Management

| Lag Level | Impact | Mitigation |
|-----------|--------|------------|
| < 100ms | Negligible | Normal operation |
| 100ms – 1s | Stale reads possible | Read-your-writes routing |
| 1s – 10s | User-visible inconsistency | Route critical reads to primary |
| > 10s | Data integrity risk | Alert, investigate, pause replica reads |

```python
# Read-your-writes: route to primary after a write
class SessionAwareRouter:
    def get_connection(self, session_id, operation='read'):
        if operation == 'write':
            self.mark_session_written(session_id)
            return self.primary

        if self.session_recently_written(session_id, within_seconds=5):
            return self.primary  # avoid stale read after write

        return self.get_replica()
```

## Phase 3: Caching Layers

Caching reduces database load by orders of magnitude. At large scale, caching is a multi-tier strategy.

### Cache Architecture

```
Request → CDN Cache → Application Cache → Redis/Memcached → Database
          (static)     (computed)          (hot data)         (source of truth)
          ~1ms         ~5ms                ~1ms               ~5-50ms
```

### Redis Caching Patterns

Use cache-aside for reads, write-through or invalidation on updates. Typical TTLs: sessions 30 min, catalog 5–60 min, API responses 1–5 min.

## Phase 4: Write Scaling with Sharding

When write throughput exceeds a single primary's capacity, you must partition data across multiple database instances (sharding).

### Sharding Strategies

| Strategy | How It Works | Best For |
|----------|--------------|----------|
| Range-based | Rows 1–1M on shard A, 1M–2M on shard B | Time-series, sequential IDs |
| Hash-based | hash(user_id) % N determines shard | Even distribution |
| Directory-based | Lookup table maps key → shard | Flexible rebalancing |
| Geographic | US data on US shard, EU on EU shard | Data residency requirements |

### Hash-Based Sharding Example

```
shard_id = hash(customer_id) % 4

customer_id: "cust_12345" → hash → 2 → Shard B
customer_id: "cust_67890" → hash → 0 → Shard A
```

```python
class ShardRouter:
    def __init__(self, shards):
        self.shards = shards  # list of database connections

    def get_shard(self, key):
        shard_index = hash(key) % len(self.shards)
        return self.shards[shard_index]

    def query_user(self, user_id):
        shard = self.get_shard(user_id)
        return shard.execute("SELECT * FROM users WHERE id = %s", user_id)

    def query_cross_shard(self, user_ids):
        # Group by shard to minimize connections
        by_shard = {}
        for uid in user_ids:
            shard_idx = hash(uid) % len(self.shards)
            by_shard.setdefault(shard_idx, []).append(uid)

        results = []
        for shard_idx, ids in by_shard.items():
            rows = self.shards[shard_idx].execute(
                "SELECT * FROM users WHERE id = ANY(%s)", ids
            )
            results.extend(rows)
        return results
```

### Sharding with PostgreSQL (Citus)

```sql
-- Citus: distribute tables across worker nodes
SELECT citus_add_node('worker1', 5432);
SELECT citus_add_node('worker2', 5432);
SELECT citus_add_node('worker3', 5432);

-- Distribute by tenant_id (multi-tenant SaaS)
SELECT create_distributed_table('orders', 'tenant_id');
SELECT create_distributed_table('order_items', 'tenant_id');

-- Co-locate related tables on same shard
SELECT create_distributed_table('customers', 'tenant_id',
  colocate_with => 'orders');

-- Queries automatically route to correct shard
SELECT * FROM orders WHERE tenant_id = 42 AND status = 'pending';
```

### Sharding Challenges

| Challenge | Description | Mitigation |
|-----------|-------------|------------|
| Cross-shard JOINs | Cannot JOIN across shards efficiently | Denormalize, application-level joins |
| Cross-shard transactions | No native distributed ACID | Saga pattern, eventual consistency |
| Resharding | Adding shards requires data migration | Consistent hashing, virtual shards |
| Hot shards | Uneven key distribution | Choose high-cardinality shard keys |
| Operational complexity | N databases to monitor, backup, patch | Automation, managed sharding (Citus, Vitess) |

## Phase 5: Read/Write Separation (CQRS)

Command Query Responsibility Segregation separates write and read models entirely:

```
┌──────────┐     ┌──────────┐     ┌──────────────┐
│  Write   │────→│  Event   │────→│  Read Model  │
│  Model   │     │  Stream  │     │  (denormalized│
│  (OLTP)  │     │ (Kafka)  │     │   optimized) │
└──────────┘     └──────────┘     └──────────────┘
     ▲                                    │
     │                                    ▼
  Commands                            Queries
  (create, update)                   (search, report)
```

Writes publish events to a stream (Kafka); consumers build denormalized read models optimized for queries. This lets you scale reads and writes independently.

## Phase 6: Global Distribution

For applications serving users across continents, database geography matters.

### Multi-Region Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  US-East    │     │  EU-West    │     │  AP-South   │
│  Primary    │     │  Replica    │     │  Replica    │
│  (writes)   │────→│  (reads)    │────→│  (reads)    │
└─────────────┘     └─────────────┘     └─────────────┘
       │                   │                   │
  US users            EU users            APAC users
  < 20ms reads        < 20ms reads        < 20ms reads
```

### Active-Active Multi-Region

For write latency requirements globally, active-active is necessary:

| System | Multi-Region Writes | Conflict Resolution |
|--------|--------------------|--------------------|
| CockroachDB | Yes (Raft consensus) | Automatic (MVCC) |
| Google Spanner | Yes (TrueTime) | Automatic |
| Azure Cosmos DB | Yes (multi-master) | Last-writer-wins |
| MongoDB Atlas | Zone-based | Application-level |
| DynamoDB Global Tables | Yes | Last-writer-wins |
| PostgreSQL | No (single primary) | N/A — use logical replication for reads only |

## Data Archival and Tiering

At petabyte scale, not all data needs the same performance tier:

```
Hot (last 30 days)    → NVMe SSD, full indexes     → $$$/GB
Warm (30–365 days)    → Standard SSD, partial indexes → $$/GB
Cold (1–7 years)      → HDD or object storage       → $/GB
Archive (7+ years)    → S3 Glacier, tape            → cents/GB
```

Hot data stays on NVMe SSD; warm data on standard storage; cold data exports to S3 Glacier. Use PostgreSQL table partitioning by time range, then detach and archive old partitions.

## Scaling Decision Matrix

| Symptom | First Action | Second Action | Last Resort |
|---------|-------------|---------------|-------------|
| Slow reads | Add indexes, optimize queries | Read replicas + caching | Sharding |
| Slow writes | Optimize writes, batch inserts | Connection pooling, async writes | Sharding |
| Disk full | Archive old data, partition tables | Upgrade storage | Shard by range |
| Connection limit | PgBouncer | Read replicas (distribute connections) | Sharding |
| Single point of failure | Multi-AZ deployment | Failover automation (Patroni) | Multi-region |
| Global latency | CDN + edge caching | Read replicas per region | Active-active database |

## Key Takeaways

- Scale vertically and optimize queries before distributing data
- Read replicas and caching solve 80% of large-scale read problems
- Sharding is the write-scaling strategy of last resort—it adds enormous complexity
- CQRS separates read and write concerns for maximum independent scaling
- Global distribution requires purpose-built databases or careful architecture
- Archive cold data aggressively—storage costs compound at scale
- Every scaling decision trades operational complexity for capacity
- Monitor before scaling—data-driven decisions prevent over-engineering
