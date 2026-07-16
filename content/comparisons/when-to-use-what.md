---
title: "When to Use What Database: A Decision Guide"
description: "A practical decision framework for choosing the right database based on workload, scale, consistency, team skills, and budget."
difficulty: intermediate
tags: ["architecture", "decision-guide", "databases", "selection"]
order: 4
---

# When to Use What Database: A Decision Guide

The database landscape includes dozens of viable options. This guide provides a structured framework for choosing the right database—or combination of databases—for your specific workload. There is no single "best" database, only the best fit for your constraints.

## The Decision Framework

Start with five fundamental questions:

1. **What is the shape of your data?** (relational, document, key-value, graph, time-series)
2. **What are your access patterns?** (reads vs. writes, query complexity, latency requirements)
3. **What consistency guarantees do you need?** (ACID, eventual, tunable)
4. **What is your scale trajectory?** (current volume, growth rate, geographic distribution)
5. **What does your team know?** (operational expertise, existing tooling)

```
                    ┌─────────────────┐
                    │  What problem   │
                    │  are you solving?│
                    └────────┬────────┘
                             │
              ┌──────────────┼──────────────┐
              ▼              ▼              ▼
        ┌──────────┐  ┌──────────┐  ┌──────────┐
        │ Data     │  │ Access   │  │ Consist- │
        │ Shape?   │  │ Pattern? │  │ ency?    │
        └────┬─────┘  └────┬─────┘  └────┬─────┘
             │              │              │
             └──────────────┼──────────────┘
                            ▼
                    ┌───────────────┐
                    │ Shortlist 2-3 │
                    │ candidates    │
                    └───────┬───────┘
                            ▼
                    ┌───────────────┐
                    │ Proof of      │
                    │ concept +     │
                    │ load test     │
                    └───────────────┘
```

## Database Categories at a Glance

| Category | Examples | Best For | Avoid When |
|----------|----------|----------|------------|
| Relational (SQL) | PostgreSQL, MySQL, SQL Server | Structured data, JOINs, ACID, reporting | Schema changes every week, billion-RPS key lookups |
| Document | MongoDB, CouchDB, Cosmos DB | Flexible schemas, nested objects, rapid iteration | Heavy cross-document transactions, complex analytics |
| Key-Value | Redis, DynamoDB, Memcached | Caching, sessions, simple lookups, queues | Complex queries, relationships, reporting |
| Wide-Column | Cassandra, ScyllaDB, HBase | Write-heavy, time-series at scale, append logs | Ad hoc queries, low-latency reads on cold data |
| Graph | Neo4j, Neptune, ArangoDB | Relationship traversal, recommendations, fraud | Simple CRUD, tabular reporting |
| Time-Series | TimescaleDB, InfluxDB, QuestDB | Metrics, IoT, monitoring, financial ticks | General-purpose application data |
| Search | Elasticsearch, Meilisearch | Full-text search, log analytics, faceted browse | Primary data store, ACID transactions |
| Vector | pgvector, Pinecone, Weaviate | AI embeddings, semantic search, RAG | Traditional tabular or document storage |

## Decision Trees by Use Case

### Use Case: User Authentication and Profiles

**Data shape:** Structured (email, password hash, profile fields)
**Access pattern:** Read by ID/email, infrequent updates
**Consistency:** Strong (password changes must be atomic)

| Option | Verdict | Why |
|--------|---------|-----|
| PostgreSQL | Recommended | ACID, unique constraints, mature auth patterns |
| MySQL | Good | Same benefits, simpler for basic profiles |
| MongoDB | Acceptable | Works but adds little value over SQL |
| Redis | Wrong | Not a primary store for user data |

```sql
-- PostgreSQL: user table with proper constraints
CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email         CITEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TIMESTAMPTZ DEFAULT NOW(),
    last_login    TIMESTAMPTZ
);
CREATE INDEX idx_users_email ON users (email);
```

### Use Case: E-Commerce Product Catalog

**Data shape:** Semi-structured (varying attributes per category)
**Access pattern:** Read-heavy, filter by category/price/attributes
**Consistency:** Eventual acceptable for catalog; strong for inventory

| Option | Verdict | Why |
|--------|---------|-----|
| MongoDB | Recommended | Flexible schema per product category |
| PostgreSQL + JSONB | Recommended | Relational + flexible attributes in one DB |
| Elasticsearch | Complement | Full-text search and faceted filtering |
| Redis | Complement | Cache hot products |

```javascript
// MongoDB: product with category-specific attributes
{
  "sku": "ELEC-001",
  "name": "4K Monitor",
  "category": "electronics",
  "price": 449.99,
  "attributes": {
    "screen_size": 27,
    "resolution": "3840x2160",
    "panel_type": "IPS",
    "refresh_rate": 144
  }
}
```

