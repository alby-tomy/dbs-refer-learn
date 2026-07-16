---
title: "Transactions"
description: "Transaction lifecycle, isolation levels, deadlock detection and prevention, and Multi-Version Concurrency Control (MVCC) explained for production systems."
difficulty: advanced
tags: ["transactions", "isolation", "deadlocks", "mvcc", "concurrency"]
order: 4
---

# Transactions

A transaction groups one or more database operations into a single logical unit. Transactions are how databases deliver ACID guarantees in concurrent environments. This guide covers transaction mechanics, isolation levels in depth, deadlocks, and MVCC — the engine behind modern multi-reader, multi-writer concurrency.

## Transaction Lifecycle

```
┌─────────┐    BEGIN     ┌─────────┐   COMMIT    ┌──────────┐
│  IDLE   │ ──────────►  │ ACTIVE  │ ─────────► │ COMMITTED│
└─────────┘              └─────────┘            └──────────┘
                               │
                               │ ROLLBACK / ERROR
                               ▼
                          ┌──────────┐
                          │ ABORTED  │
                          └──────────┘
```

### Basic Syntax

```sql
-- Explicit transaction
BEGIN;
-- or START TRANSACTION;

UPDATE inventory SET quantity = quantity - 1 WHERE product_id = 42;
INSERT INTO order_items (order_id, product_id, qty) VALUES (1001, 42, 1);

COMMIT;
-- ROLLBACK; to abort
```

### Autocommit Behavior

| Database | Default |
|----------|---------|
| PostgreSQL | ON (each statement is a transaction unless BEGIN) |
| MySQL (InnoDB) | ON |
| SQL Server | ON |

```sql
-- PostgreSQL: disable autocommit in psql
\set AUTOCOMMIT off
```

**Production tip:** ORMs often wrap single operations in transactions automatically but may not batch related operations. Explicitly open transactions for multi-step business logic.

## Isolation Levels in Depth

Isolation levels define how much one transaction sees of another's uncommitted or concurrent work.

### READ UNCOMMITTED

- Sees uncommitted changes from other transactions (dirty reads).
- Rarely used; PostgreSQL treats it as READ COMMITTED.

```sql
SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
```

### READ COMMITTED (Default in PostgreSQL, SQL Server)

- Each statement sees a snapshot of committed data as of statement start.
- Non-repeatable reads and phantoms are possible within a transaction.

```sql
-- Session A                          -- Session B
BEGIN;                                
SELECT balance FROM accounts          
WHERE id = 1;  -- returns 1000        
                                      BEGIN;
                                      UPDATE accounts SET balance = 500
                                      WHERE id = 1;
                                      COMMIT;
SELECT balance FROM accounts          
WHERE id = 1;  -- returns 500 (changed!)
COMMIT;
```

### REPEATABLE READ (Default in MySQL InnoDB)

- Sees a consistent snapshot from transaction start.
- PostgreSQL also prevents phantoms via MVCC (stricter than SQL standard).

```sql
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SELECT COUNT(*) FROM seats WHERE flight_id = 101 AND booked = false;  -- 5
-- Another session books a seat and commits
SELECT COUNT(*) FROM seats WHERE flight_id = 101 AND booked = false;  -- still 5 (PG)
COMMIT;
```

### SERIALIZABLE

- Transactions appear to execute one after another.
- PostgreSQL uses Serializable Snapshot Isolation (SSI) — detects conflicts and aborts.

```sql
BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE;
-- If a concurrent transaction creates a serialization anomaly,
-- you get: ERROR: could not serialize access due to read/write dependencies
COMMIT;
```

### Comparison Table

| Level | Dirty Read | Non-Repeatable Read | Phantom Read | Performance |
|-------|------------|---------------------|--------------|-------------|
| READ UNCOMMITTED | Yes | Yes | Yes | Highest |
| READ COMMITTED | No | Yes | Yes | High |
| REPEATABLE READ | No | No | Yes* | Medium |
| SERIALIZABLE | No | No | No | Lowest |

*PostgreSQL: No phantoms at REPEATABLE READ.

### Choosing an Isolation Level

| Use Case | Recommended Level |
|----------|-------------------|
| General OLTP | READ COMMITTED |
| Financial reporting within a session | REPEATABLE READ |
| Seat booking, inventory with strict limits | SERIALIZABLE + retry |
| Analytics on approximate data | READ COMMITTED on replica |

## Locking

When MVCC alone cannot prevent conflicts, databases use locks.

### Lock Types

| Lock | Compatibility | Use |
|------|---------------|-----|
| Shared (S) | Multiple S, no X | SELECT FOR SHARE |
| Exclusive (X) | No other locks | UPDATE, DELETE, INSERT |
| Row-level | Per-row | Default in InnoDB, PostgreSQL |
| Table-level | Entire table | DDL, LOCK TABLE |

```sql
-- Pessimistic locking: reserve inventory before payment
BEGIN;
SELECT quantity FROM inventory
WHERE product_id = 42
FOR UPDATE;  -- exclusive row lock

-- Application checks quantity >= requested
UPDATE inventory SET quantity = quantity - 1 WHERE product_id = 42;
COMMIT;
```

