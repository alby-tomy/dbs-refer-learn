---
title: "Schema Design"
description: "Patterns for efficient, cost-effective, and storage-conscious database schemas that scale in production without premature optimization."
difficulty: intermediate
tags: ["schema-design", "data-modeling", "storage", "cost-optimization"]
order: 5
---

# Schema Design

Schema design is the art and science of structuring data so applications are fast, correct, and affordable to operate. A good schema balances normalization, access patterns, storage costs, and operational simplicity. This guide covers practical patterns used in production systems.

## Design Process

Start with requirements, not technology.

```
1. Identify entities and relationships
2. Map read/write access patterns (queries per second, latency targets)
3. Normalize to 3NF as baseline
4. Denormalize or optimize hot paths based on evidence
5. Plan for growth (partitioning, archival)
6. Document invariants and ownership
```

### Access Pattern Worksheet

| Query | Frequency | Latency Target | Columns Needed |
|-------|-----------|----------------|----------------|
| User login by email | 500/s | < 10ms | id, password_hash |
| Order history page | 50/s | < 100ms | order_id, date, total, status |
| Admin revenue report | 1/hour | < 30s | aggregated by day |

Design indexes and table shapes around this matrix — not around entity diagrams alone.

## Primary Key Strategies

### Auto-Increment (SERIAL / BIGINT)

```sql
CREATE TABLE orders (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

| Pros | Cons |
|------|------|
| Compact (8 bytes) | Predictable/enumerable |
| Insert-order clustering (InnoDB) | Single-point ID generation |
| Human-friendly URLs possible | Harder to shard across DBs |

### UUID

```sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE NOT NULL
);
```

| Pros | Cons |
|------|------|
| Globally unique, no coordination | 16 bytes (2x BIGINT) |
| Safe to expose in APIs | Random UUID v4 hurts B-tree insert locality |
| Merge-friendly across shards | Slower index lookups vs integer |

**Production tip:** Use **UUID v7** (time-ordered) for better insert performance when UUIDs are required.

```sql
-- PostgreSQL with pg_uuidv7 extension or application-generated
INSERT INTO events (id, type) VALUES (uuid_generate_v7(), 'click');
```

### Composite Natural Keys

```sql
CREATE TABLE order_items (
    order_id   BIGINT REFERENCES orders(id),
    line_number SMALLINT,
    product_id BIGINT NOT NULL,
    PRIMARY KEY (order_id, line_number)
);
```

Use when the natural key is stable and meaningful. Surrogate keys simplify ORMs and FK references.

## Data Type Selection

Choosing the right type saves storage, improves cache hit rates, and prevents bugs.

| Data | Avoid | Prefer | Savings |
|------|-------|--------|---------|
| Boolean flags | TEXT 'true'/'false' | BOOLEAN | 7+ bytes/row |
| Enumerated status | TEXT | ENUM or SMALLINT + lookup | Variable |
| Timestamps | TIMESTAMP (no TZ) | TIMESTAMPTZ | Correctness |
| Money | FLOAT/REAL | NUMERIC(12,2) or INTEGER cents | Precision |
| Large text | VARCHAR(10000) | TEXT with TOAST | Same storage, clearer intent |
| IP addresses | TEXT | INET (PostgreSQL) | 7 bytes vs variable |

```sql
-- Store money as integer cents — avoids floating point, faster arithmetic
CREATE TABLE invoices (
    id           BIGSERIAL PRIMARY KEY,
    amount_cents BIGINT NOT NULL CHECK (amount_cents >= 0),
    currency     CHAR(3) NOT NULL DEFAULT 'USD'
);
```

### Nullable vs. NOT NULL

```sql
-- Prefer NOT NULL with sensible defaults
CREATE TABLE users (
    id         BIGSERIAL PRIMARY KEY,
    email      TEXT NOT NULL,
    name       TEXT NOT NULL DEFAULT '',
    deleted_at TIMESTAMPTZ  -- NULL means active; intentional nullable
);
```

NULLs complicate indexing, uniqueness, and query logic. Use NULL only when "unknown" or "not applicable" is semantically distinct from any default value.

## Relationship Patterns

### One-to-Many

```sql
CREATE TABLE posts (
    id      BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title   TEXT NOT NULL
);
CREATE INDEX idx_posts_user_id ON posts(user_id);
```

### Many-to-Many

```sql
CREATE TABLE post_tags (
    post_id BIGINT REFERENCES posts(id) ON DELETE CASCADE,
    tag_id  BIGINT REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, tag_id)
);
```

### One-to-One

```sql
-- Split wide or sensitive data
CREATE TABLE users (
    id    BIGSERIAL PRIMARY KEY,
    email TEXT UNIQUE NOT NULL
);

CREATE TABLE user_profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id),
    bio     TEXT,
    avatar_url TEXT
);
```

## Soft Deletes

Add `deleted_at TIMESTAMPTZ` with partial unique index: `CREATE UNIQUE INDEX ... ON users(email) WHERE deleted_at IS NULL`. Every query must filter `WHERE deleted_at IS NULL`.

## Storage-Efficient Patterns

### Vertical Partitioning

Split wide rows into hot and cold columns.

```sql
-- Hot: queried on every request
CREATE TABLE products (
    id    BIGSERIAL PRIMARY KEY,
    sku   TEXT UNIQUE NOT NULL,
    name  TEXT NOT NULL,
    price NUMERIC(12,2) NOT NULL
);

