---
title: "Consistency Models"
description: "Strong, eventual, and causal consistency — what they guarantee, where they apply, and how to choose for distributed database systems."
difficulty: advanced
tags: ["consistency", "distributed-systems", "cap-theorem", "replication"]
order: 6
---

# Consistency Models

When data lives on one machine, consistency is straightforward: transactions see the latest committed state. In distributed systems — replicated databases, microservices, caches, and CDNs — consistency becomes a spectrum of guarantees with trade-offs against availability and latency. This guide explains the models that matter for production engineering.

## Why Consistency Models Exist

The **CAP theorem** states that a distributed system cannot simultaneously provide all three of:

- **Consistency** — every read receives the most recent write or an error
- **Availability** — every request receives a non-error response
- **Partition tolerance** — system operates despite network failures between nodes

In practice, partitions happen. You choose between consistency and availability during a partition. Modern systems offer tunable consistency — not a binary choice.

```
         Network partition occurs
                    │
        ┌───────────┴───────────┐
        ▼                       ▼
   Choose CP                 Choose AP
   (consistent,               (available,
    may reject                may return
    requests)                 stale data)
```

## Strong Consistency

**Definition:** After a write completes, all subsequent reads return that write (or a later one). Linearizability is the strongest common guarantee.

### Characteristics

- Reads always reflect the latest committed write
- Behaves like a single copy of data
- Typically requires coordination (consensus, leader-based replication)

```sql
-- Single-node PostgreSQL: strong consistency by default
BEGIN;
UPDATE inventory SET stock = stock - 1 WHERE id = 42;
COMMIT;
-- Next SELECT on same connection sees updated stock immediately
SELECT stock FROM inventory WHERE id = 42;
```

### Distributed Strong Consistency

| System | Mechanism |
|--------|-----------|
| PostgreSQL (single primary) | One writer, synchronous reads from primary |
| CockroachDB / Spanner | Consensus (Raft/Paxos) on every write |
| DynamoDB (strongly consistent read) | Read from leader with quorum |
| etcd / Consul | Raft consensus |

```sql
-- CockroachDB: reads are strongly consistent by default
SELECT * FROM accounts WHERE id = 1;
-- Routed to leaseholder with latest committed version
```

### Real-World Use Cases

- Financial balances and ledger entries
- Inventory reservation during checkout
- Unique constraint enforcement (username registration)
- Distributed locking

### Production Considerations

| Pro | Con |
|-----|-----|
| Simple application logic | Higher latency (coordination overhead) |
| No stale reads | Reduced availability during partitions |
| Correctness for invariants | Lower write throughput |

**Rule of thumb:** Use strong consistency when reading stale data causes user-visible errors or financial loss.

## Eventual Consistency

**Definition:** If no new writes occur, all replicas will eventually converge to the same value. Reads may return stale data in the meantime.

### How It Happens

```
Write to Primary ──► Async replication ──► Replica (lag: 50ms–seconds)
                                              │
User reads replica ◄──────────────────────────┘
                  (may see old value)
```

```sql
-- PostgreSQL: read from async replica
-- Application connects to replica for reporting
SELECT COUNT(*) FROM orders WHERE created_at > now() - interval '1 day';
-- May miss orders committed on primary 200ms ago
```

### Real-World Use Cases

| Use Case | Staleness Tolerance |
|----------|---------------------|
| Social media like counts | Seconds acceptable |
| Product catalog browsing | Minutes acceptable |
| DNS propagation | Minutes to hours |
| CDN cached content | TTL-based |
| Analytics dashboards | Minutes to hours |

### Production Patterns

**1. Read-your-writes consistency**

User should see their own writes immediately, even if others' writes are stale.

```
After write → route user's reads to primary (or session-sticky replica)
Other users → can read from replicas
```

**2. Monotonic reads**

A user never sees time go backward (no reading older data after newer data).

```
Pin user to same replica for session duration
```

**3. Version vectors / timestamps**

```json
{
  "user_id": 42,
  "name": "Alice",
  "_version": 7,
  "_updated_at": "2025-07-16T10:30:00Z"
}
```

Client sends version with updates; server rejects stale writes.

### Handling Staleness in Applications

```python
# After creating a post, read from primary
post = db.primary.execute("INSERT INTO posts ... RETURNING *")

# List feed from replica (stale OK)
feed = db.replica.execute("SELECT * FROM posts ORDER BY created_at DESC")

# User's own post should appear — merge from primary if needed
if post.id not in [p.id for p in feed]:
    feed.insert(0, post)
```

### Production Considerations

- **Monitor replication lag** — alert when lag exceeds SLA.
- **Define staleness budget** — "replicas may lag up to 5 seconds."
- **Conflict resolution** — when two writes happen on different nodes, who wins? Last-write-wins (LWW) is common but lossy.

