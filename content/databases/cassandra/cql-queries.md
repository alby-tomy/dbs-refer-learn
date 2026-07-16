---
title: "Cassandra CQL Queries"
description: "CQL SELECT, INSERT, UPDATE, DELETE patterns, filtering rules, batching, and lightweight transactions."
difficulty: intermediate
tags: ["cassandra", "cql", "queries"]
order: 2
---

# Cassandra CQL Queries

Cassandra Query Language (CQL) looks like SQL but behaves differently. Queries must align with the primary key; otherwise Cassandra rejects them or forces expensive full-partition scans.

## INSERT

```sql
INSERT INTO orders (
  user_id, order_id, status, total, created_at
) VALUES (
  'user-42',
  uuid(),
  'pending',
  149.99,
  toTimestamp(now())
);

-- Upsert semantics: INSERT overwrites existing primary key
INSERT INTO orders (user_id, order_id, status)
VALUES ('user-42', 550e8400-e29b-41d4-a716-446655440000, 'shipped')
IF NOT EXISTS;  -- lightweight transaction (LWT)
```

## SELECT

```sql
-- Partition key required for efficient reads
SELECT * FROM orders WHERE user_id = 'user-42';

-- Partition + clustering filters
SELECT * FROM orders
WHERE user_id = 'user-42'
  AND order_id = 550e8400-e29b-41d4-a716-446655440000;

-- Clustering range (clustering columns must be contiguous)
SELECT * FROM sensor_readings
WHERE sensor_id = 'temp-01'
  AND reading_ts >= '2025-07-01'
  AND reading_ts < '2025-07-02';

-- ALLOW FILTERING — avoid in production at scale
SELECT * FROM orders WHERE status = 'pending' ALLOW FILTERING;
```

## UPDATE

```sql
-- Updates are upserts; missing rows are created
UPDATE orders
SET status = 'shipped', shipped_at = toTimestamp(now())
WHERE user_id = 'user-42'
  AND order_id = 550e8400-e29b-41d4-a716-446655440000;

-- Counter tables use special syntax
UPDATE page_views SET views = views + 1 WHERE page_id = 'home';

-- Conditional update (LWT)
UPDATE inventory
SET quantity = 9
WHERE sku = 'ABC-123'
IF quantity = 10;
```

## DELETE

```sql
-- Delete a row
DELETE FROM orders
WHERE user_id = 'user-42'
  AND order_id = 550e8400-e29b-41d4-a716-446655440000;

-- Delete a column (creates a tombstone)
DELETE status FROM orders
WHERE user_id = 'user-42'
  AND order_id = 550e8400-e29b-41d4-a716-446655440000;

-- Delete an entire partition
DELETE FROM orders WHERE user_id = 'user-42';
```

## Batches

```sql
-- Logged batch: atomic across partitions (expensive)
BEGIN BATCH
  INSERT INTO orders_by_user (user_id, order_id, total) VALUES ('u1', uuid(), 10);
  INSERT INTO orders_by_status (status, order_id, user_id) VALUES ('pending', uuid(), 'u1');
APPLY BATCH;

-- Prefer unlogged batches for same-partition multi-row writes
BEGIN UNLOGGED BATCH
  INSERT INTO events (device_id, event_ts, payload) VALUES ('d1', now(), 'a');
  INSERT INTO events (device_id, event_ts, payload) VALUES ('d1', now(), 'b');
APPLY BATCH;
```

## Consistency and Timeouts

```sql
CONSISTENCY LOCAL_QUORUM;
SELECT * FROM orders WHERE user_id = 'user-42';

-- Per-statement consistency via driver
-- statement.consistency_level = ConsistencyLevel.LOCAL_ONE
```

## Query Rules Cheat Sheet

| Allowed | Not Allowed (without redesign) |
|---------|--------------------------------|
| Equality on full partition key | Filter only on non-key columns |
| Contiguous clustering ranges | Skip clustering columns mid-key |
| `IN` on partition key (sparingly) | Arbitrary `OR` across partitions |
| `ORDER BY` matching clustering order | Sort by non-clustering columns |

## Production Tips

1. **Never rely on `ALLOW FILTERING`** for hot paths — redesign the table or add a view.
2. **Treat INSERT and UPDATE as upserts** — Cassandra does not distinguish them on disk.
3. **Minimize LWTs** — `IF EXISTS` / `IF NOT EXISTS` use Paxos and cost ~4x a normal write.
4. **Avoid multi-partition logged batches** — they create coordinator hotspots and contention.
5. **Delete carefully** — deletes write tombstones that slow reads until compaction.
6. **Use prepared statements** for all repeated queries.
7. **Page large result sets** with driver paging (`fetch_size`) instead of unbounded SELECT *.

```python
from cassandra.query import SimpleStatement

stmt = SimpleStatement(
    "SELECT * FROM orders WHERE user_id = %s",
    fetch_size=100,
)
for row in session.execute(stmt, ["user-42"]):
    process(row)
```

## Common Pitfalls

| Pitfall | Impact | Fix |
|---------|--------|-----|
| Query without partition key | Full cluster scan / rejection | Add partition key to WHERE |
| Large IN lists | Coordinator fan-out | Parallel per-key queries |
| Frequent deletes | Tombstone storms | TTL or redesign overwrite pattern |
| Updating many columns often | Wide row / write amp | Narrow columns, separate tables |