-- Cold: rarely accessed metadata
CREATE TABLE product_metadata (
    product_id BIGINT PRIMARY KEY REFERENCES products(id),
    specs      JSONB,
    manual_url TEXT
);
```

More rows fit in buffer cache when hot columns are narrow.

### Archival and Tiering

```sql
-- Move orders older than 2 years to archive table
CREATE TABLE orders_archive (LIKE orders INCLUDING ALL);

INSERT INTO orders_archive
SELECT * FROM orders WHERE created_at < now() - INTERVAL '2 years';

DELETE FROM orders WHERE created_at < now() - INTERVAL '2 years';
```

Automate with pg_partman, custom cron jobs, or database-native partitioning.

### Table Partitioning

```sql
-- PostgreSQL declarative partitioning by month
CREATE TABLE events (
    id         BIGSERIAL,
    created_at TIMESTAMPTZ NOT NULL,
    payload    JSONB
) PARTITION BY RANGE (created_at);

CREATE TABLE events_2025_06 PARTITION OF events
    FOR VALUES FROM ('2025-06-01') TO ('2025-07-01');

CREATE TABLE events_2025_07 PARTITION OF events
    FOR VALUES FROM ('2025-07-01') TO ('2025-08-01');
```

**Benefits:** Partition pruning (query scans one month, not all history), cheap drops (DROP PARTITION vs DELETE millions of rows), per-partition maintenance.

## Cost-Effective Design

Right-size types, prune unused indexes, partition/archive cold data, and use connection pooling (PgBouncer) to avoid oversized instance tiers. Monitor largest tables with `pg_total_relation_size()`.

## Multi-Tenancy Patterns

| Pattern | Isolation | Cost | Complexity |
|---------|-----------|------|------------|
| Shared table + tenant_id | Low | Lowest | Simple, risk of data leaks |
| Schema per tenant | Medium | Medium | Migration overhead per tenant |
| Database per tenant | High | Highest | Best isolation, ops burden |

```sql
-- Shared table pattern (most common for SaaS)
CREATE TABLE documents (
    id        BIGSERIAL PRIMARY KEY,
    tenant_id UUID NOT NULL,
    title     TEXT NOT NULL
);

CREATE INDEX idx_documents_tenant ON documents(tenant_id);

-- Row-Level Security (PostgreSQL)
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON documents
    USING (tenant_id = current_setting('app.tenant_id')::uuid);
```

**Critical:** Always filter by `tenant_id`. RLS is a safety net, not a substitute for application discipline.

## Audit and Temporal Data

Use history tables with `valid_from`/`valid_to` columns and triggers for SCD Type 2, or append-only `audit_log` with JSONB change payloads for simpler auditing.

## JSON vs. Relational Columns

| Use JSONB When | Use Columns When |
|----------------|------------------|
| Schema varies per row | Schema is stable |
| Rarely queried fields | Filtered/sorted in WHERE |
| External API payloads | Constraints needed (CHECK, FK) |
| Rapid prototyping | Index performance critical |

```sql
-- Hybrid: extract hot fields, keep rest in JSONB
CREATE TABLE events (
    id BIGINT PRIMARY KEY, user_id BIGINT NOT NULL,
    event_type TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now(),
    properties JSONB
);
CREATE INDEX idx_events_type ON events(event_type);
```

## Naming Conventions

Tables: plural nouns. FKs: `referenced_table_id`. Timestamps: `created_at`, `updated_at` (always TIMESTAMPTZ). Document schema in migration comments or dbdocs.

## Migration Safety

Add nullable columns first, backfill in batches, then add `NOT NULL` constraints. For zero-downtime deploys, use expand-contract: add column → dual-write → backfill → switch reads → remove old column.

## Production Checklist

Every FK column indexed. `created_at`/`updated_at` on mutable tables. Constraints at DB level. Archival/partition plan for growth tables. Migrations tested on production-size clones.

## Edge Cases

- **Circular FK dependencies:** Use deferrable constraints or insert in stages.
- **Polymorphic associations:** Prefer concrete FKs or separate junction tables over `entity_type` + `entity_id`.
- **Time zones:** Always `TIMESTAMPTZ`; store UTC, convert in application.
- **Unicode:** Use `TEXT` with UTF-8; normalize emails with `LOWER()` + unique index.

## Summary

Effective schema design starts with access patterns, not diagrams. Choose primary keys deliberately (BIGSERIAL for simplicity, UUID v7 for distribution). Right-size data types to save storage and improve cache efficiency. Partition and archive cold data before it becomes a crisis. Multi-tenancy demands strict isolation patterns. Balance JSON flexibility with relational integrity for queryable fields. Measure storage and IOPS costs early — schema decisions are expensive to reverse at scale.
