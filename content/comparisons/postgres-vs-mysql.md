---
title: "PostgreSQL vs MySQL: Detailed Comparison"
description: "Deep dive into PostgreSQL and MySQL differences in features, performance, replication, extensions, and production deployment."
difficulty: intermediate
tags: ["postgresql", "mysql", "sql", "comparison"]
order: 2
---

# PostgreSQL vs MySQL: Detailed Comparison

PostgreSQL and MySQL are the two most popular open-source relational databases. Both are battle-tested, well-supported, and available as managed services on every major cloud. Despite surface similarities (SQL, ACID, replication), they differ significantly in philosophy, feature set, and optimal use cases.

## At a Glance

| Feature | PostgreSQL | MySQL |
|---------|------------|-------|
| License | PostgreSQL License (permissive) | GPL (with commercial Oracle options) |
| Default engine | Single unified storage engine | InnoDB (default), MyISAM (legacy) |
| SQL standard compliance | Very high | Moderate |
| JSON support | Native `jsonb` with indexing | `JSON` type (functional indexes in 8.0+) |
| Full-text search | Built-in (`tsvector`, GIN indexes) | `FULLTEXT` indexes (InnoDB since 5.6) |
| Window functions | Full support | Full support (8.0+) |
| CTEs / recursive queries | Full support | Full support (8.0+) |
| Extensions | Rich ecosystem (PostGIS, pgvector, TimescaleDB) | Limited plugin architecture |
| Replication | Streaming, logical, synchronous | Async binlog, Group Replication |
| Typical sweet spot | Complex queries, data integrity, extensions | Read-heavy web apps, simplicity |

## Architecture and Philosophy

### PostgreSQL: The Object-Relational Purist

PostgreSQL treats the database as a comprehensive data platform. It prioritizes correctness, extensibility, and SQL standards compliance. Every feature—from custom types to procedural languages—is designed to be composable.

```sql
-- PostgreSQL: custom types, arrays, and rich constraints
CREATE TYPE mood AS ENUM ('happy', 'sad', 'neutral');

CREATE TABLE posts (
    id         BIGSERIAL PRIMARY KEY,
    title      TEXT NOT NULL,
    tags       TEXT[] DEFAULT '{}',
    mood       mood DEFAULT 'neutral',
    metadata   JSONB DEFAULT '{}',
    search_vec TSVECTOR,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_posts_tags ON posts USING GIN (tags);
CREATE INDEX idx_posts_metadata ON posts USING GIN (metadata);
CREATE INDEX idx_posts_search ON posts USING GIN (search_vec);
```

### MySQL: The Pragmatic Workhorse

MySQL optimizes for simplicity and read performance. It has historically prioritized speed and ease of setup over strict SQL compliance. Modern MySQL (8.0+) has closed many feature gaps, but architectural differences remain.

```sql
-- MySQL: straightforward table definition
CREATE TABLE posts (
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    title      VARCHAR(255) NOT NULL,
    tags       JSON,
    mood       ENUM('happy', 'sad', 'neutral') DEFAULT 'neutral',
    metadata   JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FULLTEXT INDEX ft_title (title)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

## Data Types and JSON

PostgreSQL's `jsonb` (binary JSON) is a first-class citizen with GIN indexing, containment operators, and path queries. This makes it viable as a primary data store for semi-structured workloads without leaving SQL.

```sql
-- PostgreSQL jsonb: powerful querying and indexing
SELECT title, metadata->>'author' AS author
FROM posts
WHERE metadata @> '{"featured": true}'
  AND metadata->'stats'->>'views'::int > 1000;

-- Partial index on JSON field
CREATE INDEX idx_featured ON posts ((metadata->>'featured'))
WHERE metadata->>'featured' = 'true';
```

MySQL's JSON support improved significantly in 8.0 with functional indexes, but the ergonomics differ:

```sql
-- MySQL JSON: functional index and extraction
SELECT title, JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.author')) AS author
FROM posts
WHERE JSON_EXTRACT(metadata, '$.featured') = true;

