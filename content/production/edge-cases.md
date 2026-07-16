---
title: "Production Edge Cases: What Breaks in the Real World"
description: "Critical production database edge cases including connection pool exhaustion, timeouts, deadlocks, data corruption, and split-brain scenarios."
difficulty: expert
tags: ["production", "edge-cases", "reliability", "troubleshooting"]
order: 1
---

# Production Edge Cases: What Breaks in the Real World

Textbooks teach ideal database behavior. Production teaches you what happens when ideal conditions fail. This guide covers the edge cases that cause outages, data loss, and 3 AM pages—connection pool exhaustion, timeout cascades, deadlocks, silent data corruption, and split-brain scenarios.

## Connection Pool Exhaustion

Connection pools reuse database connections to avoid the overhead of establishing new ones (TCP handshake, authentication, memory allocation). When pools are misconfigured, your application stops accepting requests even though the database is healthy.

### How It Happens

```
Application (100 threads) → Pool (max 20 connections) → Database (max 100 connections)
                                    ↑
                            80 threads waiting
                            → timeout → 500 errors
```

Common triggers:
- Pool size too small for concurrent request volume
- Connections leaked (not returned to pool after exceptions)
- Long-running queries hold connections for minutes
- Missing connection timeout causes threads to wait forever
- Multiple application instances each opening max connections

### Symptoms

```
ERROR: remaining connection slots are reserved for non-replication superuser connections
HikariPool-1 - Connection is not available, request timed out after 30000ms
FATAL: too many connections for role "app_user"
```

### Diagnosis

```sql
-- PostgreSQL: see who is connected and what they are doing
SELECT pid, usename, application_name, client_addr,
       state, query_start, now() - query_start AS duration,
       LEFT(query, 80) AS query_preview
FROM pg_stat_activity
WHERE state != 'idle'
ORDER BY duration DESC;

-- Count connections by application
SELECT application_name, state, COUNT(*)
FROM pg_stat_activity
GROUP BY application_name, state
ORDER BY count DESC;
```

```sql
-- MySQL: SHOW PROCESSLIST; SHOW STATUS LIKE 'Threads_connected';
```

### Prevention and Fix

```python
# Python: proper pool configuration with SQLAlchemy
from sqlalchemy import create_engine
from sqlalchemy.pool import QueuePool

engine = create_engine(
    "postgresql://user:pass@host/db",
    poolclass=QueuePool,
    pool_size=10,           # steady-state connections
    max_overflow=20,        # burst capacity
    pool_timeout=30,        # fail fast, don't hang forever
    pool_recycle=1800,      # recycle connections every 30 min
    pool_pre_ping=True,     # verify connection before use
)
```

```javascript
// Node.js: pg pool with proper lifecycle
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  statement_timeout: 30000,  // kill queries after 30s
});

// Always release connections
async function getUser(id) {
  const client = await pool.connect();
  try {
    const result = await client.query('SELECT * FROM users WHERE id = $1', [id]);
    return result.rows[0];
  } finally {
    client.release();  // critical: always in finally block
  }
}
```

| Setting | Too Low | Too High |
|---------|---------|----------|
| pool_size | Threads wait, latency spikes | Wasted DB memory |
| pool_timeout | False failures under burst | Threads hang, cascading failure |
| pool_recycle | Stale connections after firewall drops | Unnecessary reconnection overhead |
| max_connections (DB) | Rejects legitimate connections | Memory exhaustion on DB server |

### Real-World Scenario

A fintech API deployed a new feature that ran a 45-second report query synchronously. Each request held a pool connection for 45 seconds. Under normal traffic (50 RPS), the 20-connection pool exhausted in under a second. **Fix:** Move report to async job queue, increase pool size modestly, add `statement_timeout`.

## Timeout Cascades

Timeouts are necessary—but when misconfigured, they create cascading failures worse than the original problem.

### The Cascade Pattern

```
1. Database slows down (lock contention, disk I/O spike)
2. Application queries hit statement_timeout (30s)
3. Application retries failed queries (3x retry = 90s of load)
4. Connection pool fills with retrying queries
5. New requests queue behind retries
6. Load balancer marks instances unhealthy
7. Remaining instances absorb ALL traffic
8. Total system failure
```

### Timeout Layers

| Layer | Purpose | Typical Value |
|-------|---------|---------------|
| `statement_timeout` | Kill runaway SQL | 15–30 seconds |
| Connection timeout | Fail fast on unreachable DB | 3–5 seconds |
| Pool acquire timeout | Don't queue requests forever | 5–10 seconds |
| HTTP request timeout | Overall request budget | 30–60 seconds |
| TCP keepalive | Detect dead connections | OS default or 60s |

