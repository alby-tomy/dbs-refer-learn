---
title: "Small Scale Database Deployment Best Practices"
description: "Best practices for deploying databases at small scale—single instances, managed services, backups, security, and cost-effective architecture for startups and MVPs."
difficulty: intermediate
tags: ["production", "small-scale", "deployment", "startup"]
order: 2
---

# Small Scale Database Deployment Best Practices

Small scale does not mean careless scale. Startups, MVPs, and internal tools running on a single database instance still need backups, security, monitoring, and a foundation that supports growth. This guide covers pragmatic best practices for deployments handling up to roughly 1 million records and 100 requests per second.

## What Qualifies as "Small Scale"

| Metric | Small Scale Range | Implications |
|--------|-------------------|--------------|
| Data volume | < 10 GB (up to ~50 GB) | Single instance is sufficient |
| Throughput | < 100 RPS (up to ~500 RPS) | No read replicas required |
| Users | < 100K active | Connection pooling optional |
| Team size | 1–5 engineers | Managed services strongly preferred |
| Budget | $0–500/month | Free tiers and small instances |
| Availability target | 99.5% (43 hours downtime/year) | Single-AZ acceptable |

At this scale, your biggest risks are not performance—they are **data loss, security breaches, and operational mistakes**.

## Architecture for Small Scale

### Recommended Default Stack

```
┌─────────────────────────────────────┐
│           Application               │
│     (Vercel, Railway, ECS)          │
├─────────────────────────────────────┤
│                                     │
│  ┌─────────────┐  ┌──────────────┐ │
│  │ PostgreSQL  │  │    Redis     │ │
│  │ (managed)   │  │  (optional)  │ │
│  │             │  │              │ │
│  │ Source of   │  │ Sessions &   │ │
│  │ truth       │  │ cache        │ │
│  └─────────────┘  └──────────────┘ │
│                                     │
└─────────────────────────────────────┘
```

**One database is enough.** Do not add MongoDB, Elasticsearch, and Redis on day one. PostgreSQL handles relational data, JSON, full-text search, and moderate caching needs.

### Managed vs. Self-Hosted

| Factor | Managed (RDS, Supabase, Neon) | Self-Hosted (Docker on VPS) |
|--------|-------------------------------|-------------------------------|
| Setup time | Minutes | Hours to days |
| Patching | Automatic | Your responsibility |
| Backups | Built-in | You configure |
| Monitoring | Basic included | You set up |
| Cost at small scale | $15–50/month | $5–20/month (VPS) |
| Risk for small teams | Low | High |

**Recommendation:** Use managed services until you have a dedicated person for database operations.

### Provider Comparison for Small Scale

| Provider | Free Tier | Paid Starting | Best For |
|----------|-----------|---------------|----------|
| Supabase | 500 MB, 2 projects | $25/month | Full-stack apps with auth |
| Neon | 0.5 GB, branching | $19/month | Serverless PostgreSQL |
| Railway | $5 credit/month | Usage-based | Quick prototypes |
| AWS RDS | 750 hrs/month (12 months) | ~$15/month (db.t3.micro) | AWS-native apps |
| PlanetScale | 5 GB, 1B reads | $39/month | MySQL with branching |
| SQLite (Litestream) | Free | Replication ~$5/month | Edge, embedded, prototypes |

## Database Setup Essentials

### Initial Configuration

```sql
-- PostgreSQL: essential extensions for small projects
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";    -- UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";     -- encryption functions
CREATE EXTENSION IF NOT EXISTS "citext";       -- case-insensitive text

-- Create application role (never use superuser in application)
CREATE ROLE app_user WITH LOGIN PASSWORD 'strong-random-password';
GRANT CONNECT ON DATABASE myapp TO app_user;
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO app_user;
```

```sql
-- PostgreSQL: sensible defaults for small instances
ALTER SYSTEM SET shared_buffers = '256MB';          -- 25% of RAM for 1GB instance
ALTER SYSTEM SET effective_cache_size = '768MB';    -- 75% of RAM
ALTER SYSTEM SET work_mem = '4MB';                  -- per-operation memory
ALTER SYSTEM SET maintenance_work_mem = '64MB';     -- for CREATE INDEX, VACUUM
ALTER SYSTEM SET log_min_duration_statement = 1000; -- log queries > 1 second
ALTER SYSTEM SET statement_timeout = '30s';         -- kill runaway queries
SELECT pg_reload_conf();
```

### Schema Design for Growth

Design your schema to avoid painful migrations later, even at small scale:

