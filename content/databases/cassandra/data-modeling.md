---
title: "Cassandra Data Modeling"
description: "Partition keys, clustering columns, query-first design, denormalization, and wide-row patterns."
difficulty: advanced
tags: ["cassandra", "data-modeling"]
order: 3
---

# Cassandra Data Modeling

Cassandra data modeling is **query-first**. You design tables to answer specific access patterns efficiently, then denormalize data across tables as needed. Relational normalization is usually the wrong starting point.

## Primary Key Anatomy

```sql
PRIMARY KEY ((partition_key), clustering_col1, clustering_col2)
--          ^-- determines node placement
--                          ^-- sorts rows within the partition
```

| Component | Role |
|-----------|------|
| **Partition key** | Hashed to locate data; all rows with same key live together |
| **Composite partition key** | `((tenant_id, bucket))` for better distribution |
| **Clustering columns** | On-disk sort order; enable efficient range scans |

## Query-First Workflow

1. List application queries (not entities).
2. For each query, design a table whose primary key supports it.
3. Duplicate data across tables when the same entity is read multiple ways.
4. Keep partitions bounded and writes evenly distributed.

```sql
-- Access pattern 1: get orders by user
CREATE TABLE orders_by_user (
  user_id text,
  order_date date,
  order_id uuid,
  status text,
  total decimal,
  PRIMARY KEY ((user_id), order_date, order_id)
) WITH CLUSTERING ORDER BY (order_date DESC, order_id ASC);

-- Access pattern 2: get orders by status for ops dashboard
CREATE TABLE orders_by_status (
  status text,
  order_date date,
  order_id uuid,
  user_id text,
  total decimal,
  PRIMARY KEY ((status), order_date, order_id)
) WITH CLUSTERING ORDER BY (order_date DESC);
```

## Partition Key Design

```sql
-- Bad: hot partition — all writes go to one node range
PRIMARY KEY ((country), created_at)
-- if most traffic is country = 'US'

-- Better: bucket or shard high-cardinality keys
PRIMARY KEY ((sensor_id, day_bucket), reading_ts)
```

```sql
CREATE TABLE sensor_readings (
  sensor_id text,
  day_bucket date,
  reading_ts timestamp,
  temperature double,
  PRIMARY KEY ((sensor_id, day_bucket), reading_ts)
) WITH CLUSTERING ORDER BY (reading_ts DESC);
```

### Partition Sizing Guidelines

| Metric | Target |
|--------|--------|
| Partition size | Prefer < 100 MB |
| Rows per partition | Prefer < 100k for interactive reads |
| Write distribution | Avoid single hot partition keys |

## Clustering and Wide Rows

Clustering columns enable sorted retrieval without secondary indexes.

```sql
-- Time-series: newest first
SELECT * FROM sensor_readings
WHERE sensor_id = 'temp-01' AND day_bucket = '2025-07-15'
LIMIT 100;

-- Slice by clustering range
SELECT * FROM messages
WHERE conversation_id = 'c-9'
  AND sent_at > '2025-07-15T00:00:00Z'
  AND sent_at < '2025-07-16T00:00:00Z';
```

## Denormalization Patterns

```sql
-- Write to multiple tables for different reads
BEGIN UNLOGGED BATCH
  INSERT INTO orders_by_user (...) VALUES (...);
  INSERT INTO orders_by_status (...) VALUES (...);
APPLY BATCH;
```

| Pattern | Use When |
|---------|----------|
| **Table per query** | Distinct access patterns |
| **Time bucketing** | High-volume time-series |
| **Static columns** | Shared metadata in a partition |
| **Collections** (list/set/map) | Small, bounded nested data |

```sql
CREATE TABLE users (
  user_id text PRIMARY KEY,
  email text,
  roles set<text>,
  prefs map<text, text>
);
```

## Static Columns

```sql
CREATE TABLE conversation_messages (
  conversation_id text,
  sent_at timestamp,
  message_id uuid,
  body text,
  title text STATIC,  -- shared across partition
  PRIMARY KEY ((conversation_id), sent_at, message_id)
);
```

## Production Tips

1. **Model queries, not objects** — entity-first schemas create unqueryable tables.
2. **Duplicate writes, optimize reads** — Cassandra is write-optimized; denormalize freely.
3. **Bound partitions** with time buckets or hash shards for hot keys.
4. **Avoid secondary indexes as a modeling crutch** — prefer a new table.
5. **Use TTL** for ephemeral data instead of bulk deletes.
6. **Keep collection sizes small** — large maps/lists become expensive to read and update.
7. **Validate with realistic partition sizes** before production launch.

## Anti-Patterns

| Anti-Pattern | Problem | Fix |
|--------------|---------|-----|
| Single partition key for all rows | Hotspot | Add high-cardinality key / bucket |
| Unbounded time-series partition | Huge partitions | Day/hour bucketing |
| Queues in Cassandra | Contended deletes | Use a queue system |
| Heavy joins in app | Latency and complexity | Denormalize into query tables |
| Secondary index for high-cardinality filters | Inefficient scatter-gather | Materialized view or new table |