### Use Case: Order Processing and Payments

**Data shape:** Highly structured, relational
**Access pattern:** Write-heavy during checkout, read for status/history
**Consistency:** ACID mandatory

| Option | Verdict | Why |
|--------|---------|-----|
| PostgreSQL | Strongly recommended | ACID, constraints, audit trails |
| MySQL | Good | Proven in commerce (Shopify uses it) |
| MongoDB | Risky | Multi-document transactions add complexity |
| DynamoDB | Conditional | At scale with careful design; not default |

```sql
-- Order processing requires transactional guarantees
BEGIN;
  INSERT INTO orders (customer_id, total) VALUES ($1, $2) RETURNING id;
  INSERT INTO order_items (order_id, product_id, qty, price) VALUES ...;
  UPDATE inventory SET qty = qty - $3 WHERE product_id = $4 AND qty >= $3;
  INSERT INTO payments (order_id, amount, status) VALUES ($5, $2, 'captured');
COMMIT;
```

### Use Case: Real-Time Analytics Dashboard

**Data shape:** Time-series events, aggregations
**Access pattern:** Write stream + periodic aggregation reads
**Consistency:** Eventual acceptable

| Option | Verdict | Why |
|--------|---------|-----|
| TimescaleDB | Recommended | SQL interface + time-series optimization |
| ClickHouse | Recommended | Column-oriented, extremely fast aggregations |
| InfluxDB | Good | Purpose-built for metrics |
| PostgreSQL alone | Acceptable | Until volume exceeds single-node capacity |

### Use Case: Session and Cache Storage

**Data shape:** Key-value, ephemeral
**Access pattern:** O(1) reads/writes, TTL expiration
**Consistency:** Eventual acceptable

| Option | Verdict | Why |
|--------|---------|-----|
| Redis | Strongly recommended | Sub-ms latency, TTL, data structures |
| Memcached | Good | Pure caching, simpler than Redis |
| PostgreSQL | Wrong | Too slow and resource-heavy for caching |
| DynamoDB | Conditional | Serverless apps already on AWS |

```python
# Redis: session with automatic expiration
import redis

r = redis.Redis(deadcode_response=True)
r.setex(f"session:{token}", 3600, json.dumps({
    "user_id": "usr_42",
    "roles": ["admin"],
    "tenant": "acme"
}))
```

### Use Case: Social Graph and Recommendations

**Data shape:** Nodes (users) and edges (follows, likes)
**Access pattern:** Traversal queries (friends of friends, recommendations)
**Consistency:** Eventual acceptable for social features

| Option | Verdict | Why |
|--------|---------|-----|
| Neo4j | Recommended | Native graph traversal, Cypher query language |
| PostgreSQL + recursive CTEs | Acceptable | Works for shallow graphs (< 3 hops) |
| MongoDB | Poor | `$graphLookup` is slow at depth |
| Redis | Complement | Cache hot social feeds |

```cypher
// Neo4j: friends-of-friends recommendation
MATCH (user:User {id: $userId})-[:FOLLOWS]->(friend)-[:FOLLOWS]->(fof)
WHERE NOT (user)-[:FOLLOWS]->(fof) AND user <> fof
RETURN fof.id, COUNT(*) AS mutualFriends
ORDER BY mutualFriends DESC
LIMIT 10;
```

### Use Case: IoT Sensor Ingestion

**Data shape:** Time-stamped measurements, high cardinality
**Access pattern:** Massive write throughput, range queries by time/device
**Consistency:** Eventual acceptable

| Option | Verdict | Why |
|--------|---------|-----|
| TimescaleDB | Recommended | SQL analytics on time-series data |
| Cassandra | Good | Write-optimized, proven at IoT scale |
| InfluxDB | Good | Purpose-built, efficient storage |
| PostgreSQL alone | Wrong | Will not handle millions of writes/sec |

## Scale-Based Recommendations

### Small Scale (< 1M records, < 100 RPS)

| Priority | Recommendation |
|----------|----------------|
| Simplicity | Single PostgreSQL instance |
| Speed to market | SQLite for prototypes, PostgreSQL for production |
| Budget | Free tier managed PostgreSQL (Supabase, Neon, RDS free tier) |

At this scale, **do not** introduce Redis, Elasticsearch, or sharding. A well-indexed PostgreSQL handles everything.

### Medium Scale (1M–100M records, 100–10K RPS)

| Priority | Recommendation |
|----------|----------------|
| Read scaling | PostgreSQL + read replicas + Redis cache |
| Search | Add Elasticsearch or PostgreSQL full-text |
| Write scaling | Connection pooling (PgBouncer), query optimization |
| Background jobs | Redis or dedicated queue (SQS, RabbitMQ) |

### Large Scale (100M+ records, 10K+ RPS)

