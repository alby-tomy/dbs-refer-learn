---
title: "PostgreSQL Overview"
description: "Introduction to PostgreSQL architecture, data types, and core concepts for getting started in production."
difficulty: beginner
tags: ["postgresql", "overview"]
order: 1
---

# PostgreSQL Overview

PostgreSQL is an open-source, object-relational database management system (ORDBMS) known for standards compliance, extensibility, and strong transactional guarantees. It powers everything from small applications to multi-terabyte analytical workloads.

## Why PostgreSQL?

- **ACID compliance** with full MVCC (Multi-Version Concurrency Control)
- **Rich data types**: JSONB, arrays, UUID, geometric types, ranges, and custom types
- **Extensibility**: custom functions, operators, and extensions (PostGIS, pgvector, TimescaleDB)
- **Mature ecosystem**: replication, partitioning, logical decoding, and foreign data wrappers

## Architecture Basics

PostgreSQL uses a **process-per-connection** model. Each client connection spawns a backend process. Key components:

| Component | Role |
|-----------|------|
| Postmaster | Parent process; accepts connections and forks backends |
| Shared buffers | In-memory cache of data pages |
| WAL (Write-Ahead Log) | Durability layer; all changes logged before commit |
| Background workers | Autovacuum, checkpointer, WAL writer |

```sql
-- Check your PostgreSQL version and key settings
SELECT version();
SHOW shared_buffers;
SHOW max_connections;
SHOW wal_level;
```

## Connecting and Basic Operations

```sql
-- Create a database and schema
CREATE DATABASE app_production;
\c app_production

CREATE SCHEMA analytics;
SET search_path TO analytics, public;
```

```sql
-- Create a table with common production types
CREATE TABLE users (
    id          BIGSERIAL PRIMARY KEY,
    email       VARCHAR(255) NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    metadata    JSONB DEFAULT '{}',
    tags        TEXT[],
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_users_email ON users (email);
CREATE INDEX idx_users_metadata ON users USING GIN (metadata);
```

## Core Data Types

| Category | Types | Notes |
|----------|-------|-------|
| Numeric | `INTEGER`, `BIGINT`, `NUMERIC(p,s)`, `REAL` | Use `NUMERIC` for money; avoid `FLOAT` for currency |
| Text | `TEXT`, `VARCHAR(n)`, `CHAR(n)` | `TEXT` and `VARCHAR` perform identically in PostgreSQL |
| Date/Time | `DATE`, `TIME`, `TIMESTAMP`, `TIMESTAMPTZ` | Always prefer `TIMESTAMPTZ` for application timestamps |
| Boolean | `BOOLEAN` | Accepts `TRUE`, `FALSE`, `NULL` |
| UUID | `UUID` | Use `gen_random_uuid()` (requires `pgcrypto` or PG 13+) |
| JSON | `JSON`, `JSONB` | `JSONB` is binary, indexable, and preferred for querying |

```sql
-- UUID primary keys (common in distributed systems)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE orders (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    BIGINT NOT NULL REFERENCES users(id),
    total      NUMERIC(12, 2) NOT NULL CHECK (total >= 0),
    status     TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'paid', 'shipped', 'cancelled'))
);
```

## Roles, Permissions, and Security

```sql
-- Principle of least privilege
CREATE ROLE app_readonly NOLOGIN;
GRANT CONNECT ON DATABASE app_production TO app_readonly;
GRANT USAGE ON SCHEMA analytics TO app_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO app_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA analytics
    GRANT SELECT ON TABLES TO app_readonly;

CREATE ROLE app_writer LOGIN PASSWORD 'use-a-secret-manager';
GRANT app_readonly TO app_writer;
GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA analytics TO app_writer;
```

**Production tip:** Never use the `postgres` superuser for application connections. Use connection pooling (PgBouncer) and rotate credentials via your secrets manager.

## Constraints and Data Integrity

```sql
CREATE TABLE order_items (
    id         BIGSERIAL PRIMARY KEY,
    order_id   UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id BIGINT NOT NULL,
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    UNIQUE (order_id, product_id)
);
```

Foreign keys enforce referential integrity. `ON DELETE CASCADE` removes child rows automatically — use deliberately, as cascading deletes can surprise you at scale.

## Useful System Catalog Queries

```sql
-- List all tables in current schema
SELECT schemaname, tablename, tableowner
FROM pg_tables
WHERE schemaname NOT IN ('pg_catalog', 'information_schema')
ORDER BY schemaname, tablename;

-- Table sizes
SELECT
    relname AS table_name,
    pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_catalog.pg_statio_user_tables
ORDER BY pg_total_relation_size(relid) DESC
LIMIT 20;

-- Active connections
SELECT pid, usename, application_name, client_addr, state, query
FROM pg_stat_activity
WHERE datname = current_database()
  AND pid <> pg_backend_pid();
```

## Extensions

PostgreSQL's extension system is a major differentiator:

```sql
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;  -- query performance tracking
CREATE EXTENSION IF NOT EXISTS citext;              -- case-insensitive text
```

Enable `pg_stat_statements` in production — it is essential for query performance analysis.

## Configuration Essentials

Key parameters in `postgresql.conf`:

| Parameter | Recommendation |
|-----------|----------------|
| `shared_buffers` | 25% of RAM (up to ~8 GB on dedicated servers) |
| `effective_cache_size` | 50–75% of total RAM |
| `work_mem` | 4–64 MB per operation; beware of `work_mem × active queries` |
| `maintenance_work_mem` | 256 MB–2 GB for index builds and vacuum |
| `max_connections` | Keep low; use PgBouncer for pooling |
| `log_min_duration_statement` | Set to 500ms–1s to catch slow queries |

## Edge Cases and Gotchas

1. **Serial vs. identity columns:** Prefer `GENERATED ALWAYS AS IDENTITY` over `SERIAL` in new schemas (SQL standard).

```sql
CREATE TABLE events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_type TEXT NOT NULL
);
```

2. **Case sensitivity:** Unquoted identifiers are folded to lowercase. `"UserId"` and `userid` are different.

3. **NULL semantics:** `NULL = NULL` is `NULL`, not `TRUE`. Use `IS NOT DISTINCT FROM` for null-safe equality.

```sql
SELECT * FROM users WHERE email IS NOT DISTINCT FROM NULL;  -- matches NULL emails
```

4. **Timezone handling:** `TIMESTAMP WITHOUT TIME ZONE` stores exactly what you give it — no conversion. Applications should store UTC in `TIMESTAMPTZ`.

5. **Connection limits:** Each connection consumes ~5–10 MB of RAM. A misconfigured `max_connections = 500` can exhaust memory quickly.

## Local Development Quick Start

```bash
# Docker
docker run -d --name pg-dev \
  -e POSTGRES_PASSWORD=devpassword \
  -e POSTGRES_DB=app_dev \
  -p 5432:5432 \
  postgres:16

# Connect
psql -h localhost -U postgres -d app_dev
```

## Next Steps

With the fundamentals in place, move on to **Queries** for SELECT, JOINs, CTEs, and window functions; then **Indexing** for performance-critical access patterns.