### Optimistic vs. Pessimistic Concurrency

| Strategy | When to Use | Mechanism |
|----------|-------------|-----------|
| Pessimistic | High contention, must prevent conflict | `SELECT FOR UPDATE` |
| Optimistic | Low contention, read-heavy | Version column + conditional UPDATE |

```sql
-- Optimistic concurrency with version column
UPDATE products
SET stock = stock - 1, version = version + 1
WHERE id = 42 AND version = 7 AND stock > 0;
-- If rows_affected = 0, retry or fail
```

## Deadlocks

A deadlock occurs when two or more transactions wait for each other in a cycle.

```
Transaction A: locks row 1, waits for row 2
Transaction B: locks row 2, waits for row 1
         → DEADLOCK
```

### Example

```sql
-- Session A                    -- Session B
BEGIN;                          BEGIN;
UPDATE accounts SET balance     UPDATE accounts SET balance
  = balance - 100                = balance - 50
  WHERE id = 1;                   WHERE id = 2;
UPDATE accounts SET balance     UPDATE accounts SET balance
  = balance + 100                = balance + 50
  WHERE id = 2;  -- waits        WHERE id = 1;  -- waits
-- Database detects deadlock, aborts one session:
-- ERROR: deadlock detected
```

### Deadlock Prevention Strategies

1. **Consistent lock ordering** — always lock rows in ascending ID order.
2. **Short transactions** — minimize time holding locks.
3. **Lower isolation** — reduces lock duration (trade correctness).
4. **Retry logic** — catch deadlock error codes and retry with backoff.

```python
# Application retry pattern (pseudocode)
MAX_RETRIES = 3
for attempt in range(MAX_RETRIES):
    try:
        with db.transaction():
            transfer_funds(from_id, to_id, amount)
        break
    except DeadlockError:
        if attempt == MAX_RETRIES - 1:
            raise
        sleep(random.uniform(0.01, 0.1) * (2 ** attempt))
```

### Monitoring Deadlocks

```sql
-- PostgreSQL: recent deadlocks in log (log_lock_waits = on)
-- MySQL: SHOW ENGINE INNODB STATUS; (LATEST DETECTED DEADLOCK section)
-- SQL Server: system_health extended events
```

## Multi-Version Concurrency Control (MVCC)

MVCC allows readers to not block writers and writers to not block readers by keeping multiple versions of each row.

### How MVCC Works

1. Each row has system columns: `xmin` (creating transaction), `xmax` (deleting transaction) in PostgreSQL.
2. Each transaction gets a snapshot (visible transaction IDs).
3. `SELECT` reads the appropriate row version without acquiring locks.
4. `UPDATE` creates a new row version; old version remains for in-flight snapshots.
5. Vacuum/autovacuum reclaims dead row versions.

```
Row versions for id=1:
  v1: balance=1000  (xmin=100, xmax=105)  ← visible to txn 102
  v2: balance=500   (xmin=105, xmax=0)    ← visible to txn 106+
```

### MVCC Benefits

| Benefit | Explanation |
|---------|-------------|
| Read concurrency | SELECT never waits for UPDATE |
| Consistent snapshots | REPEATABLE READ without read locks |
| Rollback is cheap | Mark transaction aborted; versions invisible |

### MVCC Costs

Table bloat from dead tuples, index bloat, and long-running transactions blocking vacuum. Monitor with `pg_stat_activity` and tune autovacuum on hot tables.

## Savepoints

```sql
BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE id = 1;
SAVEPOINT before_transfer;
UPDATE accounts SET balance = balance + 100 WHERE id = 999;  -- may fail
ROLLBACK TO SAVEPOINT before_transfer;
COMMIT;
```

## Distributed Transactions (Brief)

Single-database ACID does not extend across services. Most microservice architectures use **sagas** with compensating transactions and idempotent operations rather than two-phase commit (2PC), which blocks on coordinator failure.

## Production Best Practices

1. **Keep transactions short** — no network calls or user input inside a transaction.
2. **Set isolation explicitly** for critical paths; don't rely on defaults across DB migrations.
3. **Implement deadlock retry** with exponential backoff and jitter.
4. **Monitor long-running transactions** — they block vacuum and hold connections.
5. **Use connection pooling** — but beware transaction state leaking across pooled connections.
6. **Test concurrency** — load test with realistic parallel users, not just sequential queries.
7. **Prefer idempotency keys** for retried operations (payments, webhooks).

## Edge Cases

- **Read-only transactions:** PostgreSQL optimizes these by avoiding write locks.
- **Hot row updates:** Millions of concurrent updates to one counter serialize — use sharded counters.
- **Gap locks in InnoDB:** Prevent phantoms at REPEATABLE READ (stricter than PostgreSQL SSI).

## Summary

Transactions bundle operations into atomic units. Isolation levels trade concurrency for consistency — READ COMMITTED suits most OLTP, SERIALIZABLE guards critical invariants. Deadlocks are inevitable under contention; prevent them with lock ordering and handle them with retries. MVCC powers non-blocking reads in PostgreSQL and InnoDB but requires vacuum discipline and short transactions. Understanding these mechanisms is essential for building reliable concurrent systems.