```sql
-- PostgreSQL: set timeouts at role or session level
ALTER ROLE app_user SET statement_timeout = '30s';
ALTER ROLE app_user SET lock_timeout = '10s';
ALTER ROLE app_user SET idle_in_transaction_session_timeout = '60s';
```

```javascript
// Application: timeout budget with circuit breaker pattern
// Set inner timeouts shorter than outer (DB 5s < pool 10s < HTTP 30s)
// Use exponential backoff with jitter on retries — never immediate retry storms
```

### Prevention

- **Set timeouts at every layer** — but ensure inner timeouts are shorter than outer ones
- **Never retry without backoff** — exponential backoff with jitter prevents retry storms
- **Implement circuit breakers** — stop calling a failing database to let it recover
- **Use deadline propagation** — if the HTTP request has 10s left, don't start a 30s query

## Deadlocks

A deadlock occurs when two or more transactions hold locks that the other needs. The database detects this cycle and aborts one transaction (the "victim").

### Classic Deadlock

```sql
-- Transaction A                    -- Transaction B
BEGIN;                              BEGIN;
UPDATE accounts                     UPDATE accounts
  SET balance = balance - 100         SET balance = balance - 50
  WHERE id = 1;                       WHERE id = 2;
-- holds lock on row 1              -- holds lock on row 2

UPDATE accounts                     UPDATE accounts
  SET balance = balance + 100         SET balance = balance + 50
  WHERE id = 2;                       WHERE id = 1;
-- waits for lock on row 2          -- waits for lock on row 1
-- DEADLOCK DETECTED                -- one transaction aborted
```

### Detection

```sql
-- PostgreSQL: recent deadlocks in logs
-- Set: log_lock_waits = on, deadlock_timeout = 1s
-- Check PostgreSQL logs for:
-- ERROR: deadlock detected
-- DETAIL: Process 12345 waits for ShareLock on transaction 67890

-- MySQL: show engine innodb status (look for LATEST DETECTED DEADLOCK)
SHOW ENGINE INNODB STATUS\G
```

### Prevention Strategies

```sql
-- Strategy 1: Always acquire locks in the same order
-- Both transactions lock id=1 first, then id=2
BEGIN;
SELECT * FROM accounts WHERE id IN (1, 2) ORDER BY id FOR UPDATE;
-- now safe to update in any order
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
UPDATE accounts SET balance = balance + 100 WHERE id = 2;
COMMIT;
```

```sql
-- Strategy 2: Use advisory locks for application-level ordering
BEGIN;
SELECT pg_advisory_xact_lock(LEAST($1, $2));  -- always lock lower ID first
-- perform transfers
COMMIT;
```

```python
# Strategy 3: Retry on deadlock (with exponential backoff)
import time
import random
from psycopg2 import extensions

MAX_RETRIES = 3
for attempt in range(MAX_RETRIES):
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute("UPDATE accounts SET balance = balance - %s WHERE id = %s", (100, 1))
                cur.execute("UPDATE accounts SET balance = balance + %s WHERE id = %s", (100, 2))
        break
    except extensions.TransactionRollbackError:
        if attempt == MAX_RETRIES - 1:
            raise
        time.sleep(random.uniform(0.01, 0.1) * (2 ** attempt))
```

| Prevention Technique | Effectiveness | Trade-off |
|---------------------|---------------|-----------|
| Consistent lock ordering | High | Requires discipline across codebase |
| Short transactions | High | May require application refactoring |
| Lower isolation level | Moderate | Phantom reads possible |
| Retry on deadlock | Moderate | Increased latency on conflict |
| Optimistic locking (version column) | High for low contention | Fails more under high contention |

## Data Corruption

Data corruption is the most feared production issue because it can go undetected for days or weeks.

### Types of Corruption

| Type | Cause | Detection |
|------|-------|-----------|
| Physical page corruption | Disk failure, memory errors | `pg_checksums`, `VERIFY` commands |
| Silent data drift | Application bugs, race conditions | Reconciliation jobs, audit trails |
| Replication lag data loss | Async replica promoted after primary failure | Monitoring replication lag |
| Schema migration errors | Bad migration scripts | Staging tests, rollback plans |
| Encoding corruption | Character set mismatches | Data validation on ingest |

### Detection Tools

```sql
-- PostgreSQL: enable and verify checksums
-- initdb --data-checksums (must be set at initialization)
-- Verify with pg_amcheck (PostgreSQL 14+)
SELECT * FROM pg_amcheck('my_table');

-- Find data anomalies with constraints
ALTER TABLE orders ADD CONSTRAINT positive_total CHECK (total_cents >= 0);
ALTER TABLE inventory ADD CONSTRAINT non_negative_qty CHECK (quantity >= 0);
```