```sql
-- PostgreSQL: monitor replication lag
SELECT EXTRACT(EPOCH FROM (now() - pg_last_xact_replay_timestamp())) AS lag_seconds;
```

## Causal Consistency

**Definition:** If operation A causally affects operation B (e.g., A is a reply to B), everyone sees A before B. Concurrent operations may be seen in different orders.

Causal consistency sits between strong and eventual — stronger than eventual, weaker than linearizable.

### Causal Relationships

```
User posts message M1          (event A)
User replies to M1 with M2     (event B — causally depends on A)
Another user posts M3          (event C — concurrent with A, B)

Guarantee: all nodes see A before B
No guarantee about order of C relative to A or B
```

### Implementation Mechanisms

| Mechanism | How It Works |
|-----------|--------------|
| Version vectors | Track causal history per replica |
| Logical clocks (Lamport) | Timestamp ordering with causality |
| Chain replication | Ordered delivery through chain |
| Session guarantees | Sticky routing preserves causal order |

### Real-World Use Cases

- **Comment threads** — replies must appear after parent comments
- **Collaborative editing** — Operation Transform (OT) or CRDTs preserve causality
- **Messaging systems** — message ordering within a conversation
- **Shopping cart** — adding item then checking out must see the item

```sql
-- Comment system with parent reference enforces causal structure
CREATE TABLE comments (
    id         BIGSERIAL PRIMARY KEY,
    post_id    BIGINT NOT NULL,
    parent_id  BIGINT REFERENCES comments(id),  -- causal dependency
    body       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Replies (parent_id IS NOT NULL) must be visible after parent
```

### Causal vs. Strong

| Aspect | Causal | Strong (Linearizable) |
|--------|--------|----------------------|
| Global ordering | Partial (causal only) | Total |
| Latency | Lower | Higher |
| Coordination | Per causal group | Global |
| Use case | Social, messaging | Banking, inventory |

## Consistency Model Comparison

| Model | Stale Reads? | Ordering | Latency | Availability |
|-------|-------------|----------|---------|--------------|
| Strong (Linearizable) | Never | Total | Highest | Lower |
| Sequential | Per process | Per process | High | Medium |
| Causal | Possible (non-causal) | Causal chains | Medium | Higher |
| Eventual | Yes | None guaranteed | Lowest | Highest |

## Tunable Consistency in Practice

Many databases let you choose per operation:

### DynamoDB and Cassandra

DynamoDB: `ConsistentRead=True` for strong reads (2x RCU cost). Cassandra: `QUORUM` reads + writes when `R + W > N` for strong-ish consistency.

### Caching and Consistency

Caches add another staleness layer. Use cache-aside with TTL for bounded staleness; invalidate on write (with versioned keys to avoid races). Write-through gives stronger consistency at higher write cost.

## Choosing a Consistency Model

```
Does stale data cause incorrect behavior or financial loss?
├── Yes → Strong consistency (read from primary or quorum)
└── No → Is causal ordering required?
    ├── Yes → Causal consistency (version vectors, sticky sessions)
    └── No → Eventual consistency (replicas, caches, async)
```

### Decision Matrix by Domain

| Domain | Recommended Model | Rationale |
|--------|-------------------|-----------|
| Payment processing | Strong | Money must be exact |
| User profile display | Eventual (seconds) | Name typo for 2s is OK |
| Inventory (high demand) | Strong | Overselling is costly |
| Page view counter | Eventual | Approximate is fine |
| Chat messages | Causal | Replies after parents |
| Search index | Eventual | Index lags source DB |

## Production Monitoring

Monitor replication lag, cache hit ratio, and run synthetic read-after-write tests on critical paths. Alert when replica lag exceeds your staleness budget.

## Edge Cases

- **Split brain:** Two nodes both think they're primary during partition. Use fencing (STONITH) or consensus to prevent dual writes.
- **Last-write-wins data loss:** Two concurrent edits — later timestamp wins, earlier edit silently lost. Use CRDTs or application merge for collaborative data.
- **Read-your-writes across devices:** Session stickiness doesn't help if user switches phone to laptop. Use user-scoped versioning or primary reads after write.
- **Global distribution:** Strong consistency across regions adds 100–300ms latency. Regional strong + cross-region eventual is common.

## Summary

Consistency models define what readers can expect after writers commit. Strong consistency (linearizability) ensures every read sees the latest write — essential for money and inventory. Eventual consistency allows temporary staleness for higher availability and lower latency — suitable for social feeds and analytics. Causal consistency preserves ordering between related operations without global coordination. Production systems mix models: strong for critical paths, eventual for scale. Monitor replication lag, define staleness budgets, and choose per operation when your database allows tunable consistency.
