---
title: "Cassandra Indexing"
description: "Secondary indexes, SASI, materialized views, and when to prefer query tables instead."
difficulty: intermediate
tags: ["cassandra", "indexing"]
order: 4
---

# Cassandra Indexing

Cassandra's primary access path is the table primary key. Indexes exist for secondary lookups, but they are operationally expensive and often the wrong tool compared to denormalized query tables.

## Secondary Indexes

```sql
CREATE TABLE users (
  user_id text PRIMARY KEY,
  email text,
  country text,
  status text
);

CREATE INDEX ON users (email);
CREATE INDEX users_by_status ON users (status);

-- Now queryable without partition key (with caveats)
SELECT * FROM users WHERE email = 'alice@example.com';
SELECT * FROM users WHERE status = 'active';
```

### How Secondary Indexes Work

Cassandra builds a hidden table mapping indexed values → primary keys. Queries become a **scatter-gather** across nodes that may hold matching index entries.

| Good for | Bad for |
|----------|---------|
| Low-cardinality filters rarely used | High-cardinality unique lookups at scale |
| Small tables / infrequent queries | Hot-path filters on large datasets |
| Equality on moderately selective fields | Range queries on indexed columns |

```sql
-- High cardinality: often better as a dedicated table
CREATE TABLE users_by_email (
  email text PRIMARY KEY,
  user_id text,
  country text,
  status text
);
```

## SASI (SSTable-Attached Secondary Index)

SASI attaches indexes to SSTables and supports more flexible predicates (prefix, CONTAINS, inequality) than classic secondary indexes. Availability and support vary by Cassandra version — treat as advanced and validate for your release.

```sql
CREATE CUSTOM INDEX users_name_sasi ON users (name)
USING 'org.apache.cassandra.index.sasi.SASIIndex'
WITH OPTIONS = {
  'mode': 'CONTAINS',
  'analyzer_class': 'org.apache.cassandra.index.sasi.analyzer.StandardAnalyzer',
  'case_sensitive': 'false'
};

-- Prefix / contains style queries (version-dependent)
SELECT * FROM users WHERE name LIKE 'Ali%';
```

### SASI Modes

| Mode | Behavior |
|------|----------|
| **PREFIX** | Prefix matching |
| **CONTAINS** | Substring matching (higher write cost) |
| **SPARSE** | Sparse timestamp-style indexes |

## Materialized Views

Materialized views maintain a secondary table automatically when the base table is written.

```sql
CREATE TABLE orders (
  order_id uuid PRIMARY KEY,
  user_id text,
  status text,
  total decimal,
  created_at timestamp
);

CREATE MATERIALIZED VIEW orders_by_user AS
  SELECT order_id, user_id, status, total, created_at
  FROM orders
  WHERE user_id IS NOT NULL AND order_id IS NOT NULL
  PRIMARY KEY ((user_id), created_at, order_id)
  WITH CLUSTERING ORDER BY (created_at DESC);
```

### Materialized View Constraints

- Base table primary key columns must appear in the view key.
- Only one non-key base column may be added to the view primary key.
- View updates add write latency and repair complexity.
- Many teams prefer **application-maintained dual writes** for predictability.

## Choosing an Approach

| Need | Preferred Approach |
|------|--------------------|
| Primary access pattern | Table primary key / query table |
| Occasional admin lookup | Secondary index on small table |
| Automatic alternate projection | Materialized view (cautiously) |
| Text-ish / prefix search | SASI or external search (Elasticsearch) |
| High-QPS alternate query | Denormalized table + dual write |

## Production Tips

1. **Default to a new table** for any hot-path secondary access pattern.
2. **Avoid secondary indexes on high-cardinality columns** used frequently.
3. **Never index frequently updated columns** — index maintenance amplifies write cost.
4. **Monitor index build and rebuild** after adding indexes to large tables.
5. **Treat materialized views carefully** — understand repair and consistency implications.
6. **Use ALLOW FILTERING only for debugging**, never as a production query strategy.
7. **For full-text search**, offload to Elasticsearch / OpenSearch rather than stretching Cassandra indexes.

```sql
-- Inspect index definitions
DESCRIBE INDEX users_by_status;
DESCRIBE MATERIALIZED VIEW orders_by_user;
```

## Common Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| Index on `status` for millions of rows | Scatter-gather latency | Table `orders_by_status` |
| Relying on indexes for all filters | Unpredictable performance | Query-first modeling |
| Materialized view for complex transforms | Unsupported / fragile | App dual-write |
| SASI without version validation | Broken upgrades | Confirm support matrix |
| Ignoring index write amplification | Compaction backlog | Fewer indexes, more tables |