```bash
# MongoDB: validate collection integrity
db.runCommand({ validate: "orders", full: true })

# Redis: check for memory issues
redis-cli DEBUG DIGEST
redis-cli --bigkeys
```

### Reconciliation Pattern

Run nightly reconciliation jobs comparing stored balances against ledger-derived totals. Alert on any mismatch and log to an audit table for investigation.

### Real-World Scenario

A payment processor discovered that a race condition in their refund logic double-credited 847 accounts over three weeks. The bug only triggered when two refund requests arrived within 200ms for the same order. **Detection:** Nightly ledger reconciliation. **Fix:** Idempotency keys on refund endpoint + `SELECT FOR UPDATE` on order row.

## Split Brain

Split brain occurs in clustered databases when network partitions cause multiple nodes to believe they are the primary, accepting writes independently. When the partition heals, conflicting data must be reconciled.

### How Split Brain Happens

```
        Normal Operation
    ┌─────────┐  ┌─────────┐
    │ Primary │──│ Standby │
    │ (writes)│  │ (reads) │
    └─────────┘  └─────────┘

        Network Partition
    ┌─────────┐  ╳  ┌─────────┐
    │ Node A  │     │ Node B  │
    │ thinks  │     │ thinks  │
    │ primary │     │ primary │
    │ ACCEPTS │     │ ACCEPTS │
    │ WRITES  │     │ WRITES  │
    └─────────┘     └─────────┘

        Partition Heals → DATA CONFLICT
```

### Prevention Mechanisms

| Mechanism | How It Works | Used By |
|-----------|--------------|---------|
| Quorum / majority | Requires N/2+1 nodes to accept writes | etcd, Consul, MongoDB replica sets |
| STONITH (Shoot The Other Node In The Head) | Kill the other primary via fencing | Pacemaker, Corosync |
| Witness node | Tiebreaker node in 2-node clusters | SQL Server Always On |
| Leader election with TTL | Lease expires if primary cannot renew | Kubernetes, Raft-based systems |
| Synchronous replication | Write not confirmed until standby acks | PostgreSQL synchronous standby |

```sql
-- PostgreSQL: synchronous replication prevents split brain
-- postgresql.conf on primary:
-- synchronous_standby_names = 'standby1'
-- synchronous_commit = on

-- Verify synchronous state
SELECT application_name, sync_state, state
FROM pg_stat_replication;
-- sync_state should be 'sync' for at least one standby
```

### Recovery After Split Brain

1. **Identify the authoritative primary** — the node with the most recent valid epoch/term
2. **Quarantine the rogue node** — prevent it from accepting more writes
3. **Reconcile conflicts** — last-writer-wins, application-level merge, or manual review
4. **Rejoin the cluster** — rebuild the out-of-date node from the authoritative primary

## Additional Edge Cases

| Edge Case | Risk | Mitigation |
|-----------|------|------------|
| Idle in transaction | Lock accumulation, vacuum blocked | `idle_in_transaction_session_timeout`, kill stale sessions |
| Sequence exhaustion | Insert failures on high-volume tables | Use `BIGINT`, monitor `pg_sequences` |
| Disk full | Partial writes, index corruption | Alert at 70%/85%, auto-extend volumes |
| Clock skew | Ordering bugs in distributed DBs | Run NTP/chrony on all database nodes |

## Monitoring Checklist

| Metric | Alert Threshold | Edge Case Prevented |
|--------|----------------|---------------------|
| Connection count | > 80% of max_connections | Pool exhaustion |
| Query duration p99 | > statement_timeout * 0.8 | Timeout cascades |
| Deadlock count | > 0 per minute | Transaction design issues |
| Replication lag | > 10 seconds | Data loss on failover |
| Disk usage | > 85% | Write failures, corruption |
| Checksum failures | > 0 | Physical corruption |
| Idle in transaction | > 5 minutes | Lock accumulation, bloat |

## Key Takeaways

- Connection pool exhaustion is the most common production database issue—configure pools with timeouts and pre-ping
- Timeout cascades are often worse than the original failure—use circuit breakers and backoff
- Deadlocks are normal; design for consistent lock ordering and retry logic
- Data corruption from application bugs is more common than physical corruption—reconcile regularly
- Split brain is prevented by quorum-based failover, never by hoping the network stays up
- Monitor proactively; every edge case in this guide is detectable before it becomes an outage