| Priority | Recommendation |
|----------|----------------|
| Write scaling | Sharding (Citus, Vitess) or purpose-built (Cassandra, DynamoDB) |
| Global distribution | Multi-region replicas or Cosmos DB / Spanner |
| Analytics | Separate OLAP system (ClickHouse, BigQuery, Snowflake) |
| Caching | Multi-layer cache (CDN → Redis → DB) |

## Team and Operational Considerations

| Factor | Favor SQL | Favor NoSQL |
|--------|-----------|-------------|
| Team SQL experience | Deep | None |
| DevOps capacity | Limited (use managed) | Strong (self-host Cassandra) |
| Hiring market | Larger talent pool | Smaller, specialized |
| Existing tooling | BI tools expect SQL | Custom dashboards |
| Compliance requirements | Audit trails, RLS | Varies by product |

**Rule of thumb:** Choose the database your team can operate confidently in production. A well-tuned MySQL beats a poorly managed Cassandra every time.

## Budget Considerations

| Budget Tier | Recommended Stack |
|-------------|-------------------|
| $0–50/month | Supabase/Neon PostgreSQL, SQLite, Upstash Redis |
| $50–500/month | RDS PostgreSQL + ElastiCache Redis |
| $500–5000/month | RDS Multi-AZ + replicas + Elasticsearch |
| $5000+/month | Aurora/AlloyDB, dedicated clusters, multi-region |

Hidden costs to plan for:
- **Egress fees** — cross-AZ and cross-region data transfer
- **Backup storage** — grows with data and retention period
- **Monitoring** — Datadog, New Relic, or CloudWatch costs
- **Engineering time** — operational burden of self-hosted databases

## Common Anti-Patterns

### 1. Resume-Driven Development

Choosing Cassandra because it is impressive, not because you have Cassandra-scale problems.

**Fix:** Start with PostgreSQL. Migrate when metrics prove you need to.

### 2. Single Database for Everything

Storing sessions, search indexes, analytics, and transactional data in one PostgreSQL instance.

**Fix:** Use polyglot persistence — right tool for each job.

### 3. Premature Sharding

Sharding at 1 million rows because "we might scale someday."

**Fix:** Vertical scaling and read replicas handle 10–100x more than most teams expect.

### 4. Ignoring Operational Cost

Choosing self-hosted MongoDB sharded cluster with a two-person team.

**Fix:** Use managed services (Atlas, RDS) until you have dedicated DBA/DevOps capacity.

### 5. Skipping the Proof of Concept

Choosing a database from a comparison article without testing your actual queries.

**Fix:** Build a PoC with production-like data volume and query patterns. Load test before committing.

## The Polyglot Persistence Pattern

Modern applications rarely use one database. A typical production stack:

```
┌─────────────────────────────────────────────────┐
│                  Application                     │
├─────────┬──────────┬──────────┬─────────────────┤
│PostgreSQL│  Redis   │Elastic-  │  S3 / Object   │
│(orders,  │(sessions,│ search   │  Storage       │
│ users,   │ cache,   │(product  │(images,        │
│payments) │ queues)  │ search)  │ exports)       │
└─────────┴──────────┴──────────┴─────────────────┘
```

| Layer | Database | Responsibility |
|-------|----------|----------------|
| Source of truth | PostgreSQL | Transactions, relationships, integrity |
| Speed layer | Redis | Sessions, hot data cache, rate limiting |
| Search layer | Elasticsearch | Full-text search, faceted navigation |
| Analytics layer | ClickHouse/BigQuery | Reporting, dashboards, ML features |
| File layer | S3/GCS | Blobs, backups, data lake |

## Quick Reference: Choose This Database If...

| Requirement | Database |
|-------------|----------|
| Default choice for new projects | PostgreSQL |
| Simple web app, PHP/WordPress | MySQL |
| Flexible schema, rapid prototyping | MongoDB |
| Sub-millisecond reads, caching | Redis |
| Global distribution on Azure | Cosmos DB |
| Serverless on AWS | DynamoDB |
| Graph traversal | Neo4j |
| Time-series metrics | TimescaleDB |
| Full-text search | Elasticsearch |
| AI/ML vector search | pgvector or Pinecone |
| Financial transactions | PostgreSQL |
| Write-heavy event log | Kafka + ClickHouse |
| Multi-cloud requirement | PostgreSQL (managed anywhere) |

## Key Takeaways

- Start with your data shape and access patterns, not vendor marketing
- PostgreSQL is the best default for most applications in 2024+
- Use multiple databases (polyglot persistence) when workloads have distinct characteristics
- Scale decisions should be driven by metrics, not speculation
- Team expertise and operational capacity matter as much as technical features
- Always proof-of-concept with production-like data before committing
- The cheapest database is the one your team can operate reliably