```sql
-- Use UUIDs for public-facing IDs (no enumeration attacks)
CREATE TABLE users (
    id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email      CITEXT UNIQUE NOT NULL,
    name       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Use TIMESTAMPTZ (not TIMESTAMP) for timezone-aware dates
-- Use TEXT (not VARCHAR(255)) in PostgreSQL — no performance difference
-- Use BIGINT for IDs if UUIDs are not needed (more efficient indexing)
-- Add created_at/updated_at to every table

-- Index foreign keys and frequently filtered columns
CREATE INDEX idx_orders_user_id ON orders (user_id);
CREATE INDEX idx_orders_created_at ON orders (created_at DESC);
```

### Migration Strategy

```bash
# Use a migration tool from day one
# Options: Flyway, Liquibase, Alembic (Python), Prisma Migrate, golang-migrate

# Example: golang-migrate
migrate create -ext sql -dir migrations -seq create_users_table
migrate -path migrations -database "postgres://..." up
```

```sql
-- migrations/001_create_users_table.up.sql
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email CITEXT UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- migrations/001_create_users_table.down.sql
DROP TABLE IF EXISTS users;
```

**Rules for small-scale migrations:**
- Every schema change is a versioned migration file
- Migrations are forward-only in production (write a new migration to undo)
- Test migrations against a copy of production data before deploying
- Never edit a migration that has been applied to production

## Backup Strategy

At small scale, backups are your disaster recovery plan. Without them, one `DROP TABLE` mistake ends your company.

### The 3-2-1 Rule

- **3** copies of your data
- **2** different storage types
- **1** offsite copy

```
Production DB ──→ Automated daily backup (managed service)
                ──→ Manual pg_dump before major migrations
                ──→ Cross-region backup copy (if available)
```

### Automated Backups

| Provider | Default Backup | Retention | Point-in-Time Recovery |
|----------|---------------|-----------|------------------------|
| AWS RDS | Daily snapshot | 7 days (configurable) | Yes (5-min granularity) |
| Supabase | Daily | 7 days (Pro: 30 days) | Pro plan only |
| Neon | Continuous | 7 days (history) | Yes (branching) |
| Self-hosted | You configure | Your choice | WAL archiving required |

### Manual Backup Before Changes

```bash
# Always backup before major migrations or data operations
pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME \
  --format=custom --compress=9 \
  --file="backup_$(date +%Y%m%d_%H%M%S).dump"

# Verify the backup is restorable (do this monthly!)
pg_restore --list backup_20240115_120000.dump | head -20
```

### Test Your Restores

```bash
# Monthly restore drill (non-negotiable)
createdb restore_test
pg_restore -d restore_test backup_latest.dump
psql restore_test -c "SELECT COUNT(*) FROM users;"
dropdb restore_test
```

**Real-world scenario:** A startup relied on RDS automated backups for six months but never tested a restore. When they needed to recover from accidental data deletion, they discovered their backup retention was set to 0 days (the default was changed during a console experiment). **Lesson:** Verify backup configuration AND test restores.

## Security Essentials

### Network Security

```
Internet → Application Server → Database (private network only)
                                     ↑
                              NO public access
```

- **Never expose your database port to the internet** — use private networking or VPC
- **Use SSL/TLS for all connections** — even within a VPC
- **Rotate credentials quarterly** — use a secrets manager (AWS Secrets Manager, Vault)

```python
# Application: always use SSL
DATABASE_URL = "postgresql://user:pass@host:5432/db?sslmode=require"

# Verify SSL in connection
engine = create_engine(DATABASE_URL, connect_args={"sslmode": "require"})
```

### Application-Level Security

```sql
-- Principle of least privilege
-- Application role: CRUD only, no DDL
CREATE ROLE app_readonly WITH LOGIN PASSWORD '...';
GRANT SELECT ON ALL TABLES IN SCHEMA public TO app_readonly;

-- Never store passwords in plain text
-- Use pgcrypto or application-level bcrypt
INSERT INTO users (email, password_hash)
VALUES ('user@example.com', crypt('user_password', gen_salt('bf', 10)));
```

### SQL Injection Prevention

```python
# ALWAYS use parameterized queries
# WRONG — SQL injection vulnerable
cursor.execute(f"SELECT * FROM users WHERE email = '{email}'")

# RIGHT — parameterized
cursor.execute("SELECT * FROM users WHERE email = %s", (email,))

# RIGHT — ORM
user = session.query(User).filter(User.email == email).first()
```

## Connection Management

Even at small scale, connection management prevents problems as you grow:

```python
# Use connection pooling from the start
# Option 1: Application-level pool (SQLAlchemy, pg pool)
# Option 2: External pooler (PgBouncer) — add when > 50 concurrent connections

# SQLAlchemy pool for small apps
engine = create_engine(
    DATABASE_URL,
    pool_size=5,
    max_overflow=10,
    pool_pre_ping=True,
    pool_recycle=3600,
)
```