CREATE INDEX idx_featured ON posts ((CAST(metadata->>'$.featured' AS CHAR(5))));
```

| JSON Capability | PostgreSQL | MySQL |
|-----------------|------------|-------|
| Binary storage | `jsonb` (efficient) | Binary JSON format |
| Indexing | GIN, expression indexes | Functional indexes (8.0+) |
| Containment queries | `@>`, `?`, `?&` operators | `JSON_CONTAINS()` |
| Update in place | `jsonb_set()`, `\|\|` merge | `JSON_SET()`, `JSON_MERGE_PATCH()` |

## Concurrency and Locking

### PostgreSQL: MVCC Without Read Locks

PostgreSQL uses Multi-Version Concurrency Control (MVCC). Readers never block writers and writers never block readers. However, UPDATE operations create new row versions, leading to table bloat that requires `VACUUM`.

```sql
-- PostgreSQL: row-level locking modes
BEGIN;
SELECT * FROM accounts WHERE id = 1 FOR UPDATE;           -- exclusive row lock
SELECT * FROM accounts WHERE id = 2 FOR UPDATE SKIP LOCKED; -- skip locked rows
COMMIT;
```

### MySQL (InnoDB): MVCC with Gap Locks

InnoDB also uses MVCC but implements gap locks and next-key locks to prevent phantom reads at higher isolation levels. This can cause unexpected lock contention in high-concurrency workloads.

```sql
-- MySQL: isolation level affects locking behavior
SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ;
BEGIN;
SELECT * FROM accounts WHERE id = 1 FOR UPDATE;
-- InnoDB may lock gaps around matching index records
COMMIT;
```

| Isolation Level | PostgreSQL Behavior | MySQL (InnoDB) Behavior |
|-----------------|--------------------|-----------------------|
| Read Uncommitted | Treated as Read Committed | Dirty reads possible |
| Read Committed | No phantom reads | No phantom reads |
| Repeatable Read | No phantom reads (MVCC) | Gap locks prevent phantoms |
| Serializable | Full serialization | Full serialization |

## Performance Characteristics

### Read-Heavy Web Applications

MySQL historically excelled at simple read queries—`SELECT * FROM posts WHERE id = ?`—especially with query cache (removed in 8.0) and mature read replica tooling. For a typical CRUD web application, MySQL performs excellently with proper indexing.

### Complex Analytical Queries

PostgreSQL's query planner handles complex JOINs, subqueries, CTEs, and window functions more robustly. For reporting, geospatial queries (PostGIS), or full-text search without external tools, PostgreSQL has a clear advantage.

```sql
-- PostgreSQL: window functions for ranking
SELECT
    department,
    employee_name,
    salary,
    RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS dept_rank,
    salary - AVG(salary) OVER (PARTITION BY department) AS diff_from_avg
FROM employees;
```

### Write-Heavy Workloads

Both handle writes well with proper tuning. PostgreSQL requires attention to `VACUUM` and autovacuum settings. MySQL requires InnoDB buffer pool sizing and log file configuration.

## Replication and High Availability

### PostgreSQL Replication

```bash
# Streaming replication setup (simplified)
# On primary: configure wal_level = replica, create replication slot
# On standby:
pg_basebackup -h primary-host -D /var/lib/postgresql/data -U replicator -P -R
```

| Replication Type | PostgreSQL | MySQL |
|------------------|------------|-------|
| Async streaming | Built-in | Binlog replication |
| Synchronous | `synchronous_standby_names` | Group Replication |
| Logical replication | Native (table-level) | Not native (use Debezium/Maxwell) |
| Auto failover | Patroni, repmgr, cloud-managed | Orchestrator, InnoDB Cluster, cloud-managed |
| Read replicas | Hot standby | Async replicas |

### Logical Replication Use Case

PostgreSQL logical replication enables zero-downtime migrations, selective table replication, and change data capture:

```sql
-- PostgreSQL: logical replication for CDC
CREATE PUBLICATION app_changes FOR TABLE orders, customers;
-- Subscriber creates subscription to publication
CREATE SUBSCRIPTION app_sub CONNECTION 'host=primary dbname=app' PUBLICATION app_changes;
```

## Extensions and Ecosystem

PostgreSQL's extension system is a major differentiator:

| Extension | Purpose |
|-----------|---------|
| PostGIS | Geospatial queries and indexing |
| pgvector | Vector similarity search for AI/ML |
| TimescaleDB | Time-series data hypertables |
| pg_cron | Scheduled jobs inside the database |
| citus | Distributed/sharded PostgreSQL |
| pg_stat_statements | Query performance monitoring |

MySQL plugins exist but are far less common in production. Most MySQL extensions are vendor-specific (Oracle MySQL Enterprise) rather than community-driven.

## Security Features

| Security Feature | PostgreSQL | MySQL |
|------------------|------------|-------|
| Row-level security | Native policies | Not native (views as workaround) |
| Column encryption | pgcrypto extension | AES_ENCRYPT functions |
| SSL connections | Full support | Full support |
| Role-based access | Granular roles and grants | User/privilege model |
| Audit logging | pgaudit extension | Enterprise audit plugin |

```sql
-- PostgreSQL row-level security
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON documents
    USING (tenant_id = current_setting('app.tenant_id')::int);
