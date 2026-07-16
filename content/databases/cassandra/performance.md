---
title: "Cassandra Performance"
description: "Compaction strategies, read/write paths, tombstones, caching, and operational tuning for Cassandra."
difficulty: advanced
tags: ["cassandra", "performance"]
order: 7
---

# Cassandra Performance

Cassandra can sustain very high write throughput, but production performance depends on compaction health, partition size, tombstone management, and efficient read paths.

## Write Path

```
Client → Coordinator → Memtable + CommitLog → Flush to SSTable → Compaction
```

1. Write hits the commit log (durability) and memtable (memory).
2. Memtable flush creates immutable SSTables.
3. Compaction merges SSTables and drops obsolete data.

```bash
nodetool tablestats ecommerce.orders
nodetool compactionstats
```

## Read Path

```
Client → Coordinator → Bloom filter → Key / partition index → SSTable data
                     ↘ may merge across multiple SSTables + memtable
```

Reads slow down when many SSTables must be consulted or when tombstones must be scanned.

```sql
-- Trace a query in cqlsh
TRACING ON;
SELECT * FROM orders WHERE user_id = 'user-42';
TRACING OFF;
```

## Compaction Strategies

| Strategy | Best For |
|----------|----------|
| **SizeTieredCompactionStrategy (STCS)** | Write-heavy, default-like workloads |
| **LeveledCompactionStrategy (LCS)** | Read-heavy, lower read amplification |
| **TimeWindowCompactionStrategy (TWCS)** | Time-series with TTL |

```sql
ALTER TABLE sensor_readings WITH compaction = {
  'class': 'TimeWindowCompactionStrategy',
  'compaction_window_unit': 'DAYS',
  'compaction_window_size': 1
};

ALTER TABLE users WITH compaction = {
  'class': 'LeveledCompactionStrategy'
};
```

## Tombstones

Deletes (and TTLs, overwrites, null updates) create **tombstones**. Excessive tombstones cause read timeouts and GC pressure.

```sql
-- Prefer TTL over mass DELETE for ephemeral data
INSERT INTO sessions (session_id, data)
VALUES ('s-1', '...')
USING TTL 86400;

-- Check tombstone warnings in system.log / metrics
```

| Source | Mitigation |
|--------|------------|
| Row deletes | TTL, overwrite patterns |
| Column deletes | Avoid frequent nulling |
| Partition deletes | Bound partition lifetime |
| Expired TTL | TWCS for time-series |

```yaml
# cassandra.yaml related knobs (illustrative)
tombstone_warn_threshold: 1000
tombstone_failure_threshold: 100000
```

## Caching

```sql
ALTER TABLE products WITH
  caching = {'keys': 'ALL', 'rows_per_partition': '100'};
```

| Cache | Purpose |
|-------|---------|
| **Key cache** | Speeds partition key → SSTable offset lookup |
| **Row cache** | Caches full hot partitions (use sparingly) |
| **OS page cache** | Often the most important “cache” |

## Partition and Query Hygiene

```sql
-- Bad: multi-partition IN that fans out widely
SELECT * FROM orders WHERE user_id IN (?, ?, ?, ...);

-- Better: parallel single-partition queries from the client
```

Keep partitions small, prefer clustering range reads, and avoid `ALLOW FILTERING`.

## JVM and OS Essentials

```bash
# Thread pool / latency signals
nodetool tpstats
nodetool proxyhistograms
nodetool tablehistograms ecommerce orders
```

| Area | Guidance |
|------|----------|
| Heap | Follow vendor guidance; avoid oversized heaps |
| Disk | Prefer fast SSD; separate commit log if needed |
| Concurrent compactors | Tune carefully vs. read latency |
| Chunk cache / compression | Measure before changing defaults |

## Production Tips

1. **Choose compaction per table** — TWCS for time-series, LCS for read-heavy entities.
2. **Hunt tombstones early** — warn thresholds exist for a reason.
3. **Bound partitions** — huge partitions dominate p99 latency.
4. **Use prepared statements and token-aware drivers** — reduce coordinator hops.
5. **Watch pending compactions** — backlog means rising read latency.
6. **Prefer TTL over deletes** for data that naturally expires.
7. **Load test with realistic partition sizes**, not only QPS.

```bash
# Quick health checklist
nodetool status
nodetool compactionstats
nodetool tpstats
nodetool tablestats ecommerce
```

## Performance Symptom Matrix

| Symptom | Likely Cause | Fix |
|---------|--------------|-----|
| Write timeouts | Commitlog / disk saturation | Faster disk, reduce sync pressure |
| Read timeouts | Tombstones / many SSTables | Compaction tune, reduce deletes |
| Hot node | Skewed partition key | Bucket / re-model keys |
| Growing disk | Compaction lag, snapshots | Free space, tune strategy |
| High GC | Large partitions, heap pressure | Smaller partitions, heap tune |