```ini
# PgBouncer configuration (when you outgrow app-level pooling)
[databases]
myapp = host=db-host port=5432 dbname=myapp

[pgbouncer]
pool_mode = transaction
max_client_conn = 200
default_pool_size = 20
```

## Monitoring for Small Scale

You do not need Datadog at 100 RPS, but you need the basics:

### Essential Metrics

| Metric | Tool | Alert When |
|--------|------|------------|
| Database uptime | Provider dashboard / UptimeRobot | Down for > 1 minute |
| Disk usage | Provider dashboard | > 80% capacity |
| Connection count | pg_stat_activity / CloudWatch | > 80% of max |
| Slow queries | log_min_duration_statement | Any query > 1 second |
| Backup success | Provider backup logs | Any failed backup |

```sql
-- Simple health check query (run from monitoring)
SELECT
  pg_database_size(current_database()) AS db_size_bytes,
  (SELECT count(*) FROM pg_stat_activity) AS connections,
  (SELECT count(*) FROM pg_stat_activity WHERE state = 'active') AS active_queries,
  NOW() AS checked_at;
```

### Free Monitoring Stack

```
Provider built-in metrics (RDS CloudWatch, Supabase dashboard)
    +
UptimeRobot (free: 50 monitors, 5-min intervals)
    +
Weekly manual review of slow query logs
```

## Performance Tips for Small Scale

### Indexing

```sql
-- Index columns used in WHERE, JOIN, and ORDER BY
CREATE INDEX idx_orders_user_status ON orders (user_id, status);
CREATE INDEX idx_orders_created ON orders (created_at DESC);

-- Use EXPLAIN to verify index usage
EXPLAIN ANALYZE SELECT * FROM orders WHERE user_id = $1 AND status = 'pending';
-- Look for: Index Scan (good) vs. Seq Scan (bad on large tables)
```

### Query Optimization

```sql
-- Select only needed columns
SELECT id, email, name FROM users WHERE id = $1;  -- good
SELECT * FROM users WHERE id = $1;                 -- wasteful

-- Paginate with keyset (not OFFSET for large tables)
SELECT * FROM orders
WHERE user_id = $1 AND created_at < $2
ORDER BY created_at DESC
LIMIT 20;
```

### When to Add Redis

Add Redis when session queries exceed 20% of database load, the same data is queried multiple times per request, or you need sub-50ms response times. Use a simple cache-aside pattern with TTL expiration.

## Deployment Checklist

| Phase | Critical Items |
|-------|----------------|
| Before launch | Managed DB, SSL, least-privilege role, automated backups, migration tool, `statement_timeout`, no public access, connection pooling |
| Before migration | Manual backup verified, tested on staging, rollback script ready |
| Monthly ops | Test restore, review slow queries, check disk/connections, rotate credentials quarterly |

## Common Small-Scale Mistakes

| Mistake | Impact | Fix |
|---------|--------|-----|
| No backups | Company-ending data loss | Enable automated backups day one |
| Database on same server as app | Resource contention, no isolation | Separate managed database |
| Using superuser in application | Security catastrophe if compromised | Create limited application role |
| No migrations tool | Schema drift between environments | Adopt Flyway/Alembic/Prisma on day one |
| Over-engineering (sharding, replicas) | Wasted money and complexity | Single instance until metrics prove need |
| Ignoring connection limits | Random 500 errors under load | Configure pooling early |
| Storing files in database | Bloated backups, slow queries | Use object storage (S3) for files |

## Growth Path: When to Level Up

| Signal | Next Step |
|--------|-----------|
| Disk > 80% capacity | Upgrade instance size or archive old data |
| CPU > 70% sustained | Upgrade instance or optimize queries |
| Read queries > 50% of load | Add read replica |
| Connections frequently maxed | Add PgBouncer connection pooler |
| Need zero-downtime deploys | Multi-AZ instance + blue-green migrations |
| Data > 50 GB | Evaluate partitioning strategy |
| RPS > 500 sustained | Read replicas + caching layer |

## Key Takeaways

- At small scale, managed PostgreSQL is the best default for nearly every application
- Backups and restore testing matter more than performance tuning
- Security basics (SSL, least privilege, no public access) are non-negotiable
- Use a migration tool from day one—schema drift kills small teams
- One well-configured database outperforms a poorly managed multi-database stack
- Monitor disk, connections, and slow queries—these predict problems before they become outages
- Add complexity (Redis, replicas, sharding) only when metrics justify it