```

## Real-World Scenarios

### Scenario 1: SaaS Application with Multi-Tenancy

**Choose PostgreSQL** when you need row-level security, JSONB for flexible tenant configurations, and complex reporting across tenants. Citus extension scales horizontally when tenant count grows.

**Choose MySQL** when your schema is simple, reads dominate, and your team has deep MySQL operational experience. Application-level tenant isolation is straightforward with a `tenant_id` column.

### Scenario 2: Geospatial Application

**Choose PostgreSQL** with PostGIS — it is the industry standard for geospatial SQL. MySQL has spatial types but lacks PostGIS's maturity, indexing strategies, and function library.

### Scenario 3: AI/ML Feature Store

**Choose PostgreSQL** with pgvector for embedding storage and similarity search. MySQL has no equivalent native extension.

### Scenario 4: WordPress or PHP CMS

**Choose MySQL** — the entire ecosystem (WordPress, Drupal, Joomla) is built around MySQL. Hosting providers optimize for this stack.

### Scenario 5: Financial Ledger

**Choose PostgreSQL** — stricter data integrity, better handling of complex constraints, serializable isolation, and logical replication for audit trails.

## Managed Cloud Offerings

| Provider | PostgreSQL | MySQL |
|----------|------------|-------|
| AWS | RDS, Aurora PostgreSQL | RDS, Aurora MySQL |
| Azure | Azure Database for PostgreSQL | Azure Database for MySQL |
| GCP | Cloud SQL, AlloyDB | Cloud SQL |
| Supabase | Managed PostgreSQL (built on it) | N/A |
| PlanetScale | N/A | Serverless MySQL (Vitess) |

Aurora and AlloyDB blur the lines by reimplementing storage layers while maintaining wire-protocol compatibility.

## When to Choose PostgreSQL

- Complex queries with JOINs, CTEs, window functions, and aggregations
- JSON/document workloads that still need relational guarantees
- Geospatial, full-text search, or vector similarity requirements
- Strict data integrity with CHECK constraints, custom types, and RLS
- Need for logical replication or change data capture
- Extensions like PostGIS, pgvector, or TimescaleDB are relevant

## When to Choose MySQL

- Simple CRUD web application with predictable query patterns
- Team has extensive MySQL experience and existing tooling
- Read-heavy workload with many replicas
- Hosting on platforms optimized for MySQL (shared hosting, WordPress)
- PlanetScale/Vitess sharding for serverless MySQL at scale
- Existing application ecosystem requires MySQL (compatibility)

## When NOT to Choose Either

- **Pure key-value caching** — use Redis
- **Time-series at IoT scale without SQL** — consider InfluxDB or TimescaleDB
- **Global active-active with conflict resolution** — consider CockroachDB or Spanner
- **Graph traversal** — consider Neo4j or Neptune

## Migration Between PostgreSQL and MySQL

Cross-migration is painful due to:

1. **Data type differences** — `SERIAL` vs `AUTO_INCREMENT`, `BOOLEAN` vs `TINYINT(1)`, `TEXT` vs `VARCHAR`
2. **SQL dialect differences** — `LIMIT/OFFSET` vs `LIMIT`, string concatenation (`||` vs `CONCAT()`)
3. **Constraint syntax** — CHECK constraints, ENUM handling, default expressions
4. **Stored procedures** — PL/pgSQL vs MySQL stored procedure language

Tools like `pgloader` (MySQL → PostgreSQL) and AWS DMS help, but always plan for application code changes.

## Key Takeaways

- PostgreSQL is the more feature-rich, standards-compliant, and extensible database
- MySQL is the more straightforward choice for simple, read-heavy web applications
- Both are production-ready with excellent managed cloud options
- PostgreSQL wins on complex queries, extensions, and data integrity
- MySQL wins on ecosystem familiarity, simplicity, and read-replica patterns
- For new projects without strong constraints, PostgreSQL is the default recommendation in 2024+
